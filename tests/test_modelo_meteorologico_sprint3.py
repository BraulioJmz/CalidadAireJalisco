"""Contrato de características del modelo adicional PM10 con meteorología."""
from pathlib import Path
import json
import sys
import unittest

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'pipeline'))
from modelo_meteorologico_sprint3 import WEATHER_FEATURES, augment_features, meteorology_features

ROOT = Path(__file__).resolve().parents[1]


class MeteorologicalModelTests(unittest.TestCase):
    def test_wind_direction_is_cyclic_and_missing_data_is_preserved(self):
        weather = pd.DataFrame({
            'ET': [18.0, 20.0, 21.0],
            'RH': [65.0, 50.0, 45.0],
            'WS': [1.0, 2.0, 0.5],
            'WD': [0.0, 360.0, np.nan],
        })
        result = meteorology_features(weather)
        self.assertEqual(result.shape, (3, len(WEATHER_FEATURES)))
        np.testing.assert_allclose(result[0, 3:], result[1, 3:], atol=1e-15)
        self.assertTrue(np.isnan(result[2, 3:]).all())

    def test_weather_features_do_not_remove_origins_with_missing_values(self):
        pm = np.ones((3, 47), dtype=float)
        weather = pd.DataFrame({
            'ET': [18.0, np.nan, 21.0],
            'RH': [65.0, 50.0, np.nan],
            'WS': [1.0, 2.0, 0.5],
            'WD': [0.0, 90.0, np.nan],
        })
        result = augment_features(pm, weather)
        self.assertEqual(result.shape, (3, 47 + len(WEATHER_FEATURES)))
        self.assertTrue(np.isnan(result[1, 47]))
        self.assertEqual(result[1, :47].tolist(), pm[1].tolist())

    def test_rejects_invalid_weather_ranges(self):
        weather = pd.DataFrame({'ET': [18.0], 'RH': [101.0], 'WS': [1.0], 'WD': [0.0]})
        with self.assertRaises(ValueError):
            meteorology_features(weather)

    def test_published_evaluation_matches_frozen_hgb_origins(self):
        output = ROOT / 'data/processed/sprint-3/modelo_meteorologico/predicciones_test.csv'
        original = ROOT / 'data/processed/sprint-3/modelado/predicciones/test_HGB.csv'
        public = ROOT / 'web/public/datos/sprint-3/modelo_meteorologico.json'
        forest, hgb = pd.read_csv(output), pd.read_csv(original)
        for horizon in (1, 2, 3):
            forest_h = forest[forest.horizon.eq(horizon)].sort_values('sample_id')
            hgb_h = hgb[hgb.horizon.eq(horizon)].sort_values('sample_id')
            self.assertEqual(forest_h.sample_id.tolist(), hgb_h.sample_id.tolist())
            self.assertEqual(forest_h.target_time.tolist(), hgb_h.target_time.tolist())
            np.testing.assert_array_equal(forest_h.observed.to_numpy(), hgb_h.observed.to_numpy())
            self.assertEqual(len(forest_h), 6225)
        result = json.loads(public.read_text(encoding='utf-8'))
        self.assertEqual(len(result['inputs']), 52)
        self.assertEqual({row['n'] for row in result['validation']}, {5536})
        self.assertEqual(len(result['validation']), 6)
        self.assertEqual({row['n'] for row in result['evaluation']}, {6225})
        self.assertEqual(len(result['evaluation']), 6)

    def test_random_forest_origin_files_cover_test_predictions_once(self):
        directory = ROOT / 'web/public/datos/sprint-3/predicciones-random-forest'
        output = ROOT / 'data/processed/sprint-3/modelo_meteorologico/predicciones_test.csv'
        files = sorted(directory.glob('2024-*.json'))
        self.assertEqual(len(files), 12)
        records = [row for path in files for row in json.loads(path.read_text(encoding='utf-8'))]
        self.assertEqual(len(records), 6225)
        self.assertEqual(len({row['origin'] for row in records}), 6225)
        self.assertTrue(all(len(row['target']) == 3 and len(row['observed']) == 3 for row in records))
        self.assertTrue(all({'RandomForest', 'persistencia', 'diaria'} <= set(row['models']) for row in records))
        published = pd.DataFrame([
            {
                'origin': row['origin'],
                'target_time': row['target'][index],
                'horizon': index + 1,
                'observed': row['observed'][index],
                'predicted': row['models']['RandomForest']['predicted'][index],
                'signed_error': row['models']['RandomForest']['error'][index],
            }
            for row in records for index in range(3)
        ]).sort_values(['origin', 'horizon']).reset_index(drop=True)
        trained = pd.read_csv(output).sort_values(['origin', 'horizon']).reset_index(drop=True)
        self.assertEqual(published[['origin', 'target_time', 'horizon']].to_dict('records'),
                         trained[['origin', 'target_time', 'horizon']].to_dict('records'))
        for column in ('observed', 'predicted', 'signed_error'):
            np.testing.assert_allclose(published[column], trained[column], atol=1e-12)


if __name__ == '__main__':
    unittest.main()
