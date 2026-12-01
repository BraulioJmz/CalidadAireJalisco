"use client";
import { useEffect, useRef, useState } from "react";
import type { EvaluationPoint, HourChunk, Metric, Metrics, Prediction, Summary } from "@/lib/academia";
import { chunkUrls, dateLabel, fmt, hourGrid, mergeHours, MONTHS, pad, shiftHour } from "@/lib/academia";
import { LineChart, Loading, MonthOptions, Motion, Panel, PointChart, Sections, Select, Table, useData } from "./Shared";
import { ForecastSeries } from "./ForecastSeries";
import { AlternativeModel } from "./AlternativeModel";
import { ExperimentalModelOverview } from "./ExperimentalModel";
import "./prediction.css";

const STAGES = [
  { title: "Entrenamiento inicial", period: "2015–2022", description: "Se ajustó un modelo para cada horizonte con los ejemplos de esos años." },
  { title: "Validación y selección", period: "2023", description: "Se compararon configuraciones con las predicciones de 2023 y se eligió la de menor MAE medio entre horizontes." },
  { title: "Reajuste final", period: "2015–2023", description: "Se volvió a ajustar la configuración elegida con los datos de ambas etapas." },
  { title: "Evaluación retrospectiva", period: "2024", description: "Se contrastó con las mediciones de 2024 el modelo final ajustado con datos hasta 2023." },
];

function ModelProcess({ summary }: { summary: Summary }) {
  return <Panel id="proceso-pm10" title="Cómo se preparó y evaluó el modelo" question="PM₁₀ · Estación Miravalle">
    <p>El modelo <strong>HistGradientBoostingRegressor (HGB)</strong> predice la concentración horaria de PM₁₀ a +1, +2 y +3 horas, en µg/m³. Al emitir cada predicción, usa 24 lecturas consecutivas hasta la hora de origen, resúmenes de esas lecturas y el calendario del origen (hora, día de la semana y posición en el año).</p>
    <ol className="am-model-stages">{STAGES.map(stage => <li key={stage.title}>
      <span>{stage.period}</span><h3>{stage.title}</h3><p>{stage.description}</p>
    </li>)}</ol>
    <p className="am-note">La evaluación exige las tres mediciones objetivo disponibles. Abarca {summary.model.n.toLocaleString("es-MX")} de {summary.model.expected.toLocaleString("es-MX")} horas de origen de 2024 ({fmt(summary.model.coverage, 1)} %). El modelo tiende a subestimar concentraciones altas. La evaluación es retrospectiva. Ya se había explorado 2024 de forma descriptiva.</p>
  </Panel>;
}

export function PredictionSection({ summary, selection, navigate }: {
  summary: Summary; selection: string; navigate: (path: string) => void;
}) {
  const [origin, setOrigin] = useState<string>();
  const routes = ["prediccion", "prediccion/origen", "prediccion/evaluacion", "prediccion/modelo", "prediccion/random-forest", "prediccion/experimental-delta"];
  const active = Math.max(0, routes.indexOf(selection));
  return <>
    <Sections labels={["Serie de 2024", "Explorar un origen", "Métricas y errores", "Modelo con meteorología", "Explorar Random Forest", "Experimental · cambio"]} active={active} label="Explorar la predicción"
      change={index => { if (index === 1) setOrigin(undefined); navigate(routes[index]); }} />
    {active === 5 ? <>
      <ExperimentalModelOverview />
      <PredictionView key="experimental-delta" summary={summary} modelKey="ExperimentalDelta"
        predictionFolder="predicciones-experimental" modelLabel="Experimental: cambio + tendencia" />
    </> : active === 4 ? <PredictionView key="random-forest" summary={summary} modelKey="RandomForest"
      predictionFolder="predicciones-random-forest" modelLabel="Random Forest + meteorología" />
      : active === 3 ? <AlternativeModel /> : active === 2 ? <Evaluation summary={summary} /> : active === 1 ? <PredictionView key={origin} summary={summary} initialOrigin={origin} /> : <>
      <ModelProcess summary={summary} />
      <ForecastSeries openOrigin={value => { setOrigin(value); navigate("prediccion/origen"); }} />
    </>}
  </>;
}

