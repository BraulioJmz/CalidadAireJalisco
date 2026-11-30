"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";
import { Seal } from "./Seal";
import { ThemeToggle } from "./ThemeToggle";
import { NavLinks } from "./NavLinks";
import { ENTREGAS, REPOSITORIO } from "@/lib/site";
import { EntregaBar } from "./Entregas";
import { NubeCompanera } from "./NubeCompanera";
import "@/components/academia/academia.css";
import "@/components/academia/archivo.css";

export function ApplicationShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  // /observatorio-mensual conserva su encabezado anterior (lo protege verificar_integracion_sprint3).
  if (path === "/observatorio-mensual") return <><SiteHeader /><main>{children}</main><SiteFooter /></>;
  // Las entregas 1 y 2 usan la marca del tablero, sin la fila de pestañas para no tapar sus anclas.
  const delivery = ["/sprint-1", "/sprint-2"].includes(path);
  return <>
    <header className="am-edition-header">
      <div className="am-edition-brand">
        <Link href="/" aria-label="Academia Miravalle · Panorama"><Seal size={32} /><span className="display">Academia Miravalle<small>Observatorio de calidad del aire</small></span></Link>
        <div className="am-edition-tools"><Link href="/#proyecto">Entregas</Link><Link href="/metodologia">Metodología y fuentes</Link><NubeCompanera /><ThemeToggle /></div>
      </div>
      {!delivery && <NavLinks />}
    </header>
    <main>{delivery ? <><EntregaBar path={path} /><div className="am-archivo">{children}</div></> : children}</main>
    <footer className="am-edition-footer">
      <div><p className="display">Academia Miravalle</p><p>Estación Miravalle (MIR) · SEMADET Jalisco.</p><p>Proyecto académico · Universidad de Guadalajara · Equipo 3.</p></div>
      <nav aria-label="Recursos"><Link href="/metodologia">Metodología y fuentes</Link><Link href="/#fuentes">Datos y descargas</Link><a href={REPOSITORIO}>Repositorio ↗</a></nav>
      <nav aria-label="Entregas"><span>Entregas</span>{ENTREGAS.map(s => <Link key={s.slug} href={s.ruta ?? `/${s.slug}`} prefetch={false}>Entrega {s.numero} · {s.alcance}</Link>)}</nav>
    </footer>
  </>;
}
