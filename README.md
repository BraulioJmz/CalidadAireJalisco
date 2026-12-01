# Calidad del aire · Miravalle (MIR)

Proyecto de **Análisis y Visualización de la Información** (Universidad de Guadalajara, Equipo 3). Nuestra "agencia" es una institución
académica ficticia, la **Academia Miravalle**, que usa los datos de SEMADET y la **NOM-172-SEMARNAT-2023**
(Índice AIRE Y SALUD) para decidir cuándo y cómo realizar actividades al aire libre.

## Estado al cierre del proyecto (diciembre de 2026)

El sitio es el dashboard final y reúne las tres entregas:

| Entrega | Periodo y pregunta | Ruta | Documentación |
|---|---|---|---|
| 1 | Marzo 2024: del dato horario a la información | `/sprint-1` (reporte técnico) | [`docs/sprints/sprint-1.md`](docs/sprints/sprint-1.md) |
| 2 | 2023 frente a 2024 con criterios comparables | `/sprint-2` | [`docs/sprints/sprint-2/REPRODUCIR.md`](docs/sprints/sprint-2/REPRODUCIR.md), [decisiones](docs/sprints/sprint-2/decisiones_metodologicas.md) |
| 3 | Histórico 2015–2024 y predicción de PM10 a +1, +2 y +3 h (HistGradientBoostingRegressor, configuración C05 congelada) | `/` (tablero) y `/sprint-3` | [resultados del modelo](docs/sprints/sprint-3/modelado/RESULTADOS.md), [integración](docs/sprints/sprint-3/integracion/INTEGRACION_TECNICA.md) |

El tablero (`/`) tiene cuatro vistas: **Panorama** (hallazgos y recorrido de las tres entregas), **Histórico** (series y categorías, comparación de periodos, meteorología y cobertura), **Episodios** y **Predicción**. `/metodologia` explica los criterios. Las entregas 1 y 2 conservan sus datos y textos; las etiquetas `entrega-sprint-1` y `entrega-sprint-2` marcan exactamente lo entregado.

Desarrollo, Git y estructura: [`docs/DESARROLLO.md`](docs/DESARROLLO.md). Calendario comparativo: [reproducción y verificación](docs/sprints/sprint-2/calendario/REPRODUCIR_CALENDARIO.md).

## Comprobar la versión actual

Requiere **Python 3.12** (el lock fija `pandas==2.2.3`, que no se instala en 3.13+) y Node 22.

### Levantar el sitio localmente (Windows / PowerShell)

Para ver el dashboard no hace falta volver a entrenar los modelos; el sitio carga los resultados versionados:

```powershell
Set-Location web
npm ci                 # solo la primera vez
npm run dev
```

Abre `http://localhost:3000`. Detén el servidor con `Ctrl+C`. Si también necesitas preparar el entorno Python para reproducir los análisis, desde la raíz:

```powershell
Set-Location ..
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-sprint3-modelado.txt
```

macOS / Linux (guía completa en [`docs/REPRODUCIR_MACOS.md`](docs/REPRODUCIR_MACOS.md)):

```bash
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements-sprint3-modelado.txt
python -X utf8 -W error -m pytest tests -q
cd web && npm ci && node scripts/validar-integracion.mjs && node scripts/validar-sprint2.mjs && npm run lint && npm run build
```

Windows (PowerShell):

```powershell
.\.venv\Scripts\python.exe -X utf8 -W error -m pytest tests -q
Set-Location web
node scripts/validar-integracion.mjs
node scripts/validar-sprint2.mjs
npm run lint
npm run build
```

Los informes, firmas y capturas conservados identifican las revisiones históricas que ensayaron. No deben presentarse como verificación vigente de una interfaz posterior. Los originales de ambos años están en `data/source/sprint-2/originales/`, incluidos en Git para que un clon pueda reproducir el análisis; `.gitattributes` conserva los bytes de los recursos firmados sin conversión automática de saltos de línea. Los ZIP, entornos, compilaciones y credenciales quedan fuera del repositorio.

