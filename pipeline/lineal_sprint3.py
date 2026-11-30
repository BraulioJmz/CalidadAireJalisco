"""Regresión lineal de comparación para PM10 a +1, +2 y +3 h.

Usa exactamente las mismas 47 variables, las mismas ventanas y la misma
separación temporal que el HGB congelado (C05):
  - desarrollo: ajuste 2015-2022, evaluación 2023
  - final: reajuste 2015-2023, evaluación retrospectiva 2024
No modifica ningún archivo del experimento; solo lee features.npy,
targets.npy, origenes.csv y las predicciones guardadas del HGB.

Uso (desde la raíz):
  python pipeline/lineal_sprint3.py data/processed/sprint-3/modelado data/processed/sprint-3/comparacion_lineal
Después, `python pipeline/exportar_lineal_web.py` publica las métricas en el sitio.
"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

x = np.load(src / 'features.npy', allow_pickle=False)
y = np.load(src / 'targets.npy', allow_pickle=False)
o = pd.read_csv(src / 'origenes.csv')
assert len(o) == len(x) == len(y)

train = (o.partition.eq('train') & o.included).to_numpy()
val = (o.partition.eq('validation') & o.included).to_numpy()
refit = o.refit_included.to_numpy() & ~o.partition.eq('test').to_numpy()
test = (o.partition.eq('test') & o.included).to_numpy()
assert (train.sum(), val.sum(), refit.sum(), test.sum()) == (41844, 5536, 47380, 6225)

THRESHOLD = 114.0  # percentil 90 del entrenamiento, el mismo del experimento HGB


def metrics(obs, pred):
    e = pred - obs
    return {'n': len(obs), 'mae': mean_absolute_error(obs, pred),
            'rmse': mean_squared_error(obs, pred) ** 0.5, 'r2': r2_score(obs, pred),
            'bias': float(e.mean())}


rows, preds = [], []
for stage, fit_mask, eval_mask, part in [('validacion_2023', train, val, 'validation'),
                                         ('evaluacion_2024', refit, test, 'test')]:
    for h in (1, 2, 3):
        model = LinearRegression().fit(x[fit_mask], y[fit_mask, h - 1])
        p = model.predict(x[eval_mask])
        obs = y[eval_mask, h - 1]
        high = obs >= THRESHOLD
        rows.append({'etapa': stage, 'modelo': 'Lineal', 'horizonte': h, **metrics(obs, p),
                     'negativas': int((p < 0).sum()),
                     'mae_altas': mean_absolute_error(obs[high], p[high]),
                     'sesgo_altas': float((p[high] - obs[high]).mean()), 'n_altas': int(high.sum())})
        if part == 'test':
            preds.append(pd.DataFrame({'sample_id': o.sample_id[eval_mask].to_numpy(), 'horizon': h,
                                       'observed': obs, 'predicted': p}))

# HGB guardado sobre las mismas muestras, para comparar en la misma tabla
hgb = pd.read_csv(src / 'predicciones/test_HGB.csv')
for h, g in hgb.groupby('horizon'):
    high = g.observed >= THRESHOLD
    rows.append({'etapa': 'evaluacion_2024', 'modelo': 'HGB', 'horizonte': h,
                 **metrics(g.observed.to_numpy(), g.predicted.to_numpy()),
                 'negativas': int((g.predicted < 0).sum()),
                 'mae_altas': mean_absolute_error(g.observed[high], g.predicted[high]),
                 'sesgo_altas': float((g.predicted[high] - g.observed[high]).mean()), 'n_altas': int(high.sum())})

table = pd.DataFrame(rows)
table.to_csv(out / 'metricas_lineal_vs_hgb.csv', index=False, float_format='%.4f')
pd.concat(preds).to_csv(out / 'test_lineal.csv', index=False, float_format='%.6f')
print(table.round(3).to_string(index=False))
