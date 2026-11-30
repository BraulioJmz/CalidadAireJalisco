"use client";
import type { Historical as History, Pair, Summary } from "@/lib/academia";
import { fmt, MONTHS } from "@/lib/academia";
import { useEntrance } from "@/components/sprint2/Motion";
import { Loading, useData } from "./Shared";
import { EntregasTimeline } from "@/components/Entregas";

export function Panorama({ data, go }: { data: Summary; go: (key: string, pol?: string, year?: number) => void }) {
  const history = useData<History>("/datos/sprint-3/historico/PM10.json");
  const pairs = useData<Pair[]>("/datos/sprint-3/comparaciones/2023-2024.json");
  const december = pairs.data?.find(r => r.pollutant === "PM10" && r.month === 12);
  const periods = [2023, 2024].map(year => history.data?.periods.find(r => r.year === year && r.month === 12));
  const season = history.data?.profiles.filter(r => r.year === 0 && r.kind === "season" && r.mean !== null).sort((a, b) => a.bin - b.bin) ?? [];
  const ranked = [...season].sort((a, b) => b.mean! - a.mean!), high = ranked[0], low = ranked.at(-1);
  const ratio = high && low ? high.mean! / low.mean! : null;
  const months = (rows: typeof season) => rows.map(r => MONTHS[r.bin - 1].toLowerCase()).join(", ").replace(/, ([^,]*)$/, " y $1");
  const ref = useEntrance<HTMLDivElement>(JSON.stringify([season.length, periods]), "reveal");
  const finding = (id: string) => data.findings.find(f => f.id === id)!;
  const secondary = [
    { id: "H01", title: "En 2016 solo se observó el 23.9 % de las horas de PM₁₀", key: "historico/cobertura", year: 2016 },
    { id: "H03", title: "El perfil observado de PM₁₀ alcanza su máximo a las 08:00", key: "historico", year: 0 },
    { id: "H06", title: "Una secuencia de 52 días desfavorables cruzó de 2021 a 2022", key: "episodios", year: 2021 },
  ];
  return <>
    <div className="am-front-masthead"><p className="eyebrow">Estación Miravalle · MIR · SEMADET Jalisco</p><h1 className="display">Diez años de aire<br /><em>en Miravalle.</em></h1><p>Histórico 2015–2024. Concentraciones, cobertura y episodios de una misma estación de monitoreo.</p></div>
    <article className="am-lead" data-finding-id="estacionalidad">
      <div className="am-lead-story"><p className="eyebrow">El patrón de la década · 2015–2024</p>
        {!high || !low || ratio === null ? <Loading error={history.error} /> : <>
          <h2 className="display">En {MONTHS[high.bin - 1].toLowerCase()}, el PM₁₀ promedia {fmt(ratio, 1)} veces el de {MONTHS[low.bin - 1].toLowerCase()}.</h2>
          <p>Al promediar todas las horas observadas de cada mes entre 2015 y 2024, {months(ranked.slice(0, 3))} reúnen las concentraciones más altas ({fmt(high.mean, 1)} µg/m³ en {MONTHS[high.bin - 1].toLowerCase()}) y {months(ranked.slice(-3).reverse())}, las más bajas ({fmt(low.mean, 1)} µg/m³ en {MONTHS[low.bin - 1].toLowerCase()}). Es el patrón promedio de la década: le da a la academia una referencia para planear por temporada sus actividades al aire libre.</p>
          <p className="am-note">Promedio descriptivo de horas crudas. Mezcla años con cobertura desigual (en 2016 solo hay 23.9 % de las horas) y no identifica las causas del aumento.</p>
          <button type="button" className="am-text-link" onClick={() => go("historico", "PM10", 0)}>Ver el perfil por mes y por hora <span aria-hidden="true">↗</span></button>
        </>}
      </div>
      <figure className="am-lead-figure"><figcaption>PM₁₀ promedio por mes del año, 2015–2024</figcaption>
        {!season.length ? <Loading error={history.error} /> : <div ref={ref} className="am-season" role="img" aria-label={`PM₁₀ promedio por mes: ${season.map(r => `${MONTHS[r.bin - 1]} ${fmt(r.mean, 1)}`).join("; ")} µg/m³`}>
          {season.map(r => { const mark = r.bin === high!.bin || r.bin === low!.bin;
            return <div key={r.bin} className={mark ? "am-season-col am-season-mark" : "am-season-col"} title={`${MONTHS[r.bin - 1]}: ${fmt(r.mean, 1)} µg/m³ · ${r.n.toLocaleString("es-MX")} horas observadas`}>
              <span className="am-season-bar" style={{ height: `${100 * r.mean! / high!.mean!}%` }}>{mark && <span className="am-season-value">{fmt(r.mean, 0)}</span>}</span>
              <b>{MONTHS[r.bin - 1].slice(0, 1)}<span>{MONTHS[r.bin - 1].slice(1, 3)}</span></b>
            </div>; })}
        </div>}
        <p className="am-note">µg/m³. Media de las horas observadas de cada mes calendario en los diez años; el número de horas de cada mes aparece al pasar el cursor. Es una concentración, no una categoría del índice.</p>
      </figure>
    </article>
    <div className="am-secondary am-secondary-4">
      <article data-finding-id="H04"><p className="eyebrow">El contraste más reciente · diciembre</p>
        <h2 className="display">{periods[0] && periods[1] ? `De ${periods[0].bad} a ${periods[1].bad} días con PM₁₀ Mala o peor entre diciembre de 2023 y de 2024` : "Diciembre 2023 frente a 2024"}</h2>
        <p>{december?.change_pct != null ? `En las mismas ${december.n} fechas de ambos diciembres, el promedio diario de PM₁₀ ${december.change_pct >= 0 ? "subió" : "bajó"} ${fmt(Math.abs(december.change_pct), 1)} %.` : finding("H04").detail}</p>
        {history.data && <div className="am-lead-bars">{periods.map(r => r && <div className="am-lead-row" key={r.year}><div><b>{r.year}</b><span>{r.bad} / {r.days_expected} días Mala o peor</span></div><div className="am-category-bar" role="img" aria-label={`Diciembre ${r.year}: ${r.bad} de ${r.days_expected} días Mala o peor`}>{r.counts?.map((n, c) => n > 0 && <span key={c} style={{ width: `${100 * n / r.days_expected}%`, background: data.categories[c].color }} title={`${data.categories[c].name}: ${n}/${r.days_expected}`} />)}</div></div>)}
          <ul className="am-category-legend">{data.categories.map(c => <li key={c.code}><i style={{ background: c.color }} />{c.name}</li>)}</ul></div>}
        <details><summary>Alcance de esta lectura</summary><p>{finding("H04").limitation} Promedio diario de partículas con las bandas de 2024; no reconstruye los avisos oficiales de cada año.</p></details>
        <button type="button" className="am-text-link" onClick={() => go("historico/comparar", "PM10")}>Comparar los dos periodos ↗</button>
      </article>
      {secondary.map(item => <article key={item.id} data-finding-id={item.id}><p className="eyebrow">{finding(item.id).period}</p><h2 className="display">{item.title}</h2><p>{finding(item.id).detail}</p><details><summary>Alcance de esta lectura</summary><p>{finding(item.id).limitation}</p></details><button type="button" className="am-text-link" onClick={() => go(item.key, "PM10", item.year)}>Explorar la evidencia ↗</button></article>)}
    </div>
    <aside className="am-prediction-entry"><div><p className="eyebrow">PM₁₀ · evaluación retrospectiva de 2024</p><h2 className="display">Una hora de origen.<br />Tres horizontes para contrastar.</h2><p>Explora lo que se predijo a +1, +2 y +3 horas y compáralo con las concentraciones observadas.</p><button type="button" onClick={() => go("prediccion")}>Explorar predicciones ↗</button><button type="button" onClick={() => go("prediccion/evaluacion")}>Revisar métricas y errores →</button></div><div className="am-entry-number"><b>{fmt(data.model.metrics.find(r => r.model === "HGB" && r.horizon === 1)?.mae)}</b><span>µg/m³ · MAE a +1 h</span><p>{data.model.n.toLocaleString("es-MX")} orígenes evaluados · {fmt(data.model.coverage, 1)} % de las horas del año. El modelo subestima concentraciones altas.</p></div></aside>
    <EntregasTimeline actual={3} />
  </>;
}