function PredictionView({ summary, initialOrigin, modelKey = "HGB", predictionFolder = "predicciones", modelLabel = "HistGradientBoostingRegressor" }: {
  summary: Summary; initialOrigin?: string; modelKey?: string; predictionFolder?: string; modelLabel?: string;
}) {
  const [month, setMonth] = useState(initialOrigin ? +initialOrigin.slice(5, 7) : 12);
  const [origin, setOrigin] = useState(initialOrigin ?? ""), [hours, setHours] = useState(48);
  const [chartOrigin, setChartOrigin] = useState<string>();
  const selectedHeading = useRef<HTMLParagraphElement>(null);
  const focusedFromSeries = useRef(false);
  const result = useData<Prediction[]>(`/datos/sprint-3/${predictionFolder}/2024-${pad(month)}.json`);
  useEffect(() => { if (result.data && !origin) setOrigin(result.data[0]?.origin ?? ""); }, [result.data, origin]);
  const selected = result.data?.find(r => r.origin.slice(0, 16) === origin.slice(0, 16));
  useEffect(() => {
    if (!initialOrigin || selected?.origin !== initialOrigin || focusedFromSeries.current) return;
    focusedFromSeries.current = true;
    selectedHeading.current?.focus();
  }, [initialOrigin, selected?.origin]);
  useEffect(() => {
    if (!chartOrigin || selected?.origin !== chartOrigin) return;
    selectedHeading.current?.focus();
    setChartOrigin(undefined);
  }, [chartOrigin, selected?.origin]);
  const normalized = origin.length === 16 ? `${origin}:00` : origin;
  const fullGrid = normalized ? hourGrid(shiftHour(normalized, -47), shiftHour(normalized, 3)) : [];
  const context = useData<HourChunk[]>(fullGrid.length ? chunkUrls(fullGrid[0], fullGrid[fullGrid.length - 1]) : null);
  const allObserved = mergeHours(context.data ?? null, fullGrid, "PM10");
  const grid = fullGrid.slice(48 - hours), observed = allObserved.slice(48 - hours);
  const modelForecast = selected?.models[modelKey]?.predicted ?? [];
  const maximum = Math.max(...allObserved.filter((v): v is number => v !== null), ...modelForecast, .001);
  const at = result.data?.findIndex(r => r.origin === selected?.origin) ?? -1;
  return <>
    <Panel title={`Un origen, tres horizontes · ${modelLabel}`} question="¿Qué anticipó el modelo desde una hora concreta y qué se observó después?">
      <div className="am-controls am-pred-controls"><Select label="Mes de origen · 2024" value={month} change={v => { setMonth(+v); setOrigin(""); }}><MonthOptions /></Select>
        <label className="am-select am-origin-input"><span>Origen t · hora local de los datos</span><input type="datetime-local" step={3600} value={origin.slice(0, 16)} min={`2024-${pad(month)}-01T00:00`} max={`2024-${pad(month)}-${pad(new Date(Date.UTC(2024, month, 0)).getUTCDate())}T23:00`} onChange={e => setOrigin(e.target.value)} /></label>
        <div className="am-origin-steps"><button type="button" aria-label="Origen disponible anterior" disabled={at <= 0} onClick={() => setOrigin(result.data![at - 1].origin)}>← Anterior</button><button type="button" aria-label="Siguiente origen disponible" disabled={at < 0 || at >= (result.data?.length ?? 0) - 1} onClick={() => setOrigin(result.data![at + 1].origin)}>Siguiente →</button></div></div>
      {!result.data ? <Loading error={result.error} /> : !selected ? <p className="am-status" role="status">Este origen no pertenece a la evaluación completa. No se imputan ni se generan pronósticos para las interrupciones. Elige otro origen disponible.</p> : <Motion signal={selected.origin} preset="detail">
        <p className="am-origin" ref={selectedHeading} tabIndex={-1}><span className="eyebrow">Origen de emisión</span><b>{dateLabel(selected.origin)}</b></p>
        <div className="am-forecast-summary" role="list" aria-label="Resumen de los tres horizontes">{[0, 1, 2].map(i => <article role="listitem" className="am-forecast-card" key={i} data-horizon={i + 1} data-target={selected.target[i]}><h3>+{i + 1} hora{i ? "s" : ""}</h3><p className="am-target-label">Fecha objetivo</p><time dateTime={selected.target[i]}><span>{selected.target[i].slice(0,10)}</span><b>{selected.target[i].slice(11,16)}</b></time><dl><div><dt>Concentración observada</dt><dd>{fmt(selected.observed[i])} <small>µg/m³</small></dd></div><div><dt>Predicción del modelo</dt><dd>{fmt(selected.models[modelKey].predicted[i])} <small>µg/m³</small></dd></div><div><dt>Diferencia</dt><dd>{selected.models[modelKey].error[i] > 0 ? "+" : ""}{fmt(selected.models[modelKey].error[i])} <small>µg/m³</small></dd></div></dl></article>)}</div>
        <p className="am-note">Diferencia = predicción − observado. Un valor positivo indica sobreestimación; uno negativo, subestimación. Los observados posteriores al origen solo sirven para contrastar el resultado.</p>
        <details className="am-prediction-detail"><summary>Tabla ampliada y referencias</summary><Table label="Pronósticos de PM10 y observados"><thead><tr><th>Horizonte</th><th>Fecha objetivo</th><th>Observado</th><th>Predicción del modelo</th><th>Diferencia</th><th>Última lectura conocida</th><th>Misma hora del día anterior</th></tr></thead><tbody>{[0, 1, 2].map(i => <tr key={i}><th>+{i + 1} h</th><td>{dateLabel(selected.target[i])}</td><td>{fmt(selected.observed[i])}</td><td>{fmt(selected.models[modelKey].predicted[i])}</td><td>{fmt(selected.models[modelKey].error[i])}</td><td>{fmt(selected.models.persistencia.predicted[i])}</td><td>{fmt(selected.models.diaria.predicted[i])}</td></tr>)}</tbody></Table><p className="am-note">Concentraciones y diferencias en µg/m³. «Última lectura conocida» repite la concentración del origen en los tres horizontes (persistencia). «Misma hora del día anterior» usa la lectura de 24 horas antes de cada fecha objetivo.</p></details>
      </Motion>}
    </Panel>
    {normalized && <Panel id="prediccion-contexto" title="Contexto observado y continuación predicha" question="¿Cómo se sitúan los tres pronósticos respecto al contexto observado?">
      <div className="am-controls"><Select label="Horas de contexto observado" value={hours} change={v => setHours(+v)}>{[6,12,48].map(h => <option key={h} value={h}>Últimas {h} horas + 3 horizontes</option>)}</Select></div>
      {!context.data ? <Loading error={context.error} /> : <LineChart title={`PM10 observado y predicho desde ${dateLabel(normalized)}`} labels={grid.map(t => t.slice(5, 16).replace("T", " "))} timestamps={grid} maximum={maximum} originIndex={hours - 1} unit="µg/m³" series={[
        { name: "Observado hasta el origen", color: "var(--ink)", values: grid.map((t, i) => t <= normalized ? observed[i] : null) },
        { name: "Observado después del origen (solo para evaluar)", color: "var(--muted)", values: grid.map((t, i) => t > normalized ? observed[i] : null) },
        { name: `Predicción · ${modelLabel}`, color: "var(--am-serie-a)", dash: true, values: grid.map(t => { const i = selected?.target.indexOf(t) ?? -1; return i >= 0 ? selected!.models[modelKey].predicted[i] : null; }) },
      ]} />}
      <p className="am-note">Desde {dateLabel(grid[0])} hasta {dateLabel(grid[grid.length - 1])}. Las {hours} horas de contexto incluyen el origen. El acercamiento conserva la escala vertical del contexto completo de 48 horas y los tres horizontes.</p>
      <p className="am-callout">Son concentraciones horarias, no categorías del Índice AIRE Y SALUD: clasificar PM10 requiere las ventanas y reglas correspondientes. El umbral diagnóstico de {summary.model.threshold} µg/m³ tampoco es una categoría normativa.</p>
    </Panel>}
    {predictionFolder && <ForecastSeries
      openOrigin={value => { setMonth(+value.slice(5, 7)); setOrigin(value.slice(0, 16)); setChartOrigin(value); }}
      predictionFolder={predictionFolder} modelKey={modelKey} modelLabel={modelLabel} showErrorChart={false}
    />}
  </>;
}

