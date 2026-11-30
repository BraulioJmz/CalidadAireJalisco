"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { useAcademiaNavigation } from "./academia/Navigation";
import { useCapitulos } from "./Capitulos";

/**
 * Navegación principal en el orden del recorrido: Panorama y los cuatro capítulos.
 * Las vistas del tablero cambian sin recargar; las entregas 1 y 2 son páginas propias.
 */
export function NavLinks() {
  const { active, navigate, isApplication } = useAcademiaNavigation();
  const path = usePathname(), capitulos = useCapitulos();
  const nav = useRef<HTMLElement>(null), marker = useRef<HTMLSpanElement>(null), ready = useRef(false);
  const corto = (numero: number) => capitulos.find(c => c.numero === numero)?.corto;
  const nombre = (numero: number) => capitulos.find(c => c.numero === numero)?.nombre;
  const tabs = [
    { label: "Panorama", short: "Panorama", href: "/#panorama", key: "panorama", current: isApplication && active === 0 },
    { label: nombre(1) ?? "Marzo 2024", short: corto(1) ?? "Marzo 24", href: "/sprint-1", key: null, current: path === "/sprint-1" },
    { label: nombre(2) ?? "2023 frente a 2024", short: corto(2) ?? "2023–24", href: "/sprint-2", key: null, current: path === "/sprint-2" },
    { label: nombre(3) ?? "Década", short: corto(3) ?? "Década", href: "/#historico", key: "historico", current: isApplication && (active === 1 || active === 2) },
    { label: nombre(4) ?? "Predicción", short: corto(4) ?? "Predicción", href: "/#prediccion", key: "prediccion", current: isApplication && active === 3 },
  ];
  const signature = tabs.map(t => t.current ? 1 : 0).join("");
  useLayoutEffect(() => {
    const update = () => {
      const selected = nav.current?.querySelector<HTMLElement>('[aria-current="page"]'), m = marker.current;
      if (!m) return;
      m.style.opacity = selected ? "1" : "0";
      if (!selected) return;
      if (!ready.current) m.style.transition = "none";
      m.style.width = `${selected.offsetWidth}px`; m.style.transform = `translateX(${selected.offsetLeft}px)`;
      if (!ready.current) { m.getBoundingClientRect(); m.style.transition = ""; ready.current = true; }
    };
    update(); const observer = new ResizeObserver(update); if (nav.current) observer.observe(nav.current);
    return () => observer.disconnect();
  }, [signature]);
  return <nav ref={nav} className="am-primary" aria-label="Principal"><span ref={marker} className="am-tab-marker" aria-hidden="true" />{tabs.map((tab, i) => <Link key={tab.href} id={`am-nav-${i}`} href={tab.href} prefetch={false} aria-current={tab.current ? "page" : undefined} aria-label={tab.label} onClick={e => {
    if (tab.key && isApplication && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); navigate(tab.key); }
  }} onKeyDown={e => {
    // Las flechas solo mueven el foco; Intro abre la pestaña (algunas llevan a otra página).
    const n = tabs.length, index = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i + n - 1) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (index === null) return; e.preventDefault(); nav.current?.querySelectorAll<HTMLAnchorElement>("a")[index]?.focus({ preventScroll: true });
  }}><span className="am-tab-largo" aria-hidden="true">{tab.label}</span><span className="am-tab-corto" aria-hidden="true">{tab.short}</span></Link>)}</nav>;
}
