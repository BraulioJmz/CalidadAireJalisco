"use client";
import { useEffect, useState } from "react";
import type { Pollutant, Relation, Summary } from "@/lib/academia";
import { fmt, MONTHS } from "@/lib/academia";
import { Loading, MonthOptions, Panel, PointChart, Select, useData } from "./Shared";

const VARIABLES = [
  { key: "RH", name: "Humedad relativa", days: "más húmedos", unit: "%" },
  { key: "WS", name: "Velocidad del viento", days: "con más viento", unit: "m/s" },
  { key: "ET", name: "Temperatura", days: "más cálidos", unit: "°C" },
] as const;
type Variable = (typeof VARIABLES)[number];
type MonthlyRho = { year: number; month: number; pollutant: string; variable: string; n: number; expected: number; rho: number | null };

/** Lectura en palabras de ρ de Spearman. Rangos orientativos habituales; describen asociación, no causa. */
const shown = (rho: number) => Math.round(rho * 100) / 100; // se clasifica el mismo valor que se muestra
function strength(rho: number) {
  const a = Math.abs(shown(rho));
  return a < .2 ? "sin relación clara" : a < .4 ? "relación débil" : a < .6 ? "relación moderada" : "relación fuerte";
}
function reading(rho: number, v: Variable, pol: Pollutant) {
  if (Math.abs(shown(rho)) < .2) return `Los días ${v.days} no tuvieron ${pol.label} claramente mayor ni menor.`;
  return `En los días ${v.days}, ${pol.label} tendió a ser ${rho < 0 ? "menor" : "mayor"}.`;
}
const median = (values: number[]) => { const s = [...values].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** El CSV de descargas es el mismo archivo que data/processed/sprint-3/historico/meteorologia.csv; se lee una sola vez. */
let decadeCache: Promise<MonthlyRho[]> | null = null;
function useDecade() {
  const [rows, setRows] = useState<MonthlyRho[] | null>(null), [error, setError] = useState<string>();
  useEffect(() => {
    decadeCache ??= fetch("/descargas/sprint-3/meteorologia.csv").then(r => { if (!r.ok) throw new Error(`No se pudo cargar la década (${r.status}).`); return r.text(); }).then(text => {
      const [head, ...lines] = text.trim().split(/\r?\n/), keys = head.split(",");
      return lines.map(line => { const c = Object.fromEntries(line.split(",").map((v, i) => [keys[i], v]));
        return { year: +c.year, month: +c.month, pollutant: c.pollutant, variable: c.variable, n: +c.n, expected: +c.expected, rho: c.rho === "" ? null : +c.rho }; });
    });
    let alive = true;
    decadeCache.then(r => alive && setRows(r)).catch(e => { decadeCache = null; if (alive) setError(String(e.message)); });
    return () => { alive = false; };
  }, []);
  return { rows, error };
}

export function Weather({ summary, pol }: { summary: Summary; pol: Pollutant }) {
  const [year, setYear] = useState(2024), [month, setMonth] = useState(12), [variable, setVariable] = useState<Variable["key"]>("RH");
  const monthly = useData<Relation[]>(`/datos/sprint-3/meteorologia/${year}-${String(month).padStart(2, "0")}.json`);
  const decade = useDecade();
  const rows = monthly.data?.filter(r => r.pollutant === pol.key) ?? [];
  const selected = VARIABLES.find(v => v.key === variable)!, relation = rows.find(r => r.variable === variable);
  const period = `${MONTHS[month - 1].toLowerCase()} de ${year}`;
  return <>
    <Panel id="historico-meteorologia" title="El tiempo y las concentraciones" question={`¿Cómo se movió ${pol.label} junto con la humedad, el viento y la temperatura?`}>
      <p className="am-callout" role="note">ρ (rho de Spearman) va de −1 a 1 y describe si dos variables suben o bajan juntas día a día. <strong>No demuestra que una cause la otra:</strong> ambas pueden responder a la estación del año, a la hora de las mediciones o a otros factores.</p>
      <div className="am-controls"><Select label="Año" value={year} change={v => setYear(+v)}>{summary.years.map(y => <option key={y}>{y}</option>)}</Select><Select label="Mes" value={month} change={v => setMonth(+v)}><MonthOptions /></Select></div>
      {!monthly.data ? <Loading error={monthly.error} /> : <>
        <div className="am-weather-cards" role="group" aria-label={`ρ de ${pol.label} con cada variable, ${period}`}>{VARIABLES.map(v => {
          const r = rows.find(x => x.variable === v.key);
          return <button type="button" key={v.key} aria-pressed={variable === v.key} onClick={() => setVariable(v.key)}>
            <span>{v.name}</span>
            {r?.rho == null ? <><b>No calculable</b><small>{r && r.n < 15 ? `Solo ${r.n} de ${r.expected} días con ambos datos (se necesitan 15).` : "Sin variación suficiente para calcularla."}</small></>
              : <><b>ρ = {fmt(r.rho, 2)}</b><small>{strength(r.rho)[0].toUpperCase() + strength(r.rho).slice(1)} · {r.n}/{r.expected} días</small><em>{reading(r.rho, v, pol)}</em></>}
          </button>;
        })}</div>
        {relation && <><PointChart title={`${pol.label} y ${selected.name.toLowerCase()} por día, ${period}`} xLabel={`${selected.name} · promedio diario (${selected.unit})`} yLabel={`${pol.label} · valor diario (${pol.unit})`} fitX points={relation.points.map(p => ({ x: p.x, y: p.y, label: p.date }))} />
          <p className="am-note">Cada punto es un día de {period} con dato de ambas variables. {pol.statistic}. Elige otra variable en las tarjetas.</p></>}
      </>}
    </Panel>
    <Panel id="historico-meteorologia-decada" title="¿Se repite en la década?" question={`¿Qué tan estable es esa relación de un mes a otro entre 2015 y 2024?`}>
      {!decade.rows ? <Loading error={decade.error} /> : <DecadeStrip rows={decade.rows.filter(r => r.pollutant === pol.key)} year={year} month={month} pol={pol} />}
    </Panel>
  </>;
}

function DecadeStrip({ rows, year, month, pol }: { rows: MonthlyRho[]; year: number; month: number; pol: Pollutant }) {
  const pct = (rho: number) => `${((rho + 1) / 2 * 100).toFixed(2)}%`;
  const summaries = VARIABLES.map(v => { const valid = rows.filter(r => r.variable === v.key && r.rho !== null); return { v, valid, med: valid.length ? median(valid.map(r => r.rho!)) : null }; });
  return <figure className="am-rho-strip" aria-label={`ρ mensual de ${pol.label} con cada variable, 2015–2024`}>
    <div className="am-rho-axis" aria-hidden="true"><span /><div>{[-1, -.5, 0, .5, 1].map(t => <span key={t} style={{ left: pct(t) }}>{t === 0 ? "0" : fmt(t, 1)}</span>)}</div><span /></div>
    <ol>{summaries.map(({ v, valid, med }) => <li key={v.key}>
      <b>{v.name}</b>
      <div className="am-rho-track"><i className="am-rho-zero" style={{ left: "50%" }} />
        {valid.map(r => { const current = r.year === year && r.month === month, label = `${MONTHS[r.month - 1]} ${r.year}: ρ = ${fmt(r.rho, 2)} (${r.n}/${r.expected} días)`;
          return <span key={`${r.year}-${r.month}`} className={current ? "am-rho-dot am-rho-current" : "am-rho-dot"} style={{ left: pct(r.rho!) }} title={label} />; })}
        {med !== null && <i className="am-rho-median" style={{ left: pct(med) }} title={`Mediana: ${fmt(med, 2)}`} />}
      </div>
      <span className="am-rho-value">{med === null ? "Sin meses" : <>Mediana {fmt(med, 2)}<small>{valid.length} meses con ρ</small></>}</span>
    </li>)}</ol>
    <figcaption className="s2-legend"><span><i className="am-rho-key" />Un mes</span><span><i className="am-rho-key am-rho-current" />Mes seleccionado</span><span><i className="am-rho-key am-rho-key-median" />Mediana de la década</span></figcaption>
    <p className="am-note">Solo se cuentan los meses con al menos 15 días con ambos datos; los demás no tienen ρ. Los meses cubren temporadas distintas, así que la mediana resume la década sin separar invierno y verano. Asociación descriptiva, sin p-valores ni causalidad.</p>
  </figure>;
}