const modelLabel: Record<string, string> = { HGB: "Modelo", persistencia: "Última lectura conocida", diaria: "Misma hora del día anterior", lineal: "Regresión lineal (mismas 47 variables)" };
// La regresión lineal se agregó después de la entrega del reporte; no forma parte del experimento congelado.
const TABLE_MODELS = ["HGB", "persistencia", "diaria", "lineal"];

function MetricTable({ rows }: { rows: Metric[] }) {
  return <Table label="Métricas del modelo y sus tres referencias"><thead><tr><th>Modelo</th><th>Horizonte</th><th>n</th><th>MAE</th><th>RMSE</th><th>R²</th><th>Sesgo</th></tr></thead><tbody>{[1, 2, 3].flatMap(h => TABLE_MODELS.map(model => { const r = rows.find(r => r.horizon === h && r.model === model); return r ? <tr key={`${h}-${model}`}><th>{modelLabel[model]}{model === "lineal" && <small className="am-metric-added">Añadida después del reporte</small>}</th><td>+{h} h</td><td>{r.n.toLocaleString("es-MX")}</td><td>{fmt(r.mae)}</td><td>{fmt(r.rmse)}</td><td title={r.r2_reason ?? ""}>{r.r2 == null ? `No calculable (${r.r2_reason})` : fmt(r.r2, 3)}</td><td>{fmt(r.bias)}</td></tr> : null; }))}</tbody></Table>;
}

