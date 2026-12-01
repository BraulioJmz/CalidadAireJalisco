"use client";
import { useState } from "react";
import { fmt, MONTHS } from "@/lib/academia";
import { LineChart, Loading, Panel, Select, Table, useData } from "./Shared";

type ModelMetric = {
  model: string; horizon: number; n: number; mae: number | null;
  rmse: number | null; r2: number | null; bias: number | null;
};
type Results = {
  model_name: string;
  family: string;
  inputs: string[];
  parameters: Record<string, string | number | boolean>;
  fit: { train: string; validation: string; final: string; evaluation: string; missing_weather: string; source: string };
  weather_variables: { name: string; description: string }[];
  weather_availability: Record<string, { n: number; completos: number; disponibles: Record<string, number> }>;
  validation: ModelMetric[];
  evaluation: ModelMetric[];
  monthly: (ModelMetric & { month: number })[];
  top_features: { feature: string; importance: number }[];
  interpretation: string;
};

const LABELS: Record<string, string> = {
  HistGradientBoostingRegressor: "HistGradientBoostingRegressor (actual)",
  "RandomForest + meteorología": "Random Forest + meteorología (nuevo)",
};

function MetricsTable({ rows, title }: { rows: ModelMetric[]; title: string }) {
  return <Table label={title}>
    <thead><tr><th>Horizonte</th><th>Modelo</th><th>n</th><th>MAE</th><th>RMSE</th><th>R²</th><th>Sesgo</th></tr></thead>
    <tbody>{[1, 2, 3].flatMap(h => rows.filter(row => row.horizon === h).map(row =>
      <tr key={`${h}-${row.model}`}><th>+{h} h</th><td>{LABELS[row.model] ?? row.model}</td><td>{row.n.toLocaleString("es-MX")}</td>
        <td>{fmt(row.mae)}</td><td>{fmt(row.rmse)}</td><td>{fmt(row.r2, 3)}</td><td>{fmt(row.bias)}</td></tr>))}</tbody>
  </Table>;
}

