/** Un capítulo del recorrido del proyecto. Los textos con cifras se arman en `lib/capitulos.ts` desde los JSON publicados. */
export type Capitulo = {
  numero: number;
  /** Nombre corto en la navegación y en la franja. */
  nombre: string;
  /** Nombre aún más corto para pantallas angostas. */
  corto: string;
  titulo: string;
  pregunta: string;
  ruta: string;
  /** Entrega que lo respalda (1 y 2 se conservan tal como se entregaron). */
  entrega: number;
  cifra: { valor: string; texto: string };
  /** De dónde viene el lector (capítulos 2 a 4). */
  venias: string | null;
  /** Lo que el capítulo deja establecido. */
  aprendimos: string;
  /** La pregunta que abre el capítulo siguiente (vacía en el último). */
  siguiente: string | null;
};