type RefitMetrics = { fit_period: string; evaluation_period: string; metrics: Metric[] };

function StageMetrics({ frozen, error }: { frozen?: Metric[]; error?: string }) {
  const refit = useData<RefitMetrics>("/datos/sprint-3/complemento_reajuste.json");
  const stages = [
    { name: "Entrenamiento inicial · en muestra", partition: "train", period: "2015–2022" },
    { name: "Validación · selección", partition: "validation", period: "2023" },
    { name: "Reajuste final · en muestra", partition: "refit_in_sample", period: refit.data?.evaluation_period },
    { name: "Evaluación retrospectiva", partition: "test", period: "2024" },
  ];
  return <Panel id="metricas-etapas" title="Errores por etapa" question="¿Con qué muestras se calculó cada métrica?">
    <p>Los errores <strong>en muestra</strong> se calculan con los mismos ejemplos usados para ajustar cada versión del modelo. En validación, 2023 sirvió para elegir la configuración. Las métricas de 2024 corresponden al modelo final ajustado con 2015–2023.</p>
    {!frozen || !refit.data ? <Loading error={error ?? refit.error} /> :
      <div className="am-stage-metrics">{stages.map(stage => {
        const rows = stage.partition === "refit_in_sample"
          ? refit.data!.metrics : frozen.filter(row => row.partition === stage.partition && row.model === "HGB");
        const fit = stage.partition === "refit_in_sample" ? refit.data!.fit_period : rows[0]?.fit_period?.replace("-", "–");
        return <section key={stage.partition} data-stage={stage.partition}>
          <h3>{stage.name}</h3>
          <p className="am-note">Ajuste {fit} · Evaluado {stage.period} · n = {rows[0]?.n.toLocaleString("es-MX")} por horizonte</p>
          <table aria-label={stage.name}><thead><tr><th scope="col">Horizonte</th><th scope="col">MAE</th><th scope="col">RMSE</th><th scope="col">R²</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.horizon}><th scope="row">+{row.horizon} h</th><td>{fmt(row.mae)}</td><td>{fmt(row.rmse)}</td><td>{fmt(row.r2, 3)}</td></tr>)}</tbody>
          </table>
        </section>;
      })}</div>}
    <p className="am-note">MAE y RMSE en µg/m³. R² sin unidad. El error en muestra del reajuste se obtuvo con los modelos guardados y las 47,380 ventanas originales de reajuste. <a className="am-text-link" href="/datos/sprint-3/complemento_reajuste.json" download>Descargar el complemento y su procedencia</a>.</p>
  </Panel>;
}

