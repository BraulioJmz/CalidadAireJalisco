"use client";

import { fmt } from "@/lib/academia";
import { Loading, Panel, Table, useData } from "./Shared";

type ModelMetric = {
  model: string;
  horizon: number;
  n: number;
  mae: number | null;
  rmse: number | null;
  bias: number | null;
};
type Partition = "validation" | "test";
type Results = {
  model_name: string;
  family: string;
  target: string;
  trend_features: string[];
  parameters: Record<string, string | number>;
  fit: {
    train: string;
    validation: string;
    final: string;
    evaluation: string;
    source: string;
    weather_variables: string[];
    missing_weather: string;
    fit_duration_seconds: {
      initial: number;
      final_refit: number;
      total: number;
      scope: string;
    };
  };
  comparison: Record<Partition, ModelMetric[]>;
  rapid_rise: Record<Partition, ModelMetric[]>;
  interpretation: string;
};

const LABELS: Record<string, string> = {
  HistGradientBoostingRegressor: "HistGradientBoostingRegressor actual",
  "RandomForest + meteorología": "Random Forest + meteorología",
  "Experimental: cambio + tendencia": "Experimental: cambio + tendencia",
};

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return minutes > 0
    ? `${minutes} min ${fmt(seconds % 60, 1)} s`
    : `${fmt(seconds, 1)} s`;
}

function MetricTable({ rows, title }: { rows: ModelMetric[]; title: string }) {
  return <Table label={title}>
    <thead><tr><th>Horizonte</th><th>Modelo</th><th>n</th><th>MAE</th><th>RMSE</th><th>Sesgo</th></tr></thead>
    <tbody>{[1, 2, 3].flatMap(h => rows.filter(row => row.horizon === h).map(row =>
      <tr key={`${h}-${row.model}`}><th>+{h} h</th><td>{LABELS[row.model] ?? row.model}</td><td>{row.n.toLocaleString("es-MX")}</td>
        <td>{fmt(row.mae)}</td><td>{fmt(row.rmse)}</td><td>{fmt(row.bias)}</td></tr>))}</tbody>
  </Table>;
}

function metric(rows: ModelMetric[], model: string, horizon: number) {
  return rows.find(row => row.model === model && row.horizon === horizon);
}

