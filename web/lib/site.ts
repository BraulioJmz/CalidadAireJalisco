/**
 * Identidad de la "agencia" del equipo: una institución académica ficticia cercana a la estación.
 * Cambien aquí el nombre y los textos; el resto del sitio los toma de este archivo.
 */
export const ACADEMIA = {
  nombre: "Academia Miravalle",
  siglas: "AM",
  unidad: "Observatorio de Calidad del Aire",
  descripcion:
    "Institución académica cercana a la estación Miravalle. Exploramos concentraciones, cobertura, categorías retrospectivas y evaluación predictiva con los datos de SEMADET, haciendo visibles sus límites.",
  comunidad: "estudiantes, docentes y personal",
  equipo: "Equipo 3",
  materia: "Análisis y Visualización de la Información",
  universidad: "Universidad de Guadalajara",
};

export type Sprint = {
  slug: string;
  numero: number;
  titulo: string;
  periodo: string | null; // AAAA-MM procesado por el pipeline
  resumen: string;
  estado: "entregado" | "en curso" | "próximo";
  etiquetaPublica?: string;
  /** Ruta pública de la entrega y textos para la línea de tiempo del proyecto. */
  ruta?: string;
  alcance?: string;
  pregunta?: string;
};

/** Registro de entregas. Cada sprint nuevo agrega su fila y su ruta app/sprint-N. */
export const SPRINTS: Sprint[] = [
  {
    slug: "sprint-3", numero: 3, titulo: "Histórico y evaluación de PM10", periodo: null,
    resumen: "Miravalle 2015–2024: cobertura, patrones y evaluación retrospectiva del experimento PM10 C05 congelado.",
    estado: "en curso", etiquetaPublica: "Histórico y evaluación retrospectiva",
    ruta: "/", alcance: "2015–2024 y predicción de PM₁₀",
    pregunta: "¿Qué patrones deja una década de mediciones y qué tan bien se anticipa el PM₁₀ a pocas horas?",
  },
  {
    slug: "sprint-1",
    numero: 1,
    titulo: "Del dato horario a la información",
    periodo: "2024-03",
    resumen:
      "Reporte técnico de marzo 2024: preparación de datos, aplicación de la NOM-172, simulación horaria con recorrido guiado, numeralia diaria e interpretación para la academia.",
    estado: "entregado",
    ruta: "/sprint-1", alcance: "Marzo 2024",
    pregunta: "¿Cómo se convierte una medición horaria en información útil para decidir?",
  },
  {
    slug: "sprint-2",
    numero: 2,
    titulo: "2024 frente a 2023",
    periodo: null,
    resumen: "Análisis retrospectivo de Miravalle en 2023–2024: concentraciones, categorías, cobertura y meteorología con bandas de referencia comunes de 2024.",
    estado: "entregado",
    etiquetaPublica: "Análisis 2023–2024",
    ruta: "/sprint-2", alcance: "2023 frente a 2024",
    pregunta: "¿Qué cambió entre dos años al compararlos con los mismos criterios?",
  },
];

/** Entregas en orden cronológico (1 → 3). */
export const ENTREGAS = [...SPRINTS].sort((a, b) => a.numero - b.numero);

export const REPOSITORIO = "https://github.com/BraulioJmz/CalidadAireJalisco";

export const ESTACION = {
  clave: "MIR",
  nombre: "Miravalle",
  coords: "20.6145 N · 103.3434 O",
  altitud: "1 622 msnm",
  red: "SEMADET · Jalisco",
};
