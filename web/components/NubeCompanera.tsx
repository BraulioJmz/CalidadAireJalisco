"use client";
import { useEffect, useRef, useState } from "react";
import "./nube.css";

/** Ancho máximo del contenido del sitio (max-w-7xl) y margen libre mínimo para que la nube flote sin tapar nada. */
const CONTENIDO = 1280;
const NUBE = 64;
const MARGEN_MINIMO = NUBE + 24;

type Modo = "flota" | "encabezado";

/**
 * Nube decorativa del sitio (antes solo en la Entrega 2). Llueve mientras se hace scroll.
 * - Flota en el margen derecho solo cuando ese margen deja espacio libre junto al contenido.
 * - En pantallas más angostas se acomoda, más pequeña, en el encabezado junto al botón de tema.
 * - Es decorativa: aria-hidden, sin foco y sin eventos de puntero. Con movimiento reducido queda estática.
 */
export function NubeCompanera() {
  const [modo, setModo] = useState<Modo | null>(null);
  const [lluvia, setLluvia] = useState(false);
  const [rebote, setRebote] = useState(false);
  const [top, setTop] = useState(0);
  const [derecha, setDerecha] = useState(0);
  const topRef = useRef(0);
  const sentidoRef = useRef(1);

  // Modo según el margen libre a la derecha del contenido.
  useEffect(() => {
    const medir = () => {
      const ancho = document.documentElement.clientWidth;
      const margen = (ancho - Math.min(ancho, CONTENIDO)) / 2;
      setModo(margen >= MARGEN_MINIMO ? "flota" : "encabezado");
      setDerecha(Math.max(8, (margen - NUBE) / 2));
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, []);

  // Lluvia al hacer scroll y, si flota, desplazamiento vertical entre el encabezado y el borde inferior.
  useEffect(() => {
    if (!modo) return;
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)");
    const limites = () => ({ min: Math.max(window.innerHeight * 0.18, 140), max: window.innerHeight - 96 });
    if (modo === "flota") {
      const { min, max } = limites();
      topRef.current = Math.max(min, Math.min(max, topRef.current || min));
      setTop(topRef.current);
    }
    let frame: number | undefined, espera: number | undefined, ultimo = performance.now();
    const mover = (t: number) => {
      const paso = Math.min(t - ultimo, 50); ultimo = t;
      const { min, max } = limites();
      const siguiente = topRef.current + sentidoRef.current * paso * 0.11;
      if (siguiente >= max || siguiente <= min) {
        topRef.current = Math.max(min, Math.min(max, siguiente));
        sentidoRef.current *= -1;
        setRebote(true); window.setTimeout(() => setRebote(false), 360);
      } else topRef.current = siguiente;
      setTop(topRef.current);
      frame = window.requestAnimationFrame(mover);
    };
    const detener = () => { if (frame !== undefined) window.cancelAnimationFrame(frame); frame = undefined; };
    const alDesplazar = () => {
      if (reducido.matches) return;
      setLluvia(true);
      if (modo === "flota" && frame === undefined) { ultimo = performance.now(); frame = window.requestAnimationFrame(mover); }
      if (espera !== undefined) window.clearTimeout(espera);
      espera = window.setTimeout(() => { setLluvia(false); detener(); }, 1100);
    };
    window.addEventListener("scroll", alDesplazar, { passive: true });
    return () => { window.removeEventListener("scroll", alDesplazar); detener(); if (espera !== undefined) window.clearTimeout(espera); };
  }, [modo]);

  const clases = ["nube", modo ? `nube-${modo}` : "nube-pendiente", lluvia && "is-raining", rebote && "is-bouncing"].filter(Boolean).join(" ");
  return <span className={clases} style={modo === "flota" ? { top, right: derecha } : undefined} aria-hidden="true">
    <span className="nube-dibujo">
      <span className="nube-cuerpo"><i /><b /><em /><span className="nube-cara"><i /><i /></span></span>
      <span className="nube-lluvia"><i /><i /><i /></span>
    </span>
  </span>;
}