function signed(value: number, precision = 2) {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${fmt(Math.abs(value), precision)}`;
}

function ResultsReadout({ result }: { result: Results }) {
  const experimental = "Experimental: cambio + tendencia";
  const hgb = "HistGradientBoostingRegressor";
  const maeChanges = [1, 2, 3].map(horizon => {
    const baseline = metric(result.comparison.test, hgb, horizon)?.mae;
    const candidate = metric(result.comparison.test, experimental, horizon)?.mae;
    return baseline != null && candidate != null ? 100 * (candidate - baseline) / baseline : null;
  });
  const rmseChanges = [1, 2, 3].map(horizon => {
    const baseline = metric(result.comparison.test, hgb, horizon)?.rmse;
    const candidate = metric(result.comparison.test, experimental, horizon)?.rmse;
    return baseline != null && candidate != null ? candidate - baseline : null;
  });
  const rapidMaeChanges = [1, 2, 3].map(horizon => {
    const baseline = metric(result.rapid_rise.test, hgb, horizon)?.mae;
    const candidate = metric(result.rapid_rise.test, experimental, horizon)?.mae;
    return baseline != null && candidate != null ? candidate - baseline : null;
  });
  if ([...maeChanges, ...rmseChanges, ...rapidMaeChanges].some(value => value == null)) return null;
  return <Panel title="Lectura de resultados" question="¿El experimento mejora el error global y las subidas rápidas?">
    <p>En 2024, el cambio porcentual de MAE (experimental − HGB) es {maeChanges.map(value => `${signed(value!, 1)} %`).join(", ")} a +1, +2 y +3 h; valores negativos favorecen el experimento. El cambio de RMSE es {rmseChanges.map(value => `${signed(value!)} µg/m³`).join(", ")}. En subidas rápidas, el cambio de MAE (experimental − HGB) es {rapidMaeChanges.map(value => `${signed(value!)} µg/m³`).join(", ")}.</p>
    <p className="am-note">La mejora de MAE es moderada y no se mantiene en los picos ni en los errores grandes. Este candidato no es superior de forma consistente y no demuestra que elimine el retraso; se conserva como experimento, sin reemplazar el modelo vigente ni desplazar las fechas.</p>
  </Panel>;
}

export function ExperimentalModelOverview() {
  const result = useData<Results>("/datos/sprint-3/modelo_delta_experimental.json");
  return <>
    <Panel title="Experimento: predecir cambio y tendencia" question="¿Aprender cuánto cambia PM10 reduce el retraso sin desplazar las fechas?">
      {!result.data ? <Loading error={result.error} /> : <>
        <p><strong>Modelo:</strong> {result.data.model_name} — {result.data.family}. Se ajustan tres estimadores independientes, uno para cada horizonte (+1, +2 y +3 h).</p>
        <p><strong>Tiempo de ajuste medido:</strong> {formatDuration(result.data.fit.fit_duration_seconds.total)} en total: {formatDuration(result.data.fit.fit_duration_seconds.initial)} en el entrenamiento inicial y {formatDuration(result.data.fit.fit_duration_seconds.final_refit)} en el reajuste final. {result.data.fit.fit_duration_seconds.scope}</p>
        <p>Este estimador experimental predice <strong>{result.data.target}</strong>. Después suma el cambio a la última lectura disponible. Así conserva la fecha objetivo real; no adelanta ni desplaza la gráfica.</p>
        <p>Usa 24 lecturas de PM10 hasta la hora de origen, calendario y meteorología medida solo en ese origen. Se agregan cambios recientes de PM10 a {result.data.trend_features.map(feature => feature.replace("cambio_pm10_", "")).join(", ")} horas. La salida se limita a concentraciones no negativas.</p>
        <ol className="am-model-stages">
          <li><span>{result.data.fit.train}</span><h3>Entrenamiento inicial</h3><p>Un estimador independiente por horizonte con pérdida de error absoluto.</p></li>
          <li><span>{result.data.fit.validation}</span><h3>Validación</h3><p>Se compara con HGB y Random Forest sobre los mismos orígenes, sin usar 2024 para seleccionar.</p></li>
          <li><span>{result.data.fit.final}</span><h3>Reajuste final</h3><p>Se vuelve a ajustar la configuración experimental con los años disponibles hasta 2023.</p></li>
          <li><span>{result.data.fit.evaluation}</span><h3>Evaluación retrospectiva</h3><p>Los resultados de 2024 son retrospectivos, no una prueba ciega.</p></li>
        </ol>
        <p className="am-note">Configuración: {Object.entries(result.data.parameters).map(([key, value]) => `${key}=${value}`).join(" · ")}. Las variables meteorológicas ausentes se conservan. {result.data.interpretation}</p>
      </>}
    </Panel>
    {result.data && <>
      <div className="am-stage-metrics">
        <Panel title="Comparación · validación 2023" question="¿Qué variante generalizó mejor antes del reajuste final?">
          <MetricTable rows={result.data.comparison.validation} title="HGB, Random Forest y modelo experimental en validación 2023" />
          <p className="am-note">MAE, RMSE y sesgo en µg/m³; valores menores de MAE y RMSE indican menor error.</p>
        </Panel>
        <Panel title="Comparación retrospectiva · 2024" question="¿Se mantiene el resultado en los orígenes de 2024?">
          <MetricTable rows={result.data.comparison.test} title="HGB, Random Forest y modelo experimental en evaluación 2024" />
          <p className="am-note">Mismas fechas y 6,225 orígenes completos para cada modelo. 2024 ya se exploró durante el desarrollo; no se presenta como test independiente.</p>
        </Panel>
      </div>
      <ResultsReadout result={result.data} />
      <Panel title="Diagnóstico en subidas rápidas" question="¿Cómo responde cuando PM10 sube al menos 20 µg/m³ desde el origen?">
        <p>Este corte ayuda a detectar retrasos en los aumentos, aunque no sustituye la evaluación global.</p>
        <MetricTable rows={result.data.rapid_rise.validation} title="Error en subidas rápidas de PM10 durante validación 2023" />
        <MetricTable rows={result.data.rapid_rise.test} title="Error en subidas rápidas de PM10 durante evaluación retrospectiva 2024" />
        <p className="am-note">Subida rápida = PM10 observado en el objetivo − lectura PM10 del origen ≥20 µg/m³. Es un diagnóstico exploratorio, no un umbral normativo.</p>
      </Panel>
    </>}
  </>;
}
