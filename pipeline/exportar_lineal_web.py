"""Exporta al sitio la comparación con regresión lineal (posterior al reporte).

Lee las salidas de `lineal_sprint3.py` y las predicciones congeladas del HGB.
Calcula métricas globales, mensuales (por mes de la fecha objetivo) y de
concentraciones altas con las mismas funciones del experimento
(`pm10_modelado.metrics_tables`). Antes de escribir, recalcula las del HGB
con la misma regla y exige que coincidan con las publicadas en
`web/public/datos/sprint-3/metricas.json`; si no coinciden, se detiene.

No modifica ningún archivo de `data/processed/sprint-3/modelado/` ni
`metricas.json`; solo escribe `web/public/datos/sprint-3/comparacion_lineal.json`.

Uso (desde la raíz):
  python pipeline/lineal_sprint3.py data/processed/sprint-3/modelado data/processed/sprint-3/comparacion_lineal
  python pipeline/exportar_lineal_web.py
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import pandas as pd

from pm10_modelado import ROOT, OUT as MODELO, metrics_tables, read_json, write_json

LINEAL = ROOT / 'data/processed/sprint-3/comparacion_lineal'
PUBLIC = ROOT / 'web/public/datos/sprint-3'
DESTINO = PUBLIC / 'comparacion_lineal.json'
CLAVES = {'globales': ['horizon'], 'mensuales': ['horizon', 'month'], 'altas': ['horizon', 'month']}


def limpiar(registros):
    """Mismo formato que metricas.json: NaN y texto vacío pasan a null."""
    salida = []
    for r in registros:
        fila = {}
        for k, v in r.items():
            if isinstance(v, float) and math.isnan(v):
                v = None
            if k == 'r2_reason' and v == '':
                v = None
            if k == 'threshold_train_p90' and v is not None and float(v).is_integer():
                v = int(v)
            fila[k] = v
        salida.append(fila)
    return salida


def comprobar_hgb(calculadas, publicadas):
    """Exige que la regla reproduzca exactamente las métricas congeladas del HGB."""
    columnas = ['n', 'mae', 'rmse', 'r2', 'bias']
    for tipo, claves in CLAVES.items():
        nuevo = calculadas[tipo]
        nuevo = nuevo[nuevo.model.eq('HGB')].set_index(claves).sort_index()
        viejo = pd.DataFrame(publicadas[tipo])
        viejo = viejo[viejo.model.eq('HGB') & viejo.partition.eq('test')].set_index(claves).sort_index()
        if list(nuevo.index) != list(viejo.index):
            raise SystemExit(f'HGB {tipo}: las filas no coinciden con metricas.json')
        for c in columnas:
            a, b = nuevo[c].astype(float), viejo[c].astype(float)
            iguales = ((a - b).abs() <= 1e-9 * b.abs().clip(lower=1)) | (a.isna() & b.isna())
            if not iguales.all():
                raise SystemExit(f'HGB {tipo}.{c}: no reproduce metricas.json; no se exporta')


def exportar():
    umbral = read_json(MODELO / 'config_congelada.json')['high_diagnostic']['train_p90']
    hgb = pd.read_csv(MODELO / 'predicciones/test_HGB.csv', float_precision='round_trip')
    lineal = pd.read_csv(LINEAL / 'test_lineal.csv', float_precision='round_trip')
    # Mismas muestras que el HGB; la fecha objetivo se toma de sus predicciones congeladas.
    fechas = hgb[['sample_id', 'horizon', 'target_time', 'observed']]
    lineal = lineal.merge(fechas, on=['sample_id', 'horizon'], how='left', suffixes=('', '_hgb'), validate='one_to_one')
    if len(lineal) != len(hgb) or lineal.target_time.isna().any():
        raise SystemExit('La regresión lineal no usa exactamente las muestras del HGB')
    if not (lineal.observed == lineal.observed_hgb).all():
        raise SystemExit('Observados distintos entre la regresión lineal y el HGB')
    lineal = lineal.assign(model='lineal', partition='test', fit_period='2015-2023')

    globales, mensuales, altas = metrics_tables([hgb, lineal], umbral)
    calculadas = {'globales': globales, 'mensuales': mensuales, 'altas': altas}
    publicadas = json.loads((PUBLIC / 'metricas.json').read_text(encoding='utf-8'))
    comprobar_hgb(calculadas, publicadas)

    datos = {tipo: limpiar(t[t.model.eq('lineal')].to_dict('records')) for tipo, t in calculadas.items()}
    datos['procedencia'] = {
        'modelo': 'LinearRegression (scikit-learn) por horizonte',
        'variables': len(read_json(MODELO / 'config_congelada.json')['features']),
        'ajuste': '2015–2023 (mismas ventanas de reajuste del HGB)',
        'evaluacion': '2024, mismas 6,225 muestras por horizonte que el HGB',
        'fecha': '2026-11-30',
        'nota': 'Comparación agregada después de la entrega del reporte; no forma parte del experimento congelado.',
        'script': 'pipeline/lineal_sprint3.py',
    }
    write_json(DESTINO, datos)
    print(f'{DESTINO.relative_to(ROOT)}: {len(datos["globales"])} globales, '
          f'{len(datos["mensuales"])} mensuales, {len(datos["altas"])} altas')


if __name__ == '__main__':
    exportar()
