# Reproducir en macOS o Linux

Los documentos de cada entrega (`docs/sprints/sprint-2/REPRODUCIR.md`, `docs/sprints/sprint-3/modelado/RESULTADOS.md`, `docs/sprints/sprint-3/integracion/INTEGRACION_TECNICA.md`) traen los comandos de Windows con los que se generó la evidencia. Esos archivos forman parte de la evidencia congelada y no se editan. Esta nota da sus equivalentes en macOS y Linux.

## 1. Entorno

Se necesita **Python 3.12**: `requirements-sprint2-lock.txt` fija `pandas==2.2.3` y `numpy==2.3.5`, que no publican paquetes para Python 3.13 o 3.14.

```bash
# macOS con Homebrew (en Linux, el paquete python3.12 de la distribución)
brew install python@3.12
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements-sprint3-modelado.txt   # incluye el lock del Sprint 2
python --version                                   # Python 3.12.x

cd web && npm ci && cd ..                          # Node 22
```

## 2. Equivalencias

| Windows (PowerShell) | macOS / Linux |
|---|---|
| `.\.venv\Scripts\python.exe …` | `.venv/bin/python …` (o `python …` con el entorno activado) |
| `pipeline\archivo.py` | `pipeline/archivo.py` |
| `data\source\sprint-2\originales\BD_2023.xlsx` | `data/source/sprint-2/originales/BD_2023.xlsx` |
| `Set-Location web` | `cd web` |
| `npm.cmd …` | `npm …` |

Las banderas `-X utf8 -W error` se conservan igual.

## 3. Comprobación de la versión actual

```bash
python -X utf8 -W error -m pytest tests -q          # 121 pruebas
cd web
node scripts/validar-integracion.mjs
node scripts/validar-sprint2.mjs
node scripts/validar-calendario.mjs
npm run lint                                        # tsc --noEmit
npm run build
npm run dev                                         # http://localhost:3000
```

## 4. Regenerar resultados por entrega

```bash
# Sprint 2
python -X utf8 -W error pipeline/anual.py
python -X utf8 -W error pipeline/exportar_sprint2_web.py
python -X utf8 -W error pipeline/figuras_sprint2.py

# Sprint 3: histórico e integración web
python -X utf8 -W error pipeline/historico_sprint3.py
python -X utf8 -W error pipeline/exportar_integracion_sprint3.py
python -X utf8 -W error pipeline/figuras_integracion_sprint3.py
```

El modelo C05 está **congelado**: no se vuelve a entrenar (`preparar_modelado_sprint3.py` y `entrenar_sprint3.py`) salvo que el equipo lo decida, porque cambiaría las firmas SHA-256 de la evidencia.

## 5. Verificadores (`pipeline/verificar_*.py`)

Los verificadores **escriben su resultado dentro de la evidencia congelada**. Por ejemplo, `verificar_modelado_sprint3.py` escribe en `data/processed/sprint-3/modelado/`, `verificar_sprint2.py` en `docs/sprints/sprint-2/`, y algunos reescriben incluso `data/source/sprint-2/MIR_*.csv`. Por eso se corren en una copia desechable:

```bash
git worktree add --detach /tmp/verif HEAD
cd /tmp/verif
for v in verificar_inventario_sprint3 verificar_modelado_sprint3 verificar_integracion_sprint3 \
         verificar_calendario verificar_revision02 verificar_sprint2; do
  /ruta/al/repo/.venv/bin/python -X utf8 pipeline/$v.py > /tmp/$v.log 2>&1; echo "$v: $?"
done
cd - && git worktree remove --force /tmp/verif
```

**Resultado esperado en macOS/Linux (estado de `main` en `cca2a90`):** los seis terminan con falla en su primera comprobación de conservación. Hay dos causas:

1. comparan contra listas de archivos que las entregas posteriores modificaron a propósito (`.gitattributes`, `web/lib/site.ts`, `web/app/page.tsx`…);
2. varias firmas se calcularon en Windows con saltos de línea CRLF; en un checkout con LF el contenido es idéntico, pero el SHA-256 no coincide.

Para revisar una rama, lo que importa es que el resultado sea **igual al de `main`**, no que pasen.