```
calidad-aire-miravalle/
├─ pipeline/            Python: NOM-172 (Sprint 1), análisis anual (Sprint 2), histórico y modelo PM10 (Sprint 3), verificadores
├─ tests/               pruebas de NowCast, reglas, regresión de marzo, Sprint 2 y Sprint 3
├─ config/              fuentes y protocolo congelado del modelo
├─ data/source/         originales de SEMADET (evidencia; no se modifica)
├─ data/processed/      salidas de cada entrega (las de sprint-3/modelado e historico están congeladas)
├─ docs/sprints/        resumen, decisiones y evidencia de cada entrega
└─ web/                 sitio Next.js (dashboard final)
   ├─ app/page.tsx              tablero: Panorama, Histórico, Episodios y Predicción
   ├─ app/sprint-1, app/sprint-2  entregas 1 y 2
   ├─ app/metodologia/          criterios y fuentes
   ├─ components/academia/      vistas del tablero (archivo.css aplica su sistema visual a las entregas 1 y 2)
   ├─ lib/site.ts               nombre de la academia y registro de entregas
   └─ public/datos/sprint-3/    JSON que consume el tablero
```

## Pipeline del Sprint 1 (Python)

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python pipeline/procesar.py --periodo 2024-03        # ETL + cálculos + JSON del sitio (usa BD_2024.xlsx si está en la raíz)
python pipeline/etl.py --periodo 2024-03             # solo el ETL
python pipeline/calculos.py --periodo 2024-03        # solo Archivo1 y Archivo2
python pipeline/reporte.py --periodo 2024-03         # solo el reporte en texto para Word
python pipeline/mapa.py                              # regenera el mapa (descarga los límites de INEGI la primera vez)
python -m pytest tests
```

`BD_2024.xlsx` va en la raíz y no se versiona (~9 MB). Si no está, el pipeline usa el año limpio ya versionado.

### Criterios NOM-172 aplicados (resumen)

| Contaminante | Indicador horario | Indicador diario | Bandas (límite superior Buena / Aceptable / Mala / Muy Mala) |
|---|---|---|---|
| PM₁₀ | NowCast 12 h (factor 0.714) | Promedio 24 h, entero | 45 / 60 / 132 / 213 µg/m³ |
| PM₂.₅ | NowCast 12 h (factor 0.694) | Promedio 24 h, entero | 15 / 33 / 79 / 130 µg/m³ |
| O₃ | Valor horario | Máximo horario, 3 decimales | 0.058 / 0.090 / 0.135 / 0.175 ppm |
| CO | Promedio móvil 8 h (≥ 6 de 8) | Máximo del promedio 8 h, 2 decimales | 5 / 9 / 12 / 16 ppm |

Partículas: columna «a partir de enero de 2024» de las tablas 4 y 5 (fecha de los datos). Suficiencia diaria: 18 de 24 h.
Redondeo half-up (numeral 5.2.4). Colores RGB de la tabla 11 y mensajes de la tabla 12 para tres grupos de población.

## Sitio (Next.js)

```bash
cd web
npm ci
npm run dev          # http://localhost:3000
npm run build        # verificación antes de subir
```

### Vercel
Importar el repositorio en vercel.com y en **Settings → Build & Deployment → Root Directory** poner `web`.
Framework: Next.js (se detecta solo). Cada rama y cada pull request obtiene su propio enlace de vista previa;
`main` es producción.

## Flujo de trabajo (Git)

- `main` es producción (Vercel publica cada push). **No se hace commit directo a `main`.**
- `develop` integra el trabajo y tiene su propia vista previa en Vercel.
- Una rama por cambio significativo desde `develop` (`feature/…`, `fix/…`, `refactor/…`, `docs/…`), integrada con PR o `merge --no-ff`.
- `develop` → `main` solo con la aprobación del equipo.
- Las entregas pasadas se preservan con etiquetas (`entrega-sprint-1`, `entrega-sprint-2`).

Antes de integrar una rama: pruebas, validadores web, lint y build (ver arriba). Los `pipeline/verificar_*.py` escriben su resultado dentro de la evidencia congelada; córrelos en un worktree desechable (detalles en [`docs/REPRODUCIR_MACOS.md`](docs/REPRODUCIR_MACOS.md)).
