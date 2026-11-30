"use client";
import { useState } from "react";
import type { Coverage, Day, Historical as HistoricalData, Pair, Pollutant, Summary } from "@/lib/academia";
import { fmt, MONTHS } from "@/lib/academia";
import { Categories, LineChart, Loading, MonthOptions, Motion, Panel, Select, Table, useData } from "./Shared";

export function Historical({ summary, pol, initialYear = 0 }: { summary: Summary; pol: Pollutant; initialYear?: number }) {
  const [year, setYear] = useState(initialYear), [mode, setMode] = useState("month"), [all, setAll] = useState(false);
  const result = useData<HistoricalData>(`/datos/sprint-3/historico/${pol.slug}.json`);
  const data = result.data;
  if (!data) return <Loading error={result.error} />;
  const periods = data.periods.filter(r => (year === 0 || r.year === year) && (mode === "year" ? r.month === 0 : r.month > 0));
  const profile = data.profiles.filter(r => r.year === year);
  const categoryYears = data.periods.filter(r => (year === 0 || r.year === year) && r.month === 0);
  return <>
    <Panel id="historico-evolucion" title={`Evolución de ${pol.label}`} question="¿Qué muestran las concentraciones observadas y qué cobertura las sustenta?">
      <div className="am-controls"><Select label="Año del histórico" value={year} change={v => setYear(+v)}><option value={0}>2015–2024</option>{summary.years.map(y => <option key={y}>{y}</option>)}</Select>
        <Select label="Agregación" value={mode} change={setMode}><option value="month">Mensual</option><option value="year">Anual</option></Select>
        <label className="am-check"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />Mostrar también medias con cobertura insuficiente</label></div>
      <LineChart labels={periods.map(r => mode === "year" ? String(r.year) : `${r.year}-${String(r.month).padStart(2, "0")}`)} unit={pol.unit} title={`Medias ${mode === "year" ? "anuales" : "mensuales"} de concentración horaria observada ${pol.label}`}
        series={[{ name: all ? "Todas las medias, incluidas las de cobertura insuficiente" : "Medias con cobertura suficiente", color: "var(--am-serie-b)", values: periods.map(r => all || r.sufficient ? r.mean : null), n: periods.map(r => r.n), dash: all }]} />
      <p className="am-note">Media de concentraciones horarias crudas. Mensual: ≥75 % de horas; anual: además ≥75 % en cada trimestre. Son criterios del proyecto. Un hueco en la línea indica un periodo sin cobertura suficiente; la tabla conserva todos los valores observados. No se ajusta una tendencia representativa de toda la década.</p>
      <details><summary>Ver medias y cobertura de cada periodo</summary><Table label="Concentraciones y cobertura"><thead><tr><th>Periodo</th><th>Media ({pol.unit})</th><th>n / esperado</th><th>Cobertura</th><th>Lectura</th></tr></thead><tbody>{periods.map(r => <tr key={`${r.year}-${r.month}`}><th>{r.year}{r.month > 0 && `-${String(r.month).padStart(2, "0")}`}</th><td>{fmt(r.mean, pol.unit === "ppm" ? 4 : 2)}</td><td>{r.n.toLocaleString("es-MX")} / {r.expected.toLocaleString("es-MX")}</td><td>{fmt(r.coverage, 1)} %</td><td>{r.exploratory ? "Exploratorio (procedencia sin acreditar)" : r.sufficient ? "Cobertura suficiente" : "Cobertura insuficiente"}</td></tr>)}</tbody></Table></details>
    </Panel>
    <div className="am-grid-2"><Panel id="historico-horas" title="El ritmo de las horas" question="¿Cómo varía la concentración observada dentro del día?">
      <LineChart title={`Perfil horario ${pol.label}`} unit={pol.unit} labels={profile.filter(r => r.kind === "hour").map(r => `${r.bin}:00`)} series={[{ name: `${year || "2015–2024"} · horas observadas`, color: "var(--am-serie-b)", values: profile.filter(r => r.kind === "hour").map(r => r.mean), n: profile.filter(r => r.kind === "hour").map(r => r.n) }]} />
      <p className="am-note">Perfil descriptivo. Las observaciones de cada hora pueden proceder de años y temporadas distintos; los n están en los puntos.</p>
    </Panel><Panel title="El ritmo de los meses" question="¿Qué patrón estacional describen las observaciones disponibles?">
      <LineChart title={`Perfil estacional ${pol.label}`} unit={pol.unit} labels={MONTHS.map(m => m.slice(0, 3))} series={[{ name: "Media horaria por mes calendario", color: "var(--am-serie-a)", values: profile.filter(r => r.kind === "season").map(r => r.mean), n: profile.filter(r => r.kind === "season").map(r => r.n) }]} />
      <p className="am-note">No es una comparación pareada. La cobertura desigual y la mezcla de años pueden cambiar el perfil observado.</p>
    </Panel></div>
    <Panel title={`Categorías diarias · ${year || "2015–2024"}`} question="¿Cómo se reparten las categorías y los días sin indicador en cada año?">
      {!pol.categoryApplicable ? <Categories counts={null} expected={0} categories={summary.categories} /> : <>
        <div className="am-category-years">{categoryYears.map(r => <div className="am-year-distribution" data-year={r.year} key={r.year}><h3>{r.year}</h3><div><Categories counts={r.counts} expected={r.days_expected} categories={summary.categories} legend={false} /><p className="am-note">{r.days_valid} / {r.days_expected} días con categoría, {r.days_missing} sin indicador</p></div></div>)}</div>
        <ul className="am-category-legend">{summary.categories.map(c => <li key={c.code}><i style={{background:c.color}} />{c.name}</li>)}<li><i className="am-missing" />Sin indicador</li></ul>
        <details><summary>Ver conteos por año y categoría</summary><Table label="Categorías por año"><thead><tr><th>Año</th>{summary.categories.map(c => <th key={c.code}>{c.name}</th>)}<th>Sin indicador</th><th>Días esperados</th></tr></thead><tbody>{categoryYears.map(r => <tr key={r.year}><th>{r.year}</th>{r.counts?.map((n,i)=><td key={i}>{n}</td>)}<td>{r.days_missing}</td><td>{r.days_expected}</td></tr>)}</tbody></Table></details>
      </>}
      <p className="am-note">{pol.statistic}. Bandas retrospectivas de 2024. Se cuentan todos los días de cada año, también los que no tienen dato. Las categorías no se promedian.</p>
    </Panel>
  </>;
}

