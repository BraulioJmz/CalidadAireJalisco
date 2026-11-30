"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ENTREGAS } from "@/lib/site";

/** Línea de tiempo del proyecto: las tres entregas como un solo recorrido. `actual` es el número de la entrega que se está viendo. */
export function EntregasTimeline({ actual }: { actual: number }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash !== "#proyecto") return;
    // Las gráficas de arriba cargan después y desplazan la sección: se reacomoda mientras la página se estabiliza, salvo que el usuario ya haya movido la página.
    let moved = false; const stop = () => { moved = true; };
    window.addEventListener("wheel", stop, { once: true }); window.addEventListener("touchmove", stop, { once: true }); window.addEventListener("keydown", stop, { once: true });
    const go = () => { if (!moved) ref.current?.scrollIntoView({ block: "start" }); };
    go(); const timers = [300, 900, 1800].map(t => window.setTimeout(go, t));
    return () => { timers.forEach(clearTimeout); window.removeEventListener("wheel", stop); window.removeEventListener("touchmove", stop); window.removeEventListener("keydown", stop); };
  }, []);
  return <section ref={ref} id="proyecto" className="am-project" aria-labelledby="proyecto-titulo">
    <header><p className="eyebrow">El proyecto · tres entregas</p><h2 id="proyecto-titulo" className="display">Cómo llegamos aquí</h2>
      <p>Cada entrega amplió el periodo y la pregunta. Las dos primeras se conservan con sus datos y textos tal como se entregaron.</p></header>
    <ol>{ENTREGAS.map(s => { const here = s.numero === actual;
      return <li key={s.slug} aria-current={here ? "step" : undefined}>
        <span className="am-project-step" aria-hidden="true">{s.numero}</span>
        <p className="am-project-scope">Entrega {s.numero} · {s.alcance}</p>
        <h3 className="display">{s.titulo}</h3>
        <p>{s.pregunta}</p>
        {here ? <span className="am-project-here">Estás aquí</span> : <Link className="am-text-link" href={s.ruta ?? `/${s.slug}`} prefetch={false}>{s.numero === 1 ? "Leer el reporte técnico" : "Abrir el análisis"} <span aria-hidden="true">→</span></Link>}
      </li>; })}</ol>
  </section>;
}

/** Franja de contexto en las entregas archivadas: dónde estás y cómo moverte entre entregas. */
export function EntregaBar({ path }: { path: string }) {
  const index = ENTREGAS.findIndex(s => s.ruta === path), s = ENTREGAS[index];
  if (!s) return null;
  const prev = ENTREGAS[index - 1], next = ENTREGAS[index + 1];
  return <nav className="am-delivery-bar" aria-label="Entregas del proyecto">
    <div>
      <p><span className="am-project-step" aria-hidden="true">{s.numero}</span><span>Entrega {s.numero} de {ENTREGAS.length}<b>{s.titulo}</b></span></p>
      <ul>
        {prev && <li><Link href={prev.ruta!} prefetch={false}>← Entrega {prev.numero}</Link></li>}
        {next && <li><Link href={next.ruta!} prefetch={false}>{next.ruta === "/" ? "Entrega 3: tablero actual" : `Entrega ${next.numero}`} →</Link></li>}
        <li><Link href="/#proyecto">Ver las tres entregas</Link></li>
      </ul>
    </div>
  </nav>;
}