export function Evaluation({ summary }: { summary: Summary }) {
  const [month, setMonth] = useState(0), [horizon, setHorizon] = useState(1);
  const metrics = useData<Metrics>("/datos/sprint-3/metricas.json");
  const linear = useData<Metrics>("/datos/sprint-3/comparacion_lineal.json");
  const points = useData<EvaluationPoint[]>(`/datos/sprint-3/evaluacion/h${horizon}-m${month}.json`);
  const rows = metrics.data ? [metrics.data, linear.data].flatMap(d => d ? (month === 0 ? d.globales : d.mensuales) : []).filter(r => r.partition === "test" && (month === 0 || r.month === month)) : [];
  const high = metrics.data ? [metrics.data, linear.data].flatMap(d => d?.altas ?? []).filter(r => r.partition === "test" && r.month === month) : [];
  // Reducción del MAE del modelo frente a la regresión lineal en todo 2024, calculada desde los JSON publicados.
  const linearGain = [1, 2, 3].map(h => { const m = metrics.data?.globales.find(r => r.partition === "test" && r.model === "HGB" && r.horizon === h)?.mae, l = linear.data?.globales.find(r => r.horizon === h)?.mae;
    return m != null && l != null ? 100 * (l - m) / l : null; });
  const lineMetrics = metrics.data?.mensuales.filter(r => r.partition === "test" && r.horizon === horizon) ?? [];
  return <>
    <StageMetrics frozen={metrics.data?.globales} error={metrics.error} />
    <Panel id="evaluacion-error" title="Evaluar frente a tres referencias" question="¿Cuánto error tiene cada horizonte sobre las mismas fechas evaluadas?">
      <div className="am-controls"><Select label="Mes de fecha objetivo · 2024" value={month} change={v => setMonth(+v)}><MonthOptions all /></Select><Select label="Horizonte de las gráficas" value={horizon} change={v => setHorizon(+v)}>{[1, 2, 3].map(h => <option key={h} value={h}>+{h} horas</option>)}</Select></div>
      {!metrics.data ? <Loading error={metrics.error} /> : <><MetricTable rows={rows} /><p className="am-note">Las referencias usan la última lectura del origen (persistencia) o la misma hora objetivo del día anterior. No necesitan observaciones futuras.</p>{linearGain.every(v => v != null) && <p className="am-note">La regresión lineal usa las mismas 47 variables, el mismo reajuste 2015–2023 y las mismas fechas evaluadas de 2024. Se entrenó el 30 de noviembre de 2026, después de la entrega del reporte, y no forma parte del experimento congelado. En todo 2024, el MAE del modelo es {linearGain.map(v => `${fmt(v, 1)} %`).join(", ").replace(/, ([^,]*)$/, " y $1")} menor que el de la regresión lineal a +1, +2 y +3 horas.</p>}<p className="am-note">MAE, RMSE y sesgo en µg/m³; R² adimensional y conservado aunque sea negativo. El filtro mensual usa la fecha objetivo; no el mes del origen. El conjunto global es idéntico entre horizontes y modelos. Los n mensuales pueden variar al cruzar un mes entre horizontes.</p>
      <LineChart title={`MAE mensual 2024 a +${horizon} h`} unit="MAE · µg/m³" labels={MONTHS.map(m => m.slice(0, 3))} series={["HGB", "persistencia", "diaria"].map((model, i) => ({ name: modelLabel[model], color: ["var(--am-serie-a)", "var(--am-serie-b)", "var(--am-serie-c)"][i], values: MONTHS.map((_, j) => lineMetrics.find(r => r.model === model && r.month === j + 1)?.mae ?? null), n: MONTHS.map((_, j) => lineMetrics.find(r => r.model === model && r.month === j + 1)?.n ?? 0) }))} />
      <details><summary>Concentraciones altas: observado ≥114 µg/m³</summary><p className="am-note">Percentil 90 de las horas utilizables de entrenamiento 2015–2022, no una banda normativa. El modelo tiende a subestimar estas concentraciones; los R² de ese estrato pueden ser negativos.</p><MetricTable rows={high} /></details></>}
    </Panel>
    <div className="am-grid-2"><Panel title="Observado frente a predicho" question="¿Dónde se apartan los pronósticos de las concentraciones observadas?">
      {!points.data ? <Loading error={points.error} /> : <><PointChart title={`Dispersión del modelo 2024 +${horizon} h`} xLabel="Observado (µg/m³)" yLabel="Predicho (µg/m³)" identity points={points.data.map(p => ({ x: p.observed, y: p.predicted, label: `Origen ${p.origin}; objetivo ${p.target_time}` }))} /><p className="am-note">n={points.data.length.toLocaleString("es-MX")} puntos, todos los de la consulta. La diagonal indica coincidencia; se conservan los extremos.</p></>}
    </Panel><Panel title="Error firmado" question="¿Cuándo sobreestima y cuándo subestima el modelo?">
      {!points.data ? <Loading error={points.error} /> : <><PointChart title={`Error firmado del modelo 2024 +${horizon} h`} xLabel="Observado (µg/m³)" yLabel="Predicho − observado (µg/m³)" zero points={points.data.map(p => ({ x: p.observed, y: p.signed_error, label: `Origen ${p.origin}; objetivo ${p.target_time}` }))} /><p className="am-note">Positivo: sobreestimación. Negativo: subestimación. El sesgo global pequeño puede ocultar subestimación de los picos.</p></>}
    </Panel></div>
    <details className="am-experiment"><summary>Protocolo y límites de interpretación</summary><Panel title="Alcance de la evaluación" question="¿Hasta dónde llega la evidencia predictiva y qué sigue sin demostrar?">
      <p>Entrenamiento 2015–2022, selección con 2023 y reajuste 2015–2023 antes de evaluar 2024. La configuración se eligió antes de evaluar 2024 y permanece congelada.</p>
      <p>El MAE global mejora frente a la referencia de la última lectura conocida, pero no en todos los meses: julio de 2024 a +1 h es ligeramente peor. En concentraciones altas hay subestimación, con R² negativos a +2 y +3 h. No se ajustaron decisiones usando estos errores.</p>
      <p>Los huecos condicionan la población del 70.9 %; las ventanas se solapan y no son observaciones independientes. No demuestra disponibilidad en tiempo real, ausencia de retrasos, calibración instrumental, causalidad ni desempeño en las horas omitidas.</p>
    </Panel></details>
  </>;
}
