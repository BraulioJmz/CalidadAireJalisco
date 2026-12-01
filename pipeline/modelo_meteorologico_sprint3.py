"""Compara un Random Forest con meteorología horaria frente al HGB congelado."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import importlib.metadata
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from threadpoolctl import threadpool_limits

from entrenar_sprint3 import load_data
from pm10_modelado import HORIZONS, OUT as MODEL, ROOT, csv_save, metrics_tables, read_json, sha, write_json

HISTORY = ROOT / 'data/processed/sprint-3/historico'
OUT = ROOT / 'data/processed/sprint-3/modelo_meteorologico'
PUBLIC = ROOT / 'web/public/datos/sprint-3/modelo_meteorologico.json'
MODEL_NAME = 'RandomForest + meteorología'
WEATHER_COLUMNS = ('ET', 'RH', 'WS', 'WD')
WEATHER_FEATURES = ('ET_origen', 'RH_origen', 'WS_origen', 'WD_sin_origen', 'WD_cos_origen')
PARAMETERS = {
    'n_estimators': 80,
    'max_depth': 14,
    'min_samples_leaf': 10,
    'max_features': 0.6,
    'bootstrap': True,
    'random_state': 20261130,
    'n_jobs': 4,
}


def meteorology_features(weather: pd.DataFrame) -> np.ndarray:
    """Codifica viento circularmente y conserva las ausencias meteorológicas."""
    missing = set(WEATHER_COLUMNS).difference(weather.columns)
    if missing:
        raise ValueError(f'Faltan columnas meteorológicas: {sorted(missing)}')
    values = weather.loc[:, WEATHER_COLUMNS].to_numpy(dtype=float)
    if np.isinf(values).any():
        raise ValueError('Meteorología con valores infinitos')
    rh, ws, wd = values[:, 1], values[:, 2], values[:, 3]
    if np.any((rh[np.isfinite(rh)] < 0) | (rh[np.isfinite(rh)] > 100)):
        raise ValueError('RH fuera del intervalo 0–100 %')
    if np.any(ws[np.isfinite(ws)] < 0):
        raise ValueError('WS negativa')
    if np.any((wd[np.isfinite(wd)] < 0) | (wd[np.isfinite(wd)] > 360)):
        raise ValueError('WD fuera del intervalo 0–360 grados')
    radians = np.deg2rad(np.mod(wd, 360))
    return np.column_stack((values[:, 0], rh, ws, np.sin(radians), np.cos(radians)))


def augment_features(pm_features: np.ndarray, weather: pd.DataFrame) -> np.ndarray:
    if pm_features.ndim != 2 or len(pm_features) != len(weather):
        raise ValueError('PM10 y meteorología deben tener el mismo número de filas')
    result = np.column_stack((pm_features, meteorology_features(weather)))
    if np.isinf(result).any():
        raise ValueError('Características con valores infinitos')
    return result


def load_inputs():
    frozen, origins, pm_features, targets = load_data(MODEL)
    history_manifest = read_json(HISTORY / 'manifiesto.json')
    weather_path = HISTORY / 'horario.csv'
    if sha(weather_path) != history_manifest['files']['horario.csv']:
        raise ValueError('Cambió el horario meteorológico del histórico')
    if history_manifest['source_manifest_sha256'] != frozen['sources_manifest_sha256']:
        raise ValueError('El histórico y el modelo usan manifiestos de fuentes distintos')
    weather = pd.read_csv(weather_path, usecols=['DATE', *WEATHER_COLUMNS], parse_dates=['DATE'])
    if weather.DATE.duplicated().any() or not weather.DATE.is_monotonic_increasing:
        raise ValueError('Fechas meteorológicas duplicadas o desordenadas')
    weather = weather.set_index('DATE').loc[:, WEATHER_COLUMNS]
    origin_times = pd.DatetimeIndex(pd.to_datetime(origins.origin))
    missing_origins = origin_times.difference(weather.index)
    if len(missing_origins):
        raise ValueError(f'No existe meteorología horaria para {len(missing_origins)} orígenes')
    aligned_weather = weather.reindex(origin_times)
    return frozen, origins, augment_features(pm_features, aligned_weather), targets, aligned_weather


def fit_models(features: np.ndarray, targets: np.ndarray, mask: np.ndarray) -> dict[int, RandomForestRegressor]:
    models = {}
    with threadpool_limits(limits=PARAMETERS['n_jobs']):
        for column, horizon in enumerate(HORIZONS):
            parameters = {**PARAMETERS, 'random_state': PARAMETERS['random_state'] + horizon}
            estimator = RandomForestRegressor(**parameters)
            estimator.fit(features[mask], targets[mask, column])
            models[horizon] = estimator
    return models


def predict(models: dict[int, RandomForestRegressor], features: np.ndarray) -> np.ndarray:
    predictions = np.column_stack([models[h].predict(features) for h in HORIZONS])
    if not np.isfinite(predictions).all():
        raise ValueError('Predicción no finita')
    return predictions


def prediction_frame(origins: pd.DataFrame, targets: np.ndarray, predictions: np.ndarray,
                     mask: np.ndarray, partition: str, fit_period: str) -> pd.DataFrame:
    selected = origins.loc[mask]
    frames = []
    for column, horizon in enumerate(HORIZONS):
        observed = targets[mask, column]
        predicted = predictions[:, column]
        frames.append(pd.DataFrame({
            'sample_id': selected.sample_id.to_numpy(),
            'origin': selected.origin.to_numpy(),
            'target_time': selected[f'target_{horizon}'].to_numpy(),
            'horizon': horizon,
            'observed': observed,
            'predicted': predicted,
            'signed_error': predicted - observed,
            'model': MODEL_NAME,
            'partition': partition,
            'fit_period': fit_period,
        }))
    return pd.concat(frames, ignore_index=True)


def read_hgb_predictions(partition: str, expected: pd.DataFrame) -> pd.DataFrame:
    path = MODEL / 'predicciones' / f'{partition}_HGB.csv'
    final = read_json(MODEL / 'evaluacion_final.json')
    signature = final['outputs_sha256'].get(f'predicciones/{partition}_HGB.csv')
    if signature is None or sha(path) != signature:
        raise ValueError(f'Predicciones HGB {partition} distintas de la evaluación congelada')
    frame = pd.read_csv(path, float_precision='round_trip')
    if frame.duplicated(['sample_id', 'horizon']).any():
        raise ValueError(f'Predicciones HGB duplicadas en {partition}')
    if set(frame.horizon) != set(HORIZONS) or set(frame.partition) != {partition}:
        raise ValueError(f'Contrato de predicciones HGB inválido en {partition}')
    for horizon in HORIZONS:
        actual = frame[frame.horizon.eq(horizon)].sort_values('sample_id')
        wanted = expected[expected.horizon.eq(horizon)].sort_values('sample_id')
        if actual.sample_id.tolist() != wanted.sample_id.tolist():
            raise ValueError(f'HGB y Random Forest usan orígenes distintos en {partition}, h{horizon}')
        actual_targets = pd.to_datetime(actual.target_time).to_numpy()
        wanted_targets = pd.to_datetime(wanted.target_time).to_numpy()
        if not np.array_equal(actual_targets, wanted_targets):
            raise ValueError(f'HGB y Random Forest usan fechas objetivo distintas en {partition}, h{horizon}')
        if not np.array_equal(actual.observed.to_numpy(), wanted.observed.to_numpy()):
            raise ValueError(f'HGB y Random Forest usan observados distintos en {partition}, h{horizon}')
    return frame


def availability(origins: pd.DataFrame, weather: pd.DataFrame) -> dict:
    masks = {
        'train': origins.partition.eq('train') & origins.included,
        'validation': origins.partition.eq('validation') & origins.included,
        'refit': origins.refit_included.astype(bool),
        'test': origins.partition.eq('test') & origins.included,
    }
    counts = {}
    for name, mask in masks.items():
        selected = weather.iloc[np.flatnonzero(mask.to_numpy())]
        counts[name] = {
            'n': int(len(selected)),
            'completos': int(selected.notna().all(axis=1).sum()),
            'disponibles': {column: int(selected[column].notna().sum()) for column in WEATHER_COLUMNS},
        }
    return counts


def records(frame: pd.DataFrame) -> list[dict]:
    return json.loads(frame.to_json(orient='records'))


def iso_hour(value) -> str:
    """Fecha y hora en ISO 8601 sin zona, igual que los JSON publicados."""
    return pd.Timestamp(value).strftime('%Y-%m-%dT%H:%M:%S')


def export_origin_predictions(test_frame: pd.DataFrame, public: Path = PUBLIC) -> None:
    final = read_json(MODEL / 'evaluacion_final.json')
    predictions = {'RandomForest': test_frame}
    for model in ('persistencia', 'diaria'):
        path = MODEL / 'predicciones' / f'test_{model}.csv'
        signature = final['outputs_sha256'].get(f'predicciones/test_{model}.csv')
        if signature is None or sha(path) != signature:
            raise ValueError(f'Predicciones {model} distintas de la evaluación congelada')
        predictions[model] = pd.read_csv(path, float_precision='round_trip')

    indexed = {}
    for name, frame in predictions.items():
        if frame.duplicated(['sample_id', 'horizon']).any():
            raise ValueError(f'Predicciones {name} duplicadas')
        indexed[name] = frame.set_index(['sample_id', 'horizon'])

    destination = public.parent / 'predicciones-random-forest'
    by_origin = test_frame.groupby('origin', sort=True)
    if len(test_frame) != 6225 * len(HORIZONS) or by_origin.ngroups != 6225:
        raise ValueError('Se requieren exactamente 6,225 orígenes completos para exportar')
    for month in range(1, 13):
        rows = []
        for origin, group in by_origin:
            if pd.Timestamp(origin).month != month:
                continue
            group = group.sort_values('horizon')
            if group.horizon.tolist() != list(HORIZONS) or group.sample_id.nunique() != 1:
                raise ValueError(f'Horizontes incompletos o sample_id distinto en {origin}')
            sample_id = int(group.sample_id.iloc[0])
            expected_targets = pd.to_datetime(group.target_time).to_numpy()
            expected_observed = group.observed.to_numpy()
            models = {}
            for name, frame in indexed.items():
                values = frame.loc[[(sample_id, horizon) for horizon in HORIZONS]].reset_index()
                if values.partition.ne('test').any() or not np.array_equal(
                    pd.to_datetime(values.target_time).to_numpy(), expected_targets
                ) or not np.array_equal(values.observed.to_numpy(), expected_observed):
                    raise ValueError(f'Predicciones desalineadas entre modelos en {origin}')
                key = 'RandomForest' if name == 'RandomForest' else name
                models[key] = {
                    'predicted': values.predicted.astype(float).tolist(),
                    'error': values.signed_error.astype(float).tolist(),
                }
            rows.append({
                'origin': iso_hour(origin),
                'target': [iso_hour(value) for value in group.target_time],
                'observed': group.observed.astype(float).tolist(),
                'models': models,
            })
        if not rows:
            raise ValueError(f'Sin orígenes Random Forest para 2024-{month:02d}')
        write_json(destination / f'2024-{month:02d}.json', rows)


def run(out: Path = OUT, public: Path = PUBLIC) -> None:
    frozen, origins, features, targets, weather = load_inputs()
    if features.shape != (len(origins), len(frozen['features']) + len(WEATHER_FEATURES)):
        raise ValueError('Dimensiones de las características meteorológicas incorrectas')
    train = (origins.partition.eq('train') & origins.included).to_numpy()
    validation = (origins.partition.eq('validation') & origins.included).to_numpy()
    refit = origins.refit_included.to_numpy(dtype=bool)
    test = (origins.partition.eq('test') & origins.included).to_numpy()
    if (int(train.sum()), int(validation.sum()), int(refit.sum()), int(test.sum())) != (41844, 5536, 47380, 6225):
        raise ValueError('Las particiones ya no coinciden con la evaluación congelada de HGB')
    if np.any(refit & origins.partition.eq('test').to_numpy()):
        raise ValueError('El reajuste incluiría orígenes de evaluación')

    development = fit_models(features, targets, train)
    validation_predictions = predict(development, features[validation])
    validation_frame = prediction_frame(origins, targets, validation_predictions, validation, 'validation', '2015-2022')
    validation_hgb = read_hgb_predictions('validation', validation_frame)

    final_models = fit_models(features, targets, refit)
    test_predictions = predict(final_models, features[test])
    test_frame = prediction_frame(origins, targets, test_predictions, test, 'test', '2015-2023')
    test_hgb = read_hgb_predictions('test', test_frame)

    out.mkdir(parents=True, exist_ok=True)
    (out / 'modelos').mkdir(parents=True, exist_ok=True)
    csv_save(validation_frame, out / 'predicciones_validacion.csv')
    csv_save(test_frame, out / 'predicciones_test.csv')
    export_origin_predictions(test_frame, public)
    metrics = {}
    for partition, frames in [('validation', [validation_hgb, validation_frame]), ('test', [test_hgb, test_frame])]:
        for frame in frames:
            frame['model'] = frame.model.replace({'HGB': 'HistGradientBoostingRegressor'})
        global_metrics, monthly_metrics, high_metrics = metrics_tables(frames, frozen['high_diagnostic']['train_p90'])
        metrics[partition] = global_metrics
        if partition == 'test':
            csv_save(monthly_metrics, out / 'metricas_mensuales_test.csv')
            csv_save(high_metrics, out / 'metricas_altas_test.csv')

    for horizon, estimator in final_models.items():
        artifact = {
            'schema': 'mir-pm10-random-forest-meteo-v1',
            'horizon': horizon,
            'estimator': estimator,
            'features': list(frozen['features']) + list(WEATHER_FEATURES),
            'parameters': {**PARAMETERS, 'random_state': PARAMETERS['random_state'] + horizon},
            'fit_period': '2015-2023',
            'train_n': int(refit.sum()),
            'source_sha256': sha(HISTORY / 'horario.csv'),
        }
        joblib.dump(artifact, out / 'modelos' / f'random_forest_meteo_h{horizon}.joblib', compress=3)

    importance = np.mean([final_models[h].feature_importances_ for h in HORIZONS], axis=0)
    top_features = sorted(
        ({'feature': name, 'importance': float(value)} for name, value in zip(
            list(frozen['features']) + list(WEATHER_FEATURES), importance)),
        key=lambda item: (-item['importance'], item['feature']),
    )[:10]
    result = {
        'schema': 'mir-pm10-random-forest-meteo-v1',
        'family': 'RandomForestRegressor',
        'model_name': MODEL_NAME,
        'target': 'PM10 horario observado a +1, +2 y +3 horas desde el origen',
        'unit': 'µg/m³',
        'inputs': list(frozen['features']) + list(WEATHER_FEATURES),
        'weather_variables': [
            {'name': 'ET_origen', 'description': 'Temperatura exterior registrada en t (°C)'},
            {'name': 'RH_origen', 'description': 'Humedad relativa registrada en t (%)'},
            {'name': 'WS_origen', 'description': 'Velocidad del viento registrada en t (m/s)'},
            {'name': 'WD_sin_origen / WD_cos_origen', 'description': 'Dirección del viento en t, codificada cíclicamente'},
        ],
        'parameters': PARAMETERS,
        'fit': {
            'train': '2015–2022',
            'validation': '2023; parámetros fijados de antemano, sin búsqueda con 2024',
            'final': '2015–2023',
            'evaluation': '2024 retrospectivo; mismas 6,225 ventanas comunes de HGB',
            'missing_weather': 'Se conservan como NaN; RandomForestRegressor aprende su ruta en cada árbol. No se imputan variables ni se descartan muestras.',
            'source': 'data/processed/sprint-3/historico/horario.csv, valores en la hora de origen t',
            'source_sha256': sha(HISTORY / 'horario.csv'),
            'hgb_freeze_sha256': read_json(MODEL / 'evaluacion_final.json')['freeze_sha256'],
            'sklearn_version': importlib.metadata.version('scikit-learn'),
            'generated_utc': datetime.now(timezone.utc).isoformat(),
        },
        'weather_availability': availability(origins, weather),
        'validation': records(metrics['validation']),
        'evaluation': records(metrics['test']),
        'monthly': records(pd.read_csv(out / 'metricas_mensuales_test.csv')),
        'top_features': top_features,
        'interpretation': 'La importancia describe el uso de variables en los árboles; no mide causalidad. La evaluación 2024 es retrospectiva y no representa una prueba ciega.',
    }
    write_json(public, result)
    print(pd.concat([metrics['validation'], metrics['test']]).to_string(index=False), flush=True)
    print(f'Resultados publicados en {public}', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=OUT)
    parser.add_argument('--public', type=Path, default=PUBLIC)
    args = parser.parse_args()
    run(args.out, args.public)
