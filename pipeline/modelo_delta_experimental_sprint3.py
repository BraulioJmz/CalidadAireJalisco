"""Entrena un modelo experimental de cambio de PM10 con tendencia causal."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import importlib.metadata
import json
from pathlib import Path
from time import perf_counter

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from threadpoolctl import threadpool_limits

from modelo_meteorologico_sprint3 import WEATHER_FEATURES, OUT as WEATHER_OUT, load_inputs, read_hgb_predictions
from pm10_modelado import HORIZONS, OUT as MODEL_DATA, ROOT, baselines, calculate_metrics, csv_save, metrics_tables, write_json

OUT = ROOT / "data/processed/sprint-3/modelo_delta_experimental"
PUBLIC = ROOT / "web/public/datos/sprint-3/modelo_delta_experimental.json"
PREDICTIONS = ROOT / "web/public/datos/sprint-3/predicciones-experimental"
MODEL_NAME = "Experimental: cambio + tendencia"
MODEL_KEY = "ExperimentalDelta"
TREND_LAGS = (1, 3, 6, 12)
TREND_FEATURES = tuple(f"cambio_pm10_{lag}h" for lag in TREND_LAGS)
PARAMETERS = {
    "loss": "absolute_error",
    "max_iter": 180,
    "learning_rate": 0.05,
    "max_leaf_nodes": 31,
    "min_samples_leaf": 15,
    "l2_regularization": 1.0,
    "random_state": 20261205,
}


def add_trend_features(features: np.ndarray, names: list[str]) -> np.ndarray:
    if features.ndim != 2 or features.shape[1] != len(names):
        raise ValueError("La matriz de características no coincide con sus nombres")
    try:
        current = features[:, names.index("pm10_lag_0")]
        changes = np.column_stack([
            current - features[:, names.index(f"pm10_lag_{lag}")]
            for lag in TREND_LAGS
        ])
    except ValueError as exc:
        raise ValueError("Faltan lecturas PM10 requeridas para calcular tendencia") from exc
    result = np.column_stack((features, changes))
    if np.isinf(result).any():
        raise ValueError("Características experimentales con valores infinitos")
    return result


def fit_models(features: np.ndarray, targets: np.ndarray, current: np.ndarray,
               mask: np.ndarray) -> dict[int, HistGradientBoostingRegressor]:
    models = {}
    with threadpool_limits(limits=4):
        for column, horizon in enumerate(HORIZONS):
            estimator = HistGradientBoostingRegressor(
                **{**PARAMETERS, "random_state": PARAMETERS["random_state"] + horizon}
            )
            estimator.fit(features[mask], targets[mask, column] - current[mask])
            models[horizon] = estimator
    return models


def predict(models: dict[int, HistGradientBoostingRegressor], features: np.ndarray,
            current: np.ndarray) -> np.ndarray:
    changes = np.column_stack([models[horizon].predict(features) for horizon in HORIZONS])
    predictions = np.maximum(0.0, current[:, None] + changes)
    if not np.isfinite(predictions).all():
        raise ValueError("Predicción experimental no finita")
    return predictions


def prediction_frame(origins: pd.DataFrame, targets: np.ndarray, predictions: np.ndarray,
                     mask: np.ndarray, partition: str, fit_period: str) -> pd.DataFrame:
    selected = origins.loc[mask]
    frames = []
    for column, horizon in enumerate(HORIZONS):
        observed = targets[mask, column]
        predicted = predictions[:, column]
        frames.append(pd.DataFrame({
            "sample_id": selected.sample_id.to_numpy(),
            "origin": selected.origin.to_numpy(),
            "target_time": selected[f"target_{horizon}"].to_numpy(),
            "horizon": horizon,
            "observed": observed,
            "predicted": predicted,
            "signed_error": predicted - observed,
            "model": MODEL_NAME,
            "partition": partition,
            "fit_period": fit_period,
        }))
    return pd.concat(frames, ignore_index=True)


def baseline_predictions(partition: str, expected: pd.DataFrame) -> list[pd.DataFrame]:
    hgb_frame = read_hgb_predictions(partition, expected)
    rf_path = WEATHER_OUT / (
        "predicciones_validacion.csv" if partition == "validation" else "predicciones_test.csv"
    )
    rf_frame = pd.read_csv(rf_path, float_precision="round_trip")
    for horizon in HORIZONS:
        actual = rf_frame[rf_frame.horizon.eq(horizon)].sort_values("sample_id")
        wanted = expected[expected.horizon.eq(horizon)].sort_values("sample_id")
        if actual.sample_id.tolist() != wanted.sample_id.tolist():
            raise ValueError(f"RF y modelo experimental usan orígenes distintos en {partition}, h{horizon}")
        if not np.array_equal(pd.to_datetime(actual.target_time).to_numpy(),
                              pd.to_datetime(wanted.target_time).to_numpy()):
            raise ValueError(f"RF y modelo experimental usan fechas distintas en {partition}, h{horizon}")
        if not np.array_equal(actual.observed.to_numpy(), wanted.observed.to_numpy()):
            raise ValueError(f"RF y modelo experimental usan observados distintos en {partition}, h{horizon}")
    hgb_frame["model"] = "HistGradientBoostingRegressor"
    return [hgb_frame, rf_frame, expected]


def persistence_predictions(partition: str, expected: pd.DataFrame) -> pd.DataFrame:
    filename = "validation_persistencia.csv" if partition == "validation" else "test_persistencia.csv"
    frame = pd.read_csv(MODEL_DATA / "predicciones" / filename, float_precision="round_trip")
    for horizon in HORIZONS:
        actual = frame[frame.horizon.eq(horizon)].sort_values("sample_id")
        wanted = expected[expected.horizon.eq(horizon)].sort_values("sample_id")
        if actual.sample_id.tolist() != wanted.sample_id.tolist():
            raise ValueError(f"Persistencia y modelo experimental usan orígenes distintos en {partition}, h{horizon}")
        if not np.array_equal(actual.observed.to_numpy(), wanted.observed.to_numpy()):
            raise ValueError(f"Persistencia y modelo experimental usan observados distintos en {partition}, h{horizon}")
    return frame


def rapid_rise_metrics(frames: list[pd.DataFrame], persistence: pd.DataFrame) -> list[dict]:
    anchor = persistence[["sample_id", "horizon", "predicted"]].rename(
        columns={"predicted": "origin_pm10"}
    )
    results = []
    for frame in frames:
        aligned = frame.merge(anchor, on=["sample_id", "horizon"], validate="one_to_one")
        rising = aligned[aligned.observed - aligned.origin_pm10 >= 20]
        for horizon, group in rising.groupby("horizon", sort=True):
            results.append({
                "model": str(group.model.iloc[0]),
                "horizon": int(horizon),
                **calculate_metrics(group.observed, group.predicted),
            })
    return results


def export_predictions(origins: pd.DataFrame, targets: np.ndarray, predictions: np.ndarray,
                       mask: np.ndarray, features: np.ndarray, names: list[str],
                       destination: Path = PREDICTIONS) -> None:
    selected_indices = np.flatnonzero(mask)
    references = baselines(features[mask], names)
    for month in range(1, 13):
        rows = []
        for offset, index in enumerate(selected_indices):
            origin = origins.iloc[index].origin
            if origin.month != month:
                continue
            values = targets[index]
            row_predictions = predictions[offset]
            row = {
                "origin": origin.isoformat(),
                "target": [origins.iloc[index][f"target_{h}"].isoformat() for h in HORIZONS],
                "observed": values.astype(float).tolist(),
                "models": {
                    MODEL_KEY: {
                        "predicted": row_predictions.astype(float).tolist(),
                        "error": (row_predictions - values).astype(float).tolist(),
                    },
                },
            }
            for name in ("persistencia", "diaria"):
                reference = references[name][offset]
                row["models"][name] = {
                    "predicted": reference.astype(float).tolist(),
                    "error": (reference - values).astype(float).tolist(),
                }
            rows.append(row)
        if not rows:
            raise ValueError(f"Sin predicciones experimentales para 2024-{month:02d}")
        write_json(destination / f"2024-{month:02d}.json", rows)


def run(out: Path = OUT, public: Path = PUBLIC, predictions_dir: Path = PREDICTIONS) -> None:
    frozen, origins, source_features, targets, _ = load_inputs()
    feature_names = list(frozen["features"]) + list(WEATHER_FEATURES)
    features = add_trend_features(source_features, feature_names)
    output_names = feature_names + list(TREND_FEATURES)
    current = source_features[:, feature_names.index("pm10_lag_0")]
    train = (origins.partition.eq("train") & origins.included).to_numpy()
    validation = (origins.partition.eq("validation") & origins.included).to_numpy()
    refit = origins.refit_included.to_numpy(dtype=bool)
    test = (origins.partition.eq("test") & origins.included).to_numpy()
    if (int(train.sum()), int(validation.sum()), int(refit.sum()), int(test.sum())) != (41844, 5536, 47380, 6225):
        raise ValueError("Las particiones ya no coinciden con la evaluación congelada")
    if np.any(refit & origins.partition.eq("test").to_numpy()):
        raise ValueError("El reajuste incluiría orígenes de evaluación")

    development_started = perf_counter()
    development = fit_models(features, targets, current, train)
    development_fit_seconds = perf_counter() - development_started
    validation_predictions = predict(development, features[validation], current[validation])
    validation_frame = prediction_frame(
        origins, targets, validation_predictions, validation, "validation", "2015-2022"
    )
    validation_frames = baseline_predictions("validation", validation_frame)

    final_refit_started = perf_counter()
    final_models = fit_models(features, targets, current, refit)
    final_refit_seconds = perf_counter() - final_refit_started
    total_fit_seconds = development_fit_seconds + final_refit_seconds
    test_predictions = predict(final_models, features[test], current[test])
    test_frame = prediction_frame(origins, targets, test_predictions, test, "test", "2015-2023")
    test_frames = baseline_predictions("test", test_frame)

    out.mkdir(parents=True, exist_ok=True)
    (out / "modelos").mkdir(parents=True, exist_ok=True)
    csv_save(validation_frame, out / "predicciones_validacion.csv")
    csv_save(test_frame, out / "predicciones_test.csv")
    export_predictions(origins, targets, test_predictions, test, source_features, feature_names, predictions_dir)

    comparison = {}
    monthly = {}
    rapid_rise = {}
    for partition, frames in (("validation", validation_frames), ("test", test_frames)):
        global_metrics, monthly_metrics, _ = metrics_tables(
            frames, frozen["high_diagnostic"]["train_p90"]
        )
        comparison[partition] = json.loads(global_metrics.to_json(orient="records"))
        monthly[partition] = json.loads(monthly_metrics.to_json(orient="records"))
        persistence = persistence_predictions(partition, frames[-1])
        rapid_rise[partition] = rapid_rise_metrics(frames, persistence)

    for horizon, estimator in final_models.items():
        joblib.dump({
            "schema": "mir-pm10-experimental-delta-v1",
            "horizon": horizon,
            "estimator": estimator,
            "features": output_names,
            "target": f"PM10(t+{horizon}) - PM10(t)",
            "parameters": {**PARAMETERS, "random_state": PARAMETERS["random_state"] + horizon},
            "fit_period": "2015-2023",
        }, out / "modelos" / f"experimental_delta_h{horizon}.joblib", compress=3)

    result = {
        "schema": "mir-pm10-experimental-delta-v1",
        "model_name": MODEL_NAME,
        "model_key": MODEL_KEY,
        "family": "HistGradientBoostingRegressor sobre cambio PM10 + tendencias recientes",
        "target": "PM10(t+h) - PM10(t), para h=1, 2 y 3; la salida se suma a PM10(t)",
        "unit": "µg/m³",
        "inputs": output_names,
        "trend_features": list(TREND_FEATURES),
        "parameters": PARAMETERS,
        "fit": {
            "train": "2015–2022",
            "validation": "2023; selección experimental sin usar 2024",
            "final": "2015–2023",
            "evaluation": "2024 retrospectivo; mismas 6,225 ventanas comunes",
            "source": "PM10 y meteorología disponibles en la hora de origen t",
            "weather_variables": list(WEATHER_FEATURES),
            "missing_weather": "Los valores meteorológicos ausentes se conservan; HistGradientBoostingRegressor los maneja de forma nativa.",
            "fit_duration_seconds": {
                "initial": round(development_fit_seconds, 3),
                "final_refit": round(final_refit_seconds, 3),
                "total": round(total_fit_seconds, 3),
                "scope": "Ajuste de los tres estimadores por etapa; excluye lectura, predicción, evaluación y exportación.",
            },
            "nonnegative_floor": 0,
            "sklearn_version": importlib.metadata.version("scikit-learn"),
            "generated_utc": datetime.now(timezone.utc).isoformat(),
        },
        "comparison": comparison,
        "monthly": monthly,
        "rapid_rise": rapid_rise,
        "interpretation": "Variante experimental de cambio y tendencia. Las mejoras deben confirmarse por horizonte y episodios; 2024 es retrospectivo, no una prueba ciega. No se desplazan las fechas objetivo.",
    }
    write_json(public, result)
    print("Validación 2023 y evaluación retrospectiva 2024:", flush=True)
    for partition in ("validation", "test"):
        print(partition, flush=True)
        for row in comparison[partition]:
            print(row["model"], row["horizon"], "n=", row["n"], "MAE=", row["mae"], "RMSE=", row["rmse"], flush=True)
    print(f"Resultados publicados en {public}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--public", type=Path, default=PUBLIC)
    parser.add_argument("--predictions", type=Path, default=PREDICTIONS)
    args = parser.parse_args()
    run(args.out, args.public, args.predictions)