export function CoverageView({ summary }: { summary: Summary }) {
  const coverage = useData<Coverage[]>("/datos/sprint-3/cobertura.json");
  return <>
    <Panel id="historico-cobertura" title="La disponibilidad forma parte del resultado" question="¿Dónde hay observaciones y dónde están las discontinuidades?">
      {!coverage.data ? <Loading error={coverage.error} /> : <Table label="Cobertura por año y variable"><thead><tr><th>Contaminante · % de horas utilizables</th>{summary.years.map(y => <th key={y}>{y}</th>)}</tr></thead><tbody>{summary.pollutants.map(p => p.key).map(v => <tr key={v}><th>{v}</th>{summary.years.map(y => { const r = coverage.data!.find(r => r.year === y && r.variable === v)!; return <td key={y} style={{ background: r.usable_basic_hours === 0 ? undefined : `color-mix(in srgb, var(--accent) ${Math.round(r.usable_basic_pct * .28)}%, var(--surface))` }} title={`${r.usable_basic_hours}/${r.expected_hours} horas; mayor hueco ${r.max_missing_or_excluded_hours} h${r.warning ? ` · ${r.warning}` : ""}`}>{fmt(r.usable_basic_pct, 1)}</td>; })}</tr>)}</tbody></Table>}
      <p className="am-note">0 % significa ninguna medición utilizable, no concentración cero. SO₂ 2023 se excluye por calibración; el original conserva sus valores. La disponibilidad básica no acredita validez instrumental.</p>
    </Panel>
  </>;
}

const SERIE_A = "var(--am-serie-a)", SERIE_B = "var(--am-serie-b)";

