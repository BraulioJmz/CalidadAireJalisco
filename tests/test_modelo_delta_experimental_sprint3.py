import json
from pathlib import Path
import sys
import unittest

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
from modelo_delta_experimental_sprint3 import TREND_FEATURES, add_trend_features


class ExperimentalDeltaModelTests(unittest.TestCase):
    def test_trend_features_use_only_values_at_or_before_the_origin(self):
        names = [
            "pm10_lag_0", "pm10_lag_1", "pm10_lag_3", "pm10_lag_6", "pm10_lag_12",
            "ET_origen",
        ]
        features = np.array([[20, 18, 15, 11, 5, 23]], dtype=float)
        result = add_trend_features(features, names)
        self.assertEqual(result.shape, (1, len(names) + len(TREND_FEATURES)))
        np.testing.assert_array_equal(result[0, -4:], [2, 5, 9, 15])

    def test_exported_predictions_match_training_rows_and_targets(self):
        output = ROOT / "data/processed/sprint-3/modelo_delta_experimental/predicciones_test.csv"
        directory = ROOT / "web/public/datos/sprint-3/predicciones-experimental"
        result_path = ROOT / "web/public/datos/sprint-3/modelo_delta_experimental.json"
        files = sorted(directory.glob("2024-*.json"))
        self.assertEqual(len(files), 12)
        records = [row for path in files for row in json.loads(path.read_text(encoding="utf-8"))]
        self.assertEqual(len(records), 6225)
        self.assertEqual(len({row["origin"] for row in records}), 6225)
        self.assertTrue(all({"ExperimentalDelta", "persistencia", "diaria"} <= set(row["models"]) for row in records))
        published = pd.DataFrame([
            {
                "origin": row["origin"],
                "target_time": row["target"][index],
                "horizon": index + 1,
                "observed": row["observed"][index],
                "predicted": row["models"]["ExperimentalDelta"]["predicted"][index],
                "signed_error": row["models"]["ExperimentalDelta"]["error"][index],
            }
            for row in records for index in range(3)
        ]).sort_values(["origin", "horizon"]).reset_index(drop=True)
        trained = pd.read_csv(output).sort_values(["origin", "horizon"]).reset_index(drop=True)
        self.assertEqual(
            published[["origin", "target_time", "horizon"]].to_dict("records"),
            trained[["origin", "target_time", "horizon"]].to_dict("records"),
        )
        for column in ("observed", "predicted", "signed_error"):
            np.testing.assert_allclose(published[column], trained[column], atol=1e-12)
        result = json.loads(result_path.read_text(encoding="utf-8"))
        self.assertEqual(
            result["family"],
            "HistGradientBoostingRegressor sobre cambio PM10 + tendencias recientes",
        )
        durations = result["fit"]["fit_duration_seconds"]
        self.assertEqual(set(durations) - {"scope"}, {"initial", "final_refit", "total"})
        self.assertTrue(all(np.isfinite(durations[key]) and durations[key] >= 0
                            for key in ("initial", "final_refit", "total")))
        self.assertAlmostEqual(durations["total"], durations["initial"] + durations["final_refit"], places=2)
        for partition, count in (("validation", 5536), ("test", 6225)):
            rows = result["comparison"][partition]
            self.assertEqual(len(rows), 9)
            self.assertEqual({row["n"] for row in rows}, {count})
            self.assertEqual(len(result["rapid_rise"][partition]), 9)


if __name__ == "__main__":
    unittest.main()
