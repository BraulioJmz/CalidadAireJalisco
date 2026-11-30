"use client";
import Link from "next/link";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import type { Capitulo } from "@/lib/capitulos-tipos";
import { useAcademiaNavigation } from "./academia/Navigation";
import "./capitulos.css";

/** Recorrido del proyecto en cuatro capítulos. Las cifras llegan calculadas desde el servidor (lib/capitulos.ts). */
const Contexto = createContext<Capitulo[]>([]);
export const CapitulosProvider = ({ capitulos, children }: { capitulos: Capitulo[]; children: ReactNode }) => <Contexto.Provider value={capitulos}>{children}</Contexto.Provider>;
export const useCapitulos = () => useContext(Contexto);

/** Enlace a un capítulo: dentro del tablero cambia de vista sin recargar; fuera, navega. */
export function EnlaceCapitulo({ capitulo, className, children }: { capitulo: Capitulo; className?: string; children: ReactNode }) {
  const { navigate, isApplication } = useAcademiaNavigation();
  const clave = capitulo.ruta.startsWith("/#") ? capitulo.ruta.slice(2) : null;
  return <Link className={className} href={capitulo.ruta} prefetch={false} onClick={e => {
    if (clave && isApplication && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); navigate(clave); }
  }}>{children}</Link>;
}

/** Enlace "El proyecto" del encabezado: dentro del tablero va a la franja sin recargar. */
export function EnlaceProyecto() {
  const { navigate, isApplication } = useAcademiaNavigation();
  return <Link href="/#proyecto" prefetch={false} onClick={e => {
    if (isApplication && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); navigate("proyecto"); }
  }}>El proyecto</Link>;
}

/** Franja de Panorama: los cuatro capítulos con su pregunta y una cifra clave. */
export function FranjaCapitulos() {
  const capitulos = useCapitulos();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    // Las gráficas de arriba cargan después y desplazan la sección: se reacomoda mientras la página se estabiliza, salvo que el usuario ya se haya movido.
    let tiempos: number[] = [], movio = false;
    const parar = () => { movio = true; };
    const eventos = ["wheel", "touchmove", "keydown"] as const;
    const ir = () => { if (!movio) ref.current?.scrollIntoView({ block: "start" }); };
    const revisar = () => {
      if (window.location.hash !== "#proyecto") return;
      tiempos.forEach(clearTimeout); movio = false;
      eventos.forEach(e => window.addEventListener(e, parar, { once: true }));
      ir(); tiempos = [120, 300, 700, 1200, 2000, 3000].map(t => window.setTimeout(ir, t));
    };
    revisar(); window.addEventListener("academia:navigate", revisar);
    return () => { tiempos.forEach(clearTimeout); window.removeEventListener("academia:navigate", revisar); eventos.forEach(e => window.removeEventListener(e, parar)); };
  }, []);
  if (!capitulos.length) return null;
  return <section ref={ref} id="proyecto" className="am-capitulos" aria-labelledby="capitulos-titulo">
    <header>
      <h2 id="capitulos-titulo" className="display">El proyecto en cuatro preguntas</h2>
      <p>Cada capítulo amplió el periodo y abrió la pregunta siguiente: de una hora de marzo de 2024 a una década y a la predicción. Los capítulos 1 y 2 conservan sus datos y textos tal como se entregaron.</p>
    </header>
    <ol>{capitulos.map(c => <li key={c.numero}>
      <p className="am-capitulo-etiqueta"><span className="am-capitulo-numero" aria-hidden="true">{c.numero}</span><span>Capítulo {c.numero} · {c.nombre}</span></p>
      <h3 className="display">{c.pregunta}</h3>
      <p className="am-capitulo-cifra"><b>{c.cifra.valor}</b><span>{c.cifra.texto}</span></p>
      <EnlaceCapitulo capitulo={c} className="am-text-link">{c.entrega < 3 ? `Leer la entrega ${c.entrega}` : `Explorar ${c.numero === 3 ? "la década" : "la predicción"}`} <span aria-hidden="true">→</span></EnlaceCapitulo>
    </li>)}</ol>
  </section>;
}

/** Encabezado de capítulo en las entregas 1 y 2: dónde estás, de dónde vienes y cómo moverte. */
export function CapituloEncabezado({ path }: { path: string }) {
  const capitulos = useCapitulos(), i = capitulos.findIndex(c => c.ruta === path), c = capitulos[i];
  if (!c) return null;
  const antes = capitulos[i - 1], despues = capitulos[i + 1];
  return <nav className="am-capitulo-encabezado" aria-label="Recorrido del proyecto">
    <div>
      <p className="am-capitulo-etiqueta"><span className="am-capitulo-numero" aria-hidden="true">{c.numero}</span><span>Capítulo {c.numero} de {capitulos.length} · {c.nombre}<small>Entrega {c.entrega}, conservada tal como se entregó</small></span></p>
      {c.venias && <p className="am-capitulo-venias"><span>Venías de:</span> {c.venias}</p>}
      <ul>
        {antes && <li><EnlaceCapitulo capitulo={antes}>← Capítulo {antes.numero} · {antes.nombre}</EnlaceCapitulo></li>}
        {despues && <li><EnlaceCapitulo capitulo={despues}>Capítulo {despues.numero} · {despues.nombre} →</EnlaceCapitulo></li>}
        <li><Link href="/#proyecto" prefetch={false}>Ver el recorrido completo</Link></li>
      </ul>
    </div>
  </nav>;
}

/** Cierre de capítulo: lo que dejó establecido y la pregunta que abre el siguiente. */
export function CapituloCierre({ path }: { path: string }) {
  const capitulos = useCapitulos(), i = capitulos.findIndex(c => c.ruta === path), c = capitulos[i], despues = capitulos[i + 1];
  if (!c || !despues) return null;
  return <aside className="am-capitulo-cierre" aria-label={`Cierre del capítulo ${c.numero}`}>
    <div>
      <section><h2 className="display">Lo que aprendimos</h2><p>{c.aprendimos}</p></section>
      <section><h2 className="display">La pregunta siguiente</h2><p>{c.siguiente}</p>
        <EnlaceCapitulo capitulo={despues} className="am-capitulo-siguiente">Capítulo {despues.numero} · {despues.nombre}<span>{despues.titulo} →</span></EnlaceCapitulo></section>
    </div>
  </aside>;
}

/** Línea de capítulo dentro del tablero (capítulos 3 y 4). */
export function CapituloLinea({ numero }: { numero: number }) {
  const capitulos = useCapitulos(), c = capitulos.find(x => x.numero === numero), antes = capitulos.find(x => x.numero === numero - 1);
  if (!c) return null;
  return <p className="am-capitulo-linea"><span className="am-capitulo-numero" aria-hidden="true">{c.numero}</span><span><b>Capítulo {c.numero} de {capitulos.length} · {c.nombre}.</b> {c.venias && <>Venías de: {c.venias} </>}{antes && <EnlaceCapitulo capitulo={antes} className="am-text-link">Volver al capítulo {antes.numero}</EnlaceCapitulo>}</span></p>;
}