/** Valores diarios exactos (antes del redondeo) de las fechas mes/día comparadas. Sin interpolar: los días sin par quedan vacíos. */
function dailyPairs(row: Pair, pol: Pollutant, daysA: Day[], daysB: Day[]) {
  const value = (days: Day[]) => new Map(days.map(d => [d.date.slice(5), d.pollutants[pol.key]?.exact ?? null]));
  const va = value(daysA), vb = value(daysB), paired = new Set(row.dates);
  const length = Math.max(daysA.length, daysB.length);
  const keys = Array.from({ length }, (_, i) => `${String(row.month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`);
  return {
    labels: keys.map(k => String(+k.slice(3))),
    a: keys.map(k => paired.has(k) ? va.get(k) ?? null : null),
    b: keys.map(k => paired.has(k) ? vb.get(k) ?? null : null),
  };
}

/** Mancuernas: un renglón por mes con el promedio de cada año sobre las mismas fechas. Los meses con cobertura insuficiente se atenúan, no se ocultan. */
function PairedMonths({ rows, a, b, pol }: { rows: Pair[]; a: number; b: number; pol: Pollutant }) {
  const digits = pol.unit === "ppm" ? 3 : 1;
  const values = rows.flatMap(r => [r.a, r.b]).filter((v): v is number => v !== null);
  const max = Math.max(...values, pol.unit === "ppm" ? .001 : 1) * 1.08;
  const pct = (v: number) => `${(100 * v / max).toFixed(2)}%`;
  const ticks = [0, .25, .5, .75, 1].map(f => max / 1.08 * f);
  return <figure className="am-dumbbell" aria-label={`Promedio mensual de ${pol.label} en ${a} y ${b}, mismas fechas`}>
    <div className="am-dumbbell-axis" aria-hidden="true"><span />{<div>{ticks.map((t, i) => <span key={i} style={{ left: pct(t) }}>{fmt(t, pol.unit === "ppm" ? 3 : 0)}</span>)}</div>}<span>{pol.unit}</span></div>
    <ol>{rows.map(r => {
      const has = r.a !== null && r.b !== null, lo = has ? Math.min(r.a!, r.b!) : 0, hi = has ? Math.max(r.a!, r.b!) : 0;
      const label = `${MONTHS[r.month - 1]}: ${a} ${fmt(r.a, digits)}, ${b} ${fmt(r.b, digits)} ${pol.unit}; ${r.n} de ${r.expected} días con dato en ambos años${r.sufficient ? "" : ", cobertura insuficiente"}`;
      return <li key={r.month} className={r.sufficient ? undefined : "am-dumbbell-weak"} tabIndex={0} aria-label={label} title={label}>
        <b>{MONTHS[r.month - 1].slice(0, 3)}</b>
        <div className="am-dumbbell-track">{ticks.map((t, i) => <i key={i} className="am-dumbbell-grid" style={{ left: pct(t) }} />)}
          {has && <span className="am-dumbbell-bar" style={{ left: pct(lo), width: `calc(${pct(hi)} - ${pct(lo)})` }} />}
          {r.a !== null && <span className="am-dumbbell-dot" style={{ left: pct(r.a), ["--dot" as string]: SERIE_A }} />}
          {r.b !== null && <span className="am-dumbbell-dot" style={{ left: pct(r.b), ["--dot" as string]: SERIE_B }} />}
        </div>
        <span className="am-dumbbell-value">{has ? <>{fmt(r.a, digits)} → {fmt(r.b, digits)}</> : "Sin dato"}<small>{r.sufficient ? `${r.n}/${r.expected} días` : `Insuficiente · ${r.n}/${r.expected}`}</small></span>
      </li>;
    })}</ol>
    <figcaption className="s2-legend"><span><i style={{ background: SERIE_A }} />{a}</span><span><i style={{ background: SERIE_B }} />{b}</span><span>Renglones atenuados: menos del 75 % de los días con dato en ambos años.</span></figcaption>
  </figure>;
}

