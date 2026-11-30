"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";
import { Seal } from "./Seal";
import { ThemeToggle } from "./ThemeToggle";
import { NavLinks } from "./NavLinks";
import { REPOSITORIO } from "@/lib/site";
import type { Capitulo } from "@/lib/capitulos-tipos";
import { CapituloCierre, CapituloEncabezado, CapitulosProvider, EnlaceCapitulo, EnlaceProyecto } from "./Capitulos";
import { NubeCompanera } from "./NubeCompanera";
import "@/components/academia/academia.css";
import "@/components/academia/archivo.css";

export function ApplicationShell({ children, capitulos }: { children: React.ReactNode; capitulos: Capitulo[] }) {
  const path = usePathname();
  const header = useRef<HTMLElement>(null);
  // Altura real del encabezado fijo: las anclas y el índice del reporte se colocan debajo de él.
  useEffect(() => {
    const el = header.current; if (!el) return;
    const medir = () => document.documentElement.style.setProperty("--alto-encabezado", `${Math.round(el.getBoundingClientRect().height)}px`);
    medir(); const observador = new ResizeObserver(medir); observador.observe(el);
    return () => observador.disconnect();
  }, [path]);
  // /observatorio-mensual conserva su encabezado anterior (lo protege verificar_integracion_sprint3).
  if (path === "/observatorio-mensual") return <><SiteHeader /><main>{children}</main><SiteFooter /></>;
  // Las entregas 1 y 2 son los capítulos 1 y 2: comparten encabezado y navegación; su cuerpo no cambia.
  const delivery = ["/sprint-1", "/sprint-2"].includes(path);
  return <CapitulosProvider capitulos={capitulos}>
    <header ref={header} className="am-edition-header">
      <div className="am-edition-brand">
        <Link href="/" aria-label="Academia Miravalle · Panorama"><Seal size={32} /><span className="display">Academia Miravalle<small>Observatorio de calidad del aire</small></span></Link>
        <div className="am-edition-tools"><EnlaceProyecto /><Link href="/metodologia">Metodología y fuentes</Link><NubeCompanera /><ThemeToggle /></div>
      </div>
      <NavLinks />
    </header>
    <main>{delivery ? <><CapituloEncabezado path={path} /><div className="am-archivo">{children}</div><CapituloCierre path={path} /></> : children}</main>
    <footer className="am-edition-footer">
      <div><p className="display">Academia Miravalle</p><p>Estación Miravalle (MIR) · SEMADET Jalisco.</p><p>Proyecto académico · Universidad de Guadalajara · Equipo 3.</p></div>
      <nav aria-label="Recursos"><Link href="/metodologia">Metodología y fuentes</Link><Link href="/#fuentes">Datos y descargas</Link><a href={REPOSITORIO}>Repositorio ↗</a></nav>
      <nav aria-label="Capítulos"><span>El proyecto</span>{capitulos.map(c => <EnlaceCapitulo key={c.numero} capitulo={c}>Capítulo {c.numero} · {c.nombre}{c.entrega < 3 ? ` (entrega ${c.entrega})` : ""}</EnlaceCapitulo>)}</nav>
    </footer>
  </CapitulosProvider>;
}
