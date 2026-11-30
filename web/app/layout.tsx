import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { ApplicationShell } from "@/components/ApplicationShell";
import { THEME_SCRIPT } from "@/components/ThemeToggle";
import { ACADEMIA } from "@/lib/site";
import { getCapitulos } from "@/lib/capitulos";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: `${ACADEMIA.nombre} · ${ACADEMIA.unidad}`, template: `%s · ${ACADEMIA.nombre}` },
  description: "Calidad del aire en la estación Miravalle interpretada con el Índice AIRE Y SALUD (NOM-172-SEMARNAT-2023).",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6f9" },
    { media: "(prefers-color-scheme: dark)", color: "#070c15" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <ApplicationShell capitulos={getCapitulos()}>{children}</ApplicationShell>
      </body>
    </html>
  );
}