export function AlternativeModel() {
  const result = useData<Results>("/datos/sprint-3/modelo_meteorologico.json");
  const [horizon, setHorizon] = useState(1);
  const monthly = result.data?.monthly.filter(row => row.horizon === horizon) ?? [];
  return <>
    <Panel id="modelo-meteorologico" title="Modelo adicional: Random Forest + meteorología" question="¿Mejora al sumar condiciones meteorológicas medidas en el origen?">
      {!result.data ? <Loading error={result.error} /> : <>
        <p>Se añadió un <strong>{result.data.family}</strong> independiente al modelo HGB existente. Predice PM₁₀ a +1, +2 y +3 horas con las mismas 47 variables de historia y calendario, más temperatura exterior (ET), humedad relativa (RH), velocidad (WS) y dirección (WD) del viento medidas en la hora de origen. La dirección se codifica con seno y coseno para respetar su naturaleza circular.</p>
        <p>Las variables meteorológicas solo se usan en <strong>t</strong>, nunca las de las horas objetivo. Los valores ausentes se conservan como NaN y los árboles aprenden cómo tratarlos; no se imputan datos ni se eliminan ventanas. Ambos modelos se comparan sobre exactamente los mismos orígenes.</p>
        <h3>Cómo se entrenó</h3>
        <ol className="am-model-stages">
          <li><span>{result.data.fit.train}</span><h3>Entrenamiento inicial</h3><p>Un estimador independiente por horizonte; parámetros fijados antes de mirar 2024.</p></li>
          <li><span>{result.data.fit.validation}</span><h3>Validación</h3><p>Se reportan resultados de 2023.</p></li>
          <li><span>{result.data.fit.final}</span><h3>Reajuste final</h3><p>La misma configuración se vuelve a ajustar con los años disponibles hasta 2023.</p></li>
          <li><span>{result.data.fit.evaluation}</span><h3>Comparación retrospectiva</h3><p>HGB y Random Forest comparten las mismas fechas objetivo y 6,225 orígenes en 2024.</p></li>
        </ol>
        <p className="am-note">Configuración fija: {Object.entries(result.data.parameters).map(([key, value]) => `${key}=${value}`).join(" · ")}.</p>
      </>}
    </Panel>
    {result.data && <>
      <div className="am-stage-metrics">
        <Panel title="Validación · 2023" question="Muestras no usadas para ajustar el entrenamiento inicial">
          <MetricsTable rows={result.data.validation} title="Comparación de HGB y Random Forest en validación 2023" />
          <p className="am-note">Ajuste: 2015–2022. Mismos orígenes para ambos modelos.</p>
        </Panel>
        <Panel title="Evaluación · 2024" question="Comparación retrospectiva, no ciega">
          <MetricsTable rows={result.data.evaluation} title="Comparación de HGB y Random Forest en evaluación 2024" />
          <p className="am-note">Ajuste: 2015–2023. MAE, RMSE y sesgo en µg/m³; R² sin unidad. Diferencia = predicción − observado.</p>
        </Panel>
      </div>
      <Panel title="Error mensual en 2024" question="¿El nuevo modelo mejora en todos los meses?">
        <div className="am-controls"><Select label="Horizonte" value={horizon} change={value => setHorizon(+value)}>{[1, 2, 3].map(h => <option key={h} value={h}>+{h} horas</option>)}</Select></div>
        <LineChart title={`MAE mensual · +${horizon} h`} unit="MAE · µg/m³" labels={MONTHS.map(month => month.slice(0, 3))} series={["HistGradientBoostingRegressor", "RandomForest + meteorología"].map((model, index) => ({
          name: LABELS[model], color: index === 0 ? "var(--am-serie-a)" : "var(--am-serie-b)",
          values: MONTHS.map((_, month) => monthly.find(row => row.model === model && row.month === month + 1)?.mae ?? null),
          n: MONTHS.map((_, month) => monthly.find(row => row.model === model && row.month === month + 1)?.n ?? 0),
        }))} />
        <p className="am-note">Se agrupa por mes de la fecha objetivo. El conteo puede variar entre horizontes al cruzar el final de un mes.</p>
      </Panel>
      <div className="am-stage-metrics">
        <Panel title="Disponibilidad meteorológica" question="¿Cuántas mediciones hay en los mismos orígenes?">
          <Table label="Disponibilidad de variables meteorológicas por etapa">
            <thead><tr><th>Etapa</th><th>Orígenes</th><th>ET</th><th>RH</th><th>WS</th><th>WD</th><th>Las cuatro</th></tr></thead>
            <tbody>{["train", "validation", "refit", "test"].map(stage => {
              const availability = result.data!.weather_availability[stage];
              return <tr key={stage}><th>{stage === "train" ? "Entrenamiento 2015–2022" : stage === "validation" ? "Validación 2023" : stage === "refit" ? "Reajuste 2015–2023" : "Evaluación 2024"}</th>
                <td>{availability.n.toLocaleString("es-MX")}</td>{["ET", "RH", "WS", "WD"].map(name => <td key={name}>{availability.disponibles[name].toLocaleString("es-MX")}</td>)}
                <td>{availability.completos.toLocaleString("es-MX")}</td></tr>;
            })}</tbody>
          </Table>
          <p className="am-note">El modelo conserva las ventanas aunque alguna medición meteorológica falte; los conteos muestran disponibilidad, no muestras descartadas.</p>
        </Panel>
        <Panel title="Variables más utilizadas" question="¿Qué variables usaron los árboles para dividir sus datos?">
          <Table label="Importancia media de variables en los tres estimadores finales">
            <thead><tr><th>Variable</th><th>Importancia</th></tr></thead>
            <tbody>{result.data.top_features.map(row => <tr key={row.feature}><th>{row.feature}</th><td>{fmt(row.importance, 4)}</td></tr>)}</tbody>
          </Table>
          <p className="am-note">{result.data.interpretation}</p>
        </Panel>
      </div>
    </>}
  </>;
}
