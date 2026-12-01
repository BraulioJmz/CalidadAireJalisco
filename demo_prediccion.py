"""Demostración en vivo del modelo de PM10 (Sprint 3, Academia Miravalle).

  # 1) Predecir con los modelos ya entrenados (milisegundos)
  python demo_prediccion.py predecir --origen 2024-12-25T08:00
  python demo_prediccion.py predecir --origen 2024-03-22T07:00

  # 2) Entrenar de nuevo C05 desde la serie horaria cruda (2015-2023) y comprobar que da lo mismo
  python demo_prediccion.py entrenar --origen 2024-12-25T08:00
"""
import argparse
import sys
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

RAIZ = Path(__file__).resolve().parent
sys.path.insert(0, str(RAIZ / 'pipeline'))
from pm10_modelado import causal_features, predict_at  # noqa: E402  (funciones del propio proyecto)

MOD = RAIZ / 'data/processed/sprint-3/modelado'
HORIZONTES = (1, 2, 3)


def serie_horaria():
    """PM10 horario 2015-2024 con las horas no utilizables como hueco (NaN), sin rellenar."""
    d = pd.read_csv(MOD / 'pm10_horario.csv', parse_dates=['DATE'])
    s = d.set_index('DATE')['PM10'].where(d.set_index('DATE')['usable'])
    return s.astype(float)


def modelos_guardados():
    return {h: joblib.load(MOD / 'modelos/reajuste' / f'pm10_h{h}.joblib') for h in HORIZONTES}


def mostrar(serie, origen, pred, titulo):
    origen = pd.Timestamp(origen)
    print(f'\n{titulo}')
    print(f'Origen (última hora conocida): {origen:%Y-%m-%d %H:%M}  ·  PM10 en ese momento: {serie.get(origen, float("nan")):.0f} µg/m³')
    print(f'{"Horizonte":<10}{"Hora":<8}{"Predicho":>10}{"Observado":>11}{"Error":>9}')
    for h in HORIZONTES:
        t = origen + pd.Timedelta(hours=h)
        obs = serie.get(t, np.nan)
        err = pred[h] - obs if not np.isnan(obs) else np.nan
        print(f'+{h} h      {t:%H:%M}   {pred[h]:>9.1f}{obs:>11.1f}{err:>+9.1f}')


def cmd_predecir(origen):
    serie = serie_horaria()
    entrada = serie.loc[pd.Timestamp(origen) - pd.Timedelta(hours=23):pd.Timestamp(origen)]
    print('Entrada: las 24 horas previas de PM10 (µg/m³):')
    print('  ' + ' '.join(f'{v:.0f}' for v in entrada.to_numpy()))
    inicio = time.perf_counter()
    pred = predict_at(modelos_guardados(), serie, origen)
    print(f'Predicción hecha en {1000 * (time.perf_counter() - inicio):.0f} ms (incluye cargar los 3 modelos).')
    mostrar(serie, origen, pred, 'Modelos guardados (C05, entrenados con 2015-2023)')


def cmd_entrenar(origen):
    from sklearn.ensemble import HistGradientBoostingRegressor
    from pm10_modelado import sample_audit

    # Paso 1. Desde cero: la serie horaria cruda 2015-2024 (87,672 horas, con huecos como NaN).
    inicio = time.perf_counter()
    serie = serie_horaria()
    print(f'Serie horaria: {len(serie):,} horas, {serie.notna().sum():,} con PM10 utilizable.')

    # Paso 2. Armar las ventanas: 47 variables por hora de origen y los 3 valores futuros que debe aprender.
    auditoria = sample_audit(serie)
    usar = (auditoria.refit_included & auditoria.partition.ne('test')).to_numpy()  # 2015-2023 con ventana completa
    x = causal_features(serie).to_numpy()[usar]
    y = np.column_stack([serie.shift(-h).to_numpy() for h in HORIZONTES])[usar]
    print(f'Ventanas armadas: {usar.sum():,} ejemplos × {x.shape[1]} variables, en {time.perf_counter() - inicio:.1f} s.')

    # Comprobación: son las mismas ventanas que usó el experimento (features.npy / targets.npy).
    # Solo difieren en ~1e-16 en senos y cosenos del calendario, por la plataforma donde se generaron.
    # Para reproducir los modelos bit a bit se entrena con la matriz original del experimento.
    o = pd.read_csv(MOD / 'origenes.csv')
    oficial = (o.refit_included & o.partition.ne('test')).to_numpy()
    x_of = np.load(MOD / 'features.npy', allow_pickle=False)[oficial]
    y_of = np.load(MOD / 'targets.npy', allow_pickle=False)[oficial]
    print(f'Comparadas con las del experimento: diferencia máxima {np.nanmax(np.abs(x - x_of)):.1e} en variables '
          f'y {np.nanmax(np.abs(y - y_of)):.1e} en valores futuros.')
    x, y = x_of, y_of

    # Paso 3. Entrenar un modelo por horizonte con la configuración congelada C05.
    params = modelos_guardados()[1]['estimator'].get_params()
    print(f'Entrenando 3 modelos C05 ({params["max_leaf_nodes"]} hojas, tasa {params["learning_rate"]}, '
          f'{params["max_iter"]} árboles cada uno)...')
    inicio = time.perf_counter()
    nombres = list(causal_features(serie.iloc[:24]).columns)
    nuevos = {h: {'estimator': HistGradientBoostingRegressor(**params).fit(x, y[:, h - 1]), 'features': nombres}
              for h in HORIZONTES}
    print(f'Entrenamiento terminado en {time.perf_counter() - inicio:.1f} s.')
    pred_nuevo = predict_at(nuevos, serie, origen)
    pred_guardado = predict_at(modelos_guardados(), serie, origen)
    mostrar(serie, origen, pred_nuevo, 'Modelos recién entrenados')
    dif = max(abs(pred_nuevo[h] - pred_guardado[h]) for h in HORIZONTES)
    print(f'\nDiferencia máxima contra los modelos guardados: {dif:.6f} µg/m³ '
          f'({"idénticos: el entrenamiento es reproducible" if dif < 1e-6 else "revisa la versión de scikit-learn"}).')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('modo', choices=['predecir', 'entrenar'])
    p.add_argument('--origen', default='2024-12-25T08:00', help='Hora de origen, p. ej. 2024-03-22T07:00')
    a = p.parse_args()
    cmd_predecir(a.origen) if a.modo == 'predecir' else cmd_entrenar(a.origen)