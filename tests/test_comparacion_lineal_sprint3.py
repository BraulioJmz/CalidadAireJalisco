"""Regresión lineal de comparación: mismas variables, mismas muestras y evidencia intacta."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
MODELADO = ROOT / 'data/processed/sprint-3/modelado'
WEB = ROOT / 'web/public/datos/sprint-3/comparacion_lineal.json'
SCRIPT = ROOT / 'pipeline/lineal_sprint3.py'

# Cifras de la evaluación retrospectiva 2024 (+1, +2 y +3 h).
ESPERADO = {
    'Lineal': {'mae': (17.09, 22.93, 25.31), 'rmse': (28.77, 37.05, 40.28), 'r2': (0.715, 0.528, 0.445)},
    'HGB': {'mae': (16.21, 20.73, 22.80), 'rmse': (27.72, 33.98, 36.94), 'r2': (0.736, 0.603, 0.533)},
}


def firmas(carpeta):
    return {p.relative_to(carpeta).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(carpeta.rglob('*')) if p.is_file()}


class ComparacionLinealTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.antes = firmas(MODELADO)
        cls.tmp = tempfile.TemporaryDirectory()
        cls.salida = Path(cls.tmp.name) / 'comparacion_lineal'
        cls.proceso = subprocess.run([sys.executable, '-X', 'utf8', str(SCRIPT), str(MODELADO), str(cls.salida)],
                                     cwd=ROOT, capture_output=True, text=True)
        cls.despues = firmas(MODELADO)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_script_termina_y_no_modifica_evidencia_congelada(self):
        self.assertEqual(self.proceso.returncode, 0, self.proceso.stderr)
        self.assertEqual(self.antes, self.despues)

    def test_mismas_47_variables(self):
        variables = json.loads((MODELADO / 'config_congelada.json').read_text(encoding='utf-8'))['features']
        x = np.load(MODELADO / 'features.npy', allow_pickle=False)
        self.assertEqual(len(variables), 47)
        self.assertEqual(x.shape[1], len(variables))

    def test_mismas_particiones(self):
        o = pd.read_csv(MODELADO / 'origenes.csv')
        test = o.partition.eq('test')
        conteos = ((o.partition.eq('train') & o.included).sum(), (o.partition.eq('validation') & o.included).sum(),
                   (o.refit_included & ~test).sum(), (test & o.included).sum())
        self.assertEqual(tuple(int(c) for c in conteos), (41844, 5536, 47380, 6225))

    def test_mismas_muestras_que_el_hgb(self):
        metricas = pd.read_csv(self.salida / 'metricas_lineal_vs_hgb.csv')
        validacion = metricas[metricas.etapa.eq('validacion_2023') & metricas.modelo.eq('Lineal')]
        evaluacion = metricas[metricas.etapa.eq('evaluacion_2024')]
        self.assertEqual(validacion.n.tolist(), [5536] * 3)
        self.assertEqual(evaluacion.n.tolist(), [6225] * 6)
        lineal = pd.read_csv(self.salida / 'test_lineal.csv')
        hgb = pd.read_csv(MODELADO / 'predicciones/test_HGB.csv')
        for h in (1, 2, 3):
            a = lineal[lineal.horizon.eq(h)].sort_values('sample_id')
            b = hgb[hgb.horizon.eq(h)].sort_values('sample_id')
            self.assertEqual(a.sample_id.tolist(), b.sample_id.tolist())
            np.testing.assert_array_equal(a.observed.to_numpy(), b.observed.to_numpy())

    def test_cifras_2024(self):
        m = pd.read_csv(self.salida / 'metricas_lineal_vs_hgb.csv')
        m = m[m.etapa.eq('evaluacion_2024')]
        for modelo, valores in ESPERADO.items():
            filas = m[m.modelo.eq(modelo)].sort_values('horizonte')
            for metrica, esperados in valores.items():
                np.testing.assert_allclose(filas[metrica].to_numpy(), esperados, atol=0.005, err_msg=f'{modelo} {metrica}')

    def test_json_web_coincide_con_el_csv(self):
        web = json.loads(WEB.read_text(encoding='utf-8'))
        m = pd.read_csv(self.salida / 'metricas_lineal_vs_hgb.csv')
        m = m[m.etapa.eq('evaluacion_2024') & m.modelo.eq('Lineal')].set_index('horizonte')
        self.assertEqual(len(web['globales']), 3)
        for fila in web['globales']:
            self.assertEqual(fila['model'], 'lineal')
            self.assertEqual(fila['n'], 6225)
            for metrica in ('mae', 'rmse', 'r2'):
                self.assertAlmostEqual(fila[metrica], m.loc[fila['horizon'], metrica], places=3)
        self.assertEqual(sum(r['n'] for r in web['mensuales'] if r['horizon'] == 1), 6225)
        self.assertEqual({r['month'] for r in web['altas']}, set(range(13)))


if __name__ == '__main__':
    unittest.main()