export function Comparison({ summary, pol }: { summary: Summary; pol: Pollutant }) {
  const [a, setA] = useState(2023), [b, setB] = useState(2024), [month, setMonth] = useState(12);
  const { data, error } = useData<Pair[]>(`/datos/sprint-3/comparaciones/${a}-${b}.json`);
  const mm = String(month).padStart(2, "0");
  const days = useData<Day[][]>(month ? [`/datos/sprint-3/calendario/${a}-${mm}.json`, `/datos/sprint-3/calendario/${b}-${mm}.json`] : null);
  const rows = data?.filter(r => r.pollutant === pol.key) ?? [];
  const row = rows.find(r => r.month === month);
  const digits = pol.unit === "ppm" ? 4 : 2;
  const daily = row && month && days.data ? dailyPairs(row, pol, days.data[0], days.data[1]) : null;
  return <Panel id="comparacion-periodos" title="Comparar las mismas fechas" question="¿Qué cambia al observar los mismos días en dos años y cuántos días permiten compararlos?">
    <div className="am-controls"><Select label="Año de referencia" value={a} change={v => { setA(+v); if (+v >= b) setB(+v + 1); }}>{summary.years.filter(y => y < 2024).map(y => <option key={y}>{y}</option>)}</Select><Select label="Año de comparación" value={b} change={v => setB(+v)}>{summary.years.filter(y => y > a).map(y => <option key={y}>{y}</option>)}</Select><Select label="Periodo comparado" value={month} change={v => setMonth(+v)}><MonthOptions all /></Select></div>
    {!row ? <Loading error={error} /> : <>
      <Motion signal={`${a}|${b}|${month}|${pol.key}`} preset="detail" className="am-kpis"><div className="am-kpi"><span>{a} · promedio de los valores diarios</span><b>{fmt(row.a, digits)}</b><small>{pol.unit}</small></div><div className="am-kpi"><span>{b} · promedio de los valores diarios</span><b>{fmt(row.b, digits)}</b><small>{pol.unit}</small></div><div className="am-kpi"><span>Días con dato en ambos años</span><b>{row.n} / {row.expected}</b><small>{row.sufficient ? "Cobertura suficiente según el proyecto" : "Cobertura insuficiente: solo como referencia"}</small></div></Motion>
      <p className="am-callout">{row.sufficient ? `Cambio en las mismas fechas: ${fmt(row.change_pct, 1)} %; diferencia de ${fmt(row.delta, digits)} ${pol.unit}. Comparar las mismas fechas no descarta diferencias de clima o de actividades entre ambos años.` : "Con tan pocos días en común no se puede afirmar una mejora ni un empeoramiento. Los valores se muestran solo como referencia."}</p>
      {month ? (!daily ? <Loading error={days.error} /> : <>
        <LineChart labels={daily.labels} unit={pol.unit} title={`Valores diarios de ${pol.label} en ${MONTHS[month - 1].toLowerCase()} de ${a} y ${b}, mismas fechas`} series={[{ name: String(a), color: SERIE_A, values: daily.a }, { name: String(b), color: SERIE_B, values: daily.b }]} />
        <p className="am-note">Eje horizontal: día de {MONTHS[month - 1].toLowerCase()}. Se grafican solo los {row.n} días con dato en ambos años; los demás quedan en blanco. El promedio de estos puntos es el valor de las tarjetas.</p>
      </>) : <PairedMonths rows={rows.filter(r => r.month > 0)} a={a} b={b} pol={pol} />}
      <p className="am-note">{pol.statistic}. Se comparan las mismas fechas (mes y día) de ambos años con los valores diarios antes del redondeo final. El proyecto pide dato en al menos el 75 % de los días; para el año completo, además en cada trimestre. El 29 de febrero solo cuenta si existe en ambos años.{pol.key.startsWith("PM") ? "" : " En los gases, el valor diario es un máximo: su promedio no equivale a la concentración media por hora."}</p>
      <details><summary>Ver las fechas comparadas y la cobertura por trimestre</summary><p className="am-note">Fechas comparadas: {row.dates.join(", ") || "Ninguna"}.</p>{row.month === 0 && <p className="am-note">{row.quarterly.map(q => `T${q.quarter}: ${q.n}/${q.expected}`).join(" · ")}</p>}</details>
    </>}
  </Panel>;
}
