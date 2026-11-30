import fs from "node:fs";
import path from "node:path";
import { MONTHS } from "./academia";
import type { Capitulo } from "./capitulos-tipos";

/**
 * Recorrido del proyecto en cuatro capítulos (servidor, en build).
 * Todas las cifras salen de los JSON ya publicados; ninguna se escribe a mano.
 * Los textos describen coincidencias, no causas.
 */
const leer = <T,>(archivo: string): T => JSON.parse(fs.readFileSync(path.join(process.cwd(), archivo), "utf8"));
const pct = (a: number, b: number) => Math.round((100 * a) / b);
const num = (v: number, d = 2) => v.toLocaleString("es-MX", { minimumFractionDigits: d, maximumFractionDigits: d });
const mes = (m: number) => MONTHS[m - 1].toLowerCase();

type Numeralia = { dias_con_categoria: number; dias_por_categoria: Record<string, number>; horas_con_categoria: number; horas_por_categoria: Record<string, number>; horario_vs_diario: { horas_peores_total: number } };
type Periodo = { pollutant: string; year: number; month: number; bad: number };
type Perfil = { year: number; kind: string; bin: number; mean: number | null };
type Metrica = { partition: string; model: string; horizon: number; mae: number };

export function getCapitulos(): Capitulo[] {
  const marzo = leer<{ numeralia: Numeralia }>("data/periodos/2024-03.json").numeralia;
  const s2 = leer<{ periods: Periodo[] }>("data/sprint2.json");
  const decada = leer<{ profiles: Perfil[] }>("public/datos/sprint-3/historico/PM10.json");
  const metricas = leer<{ globales: Metrica[] }>("public/datos/sprint-3/metricas.json");

  // Capítulo 1 · marzo de 2024
  const horasBuena = marzo.horas_por_categoria.Buena, horas = marzo.horas_con_categoria;
  const diasBuena = marzo.dias_por_categoria.Buena, dias = marzo.dias_con_categoria;
  const horasPeores = marzo.horario_vs_diario.horas_peores_total;

  // Capítulo 2 · diciembre de 2023 frente a 2024 (PM₁₀, días Mala o peor)
  const dic = (y: number) => s2.periods.find(r => r.pollutant === "PM10" && r.year === y && r.month === 12)!;
  const [a, b] = [dic(2023).bad, dic(2024).bad];

  // Capítulo 3 · perfil de la década
  const meses = decada.profiles.filter(r => r.year === 0 && r.kind === "season" && r.mean !== null).sort((x, y) => y.mean! - x.mean!);
  const alto = meses[0], bajo = meses[meses.length - 1];
  const razon = num(alto.mean! / bajo.mean!, 1);
  const hora = decada.profiles.filter(r => r.year === 0 && r.kind === "hour" && r.mean !== null).sort((x, y) => y.mean! - x.mean!)[0];
  const horaTexto = `${String(hora.bin).padStart(2, "0")}:00`;

  // Capítulo 4 · evaluación retrospectiva de 2024
  const mae = (h: number) => metricas.globales.find(r => r.partition === "test" && r.model === "HGB" && r.horizon === h)!.mae;

  return [
    {
      numero: 1, nombre: "Marzo 2024", corto: "Marzo 24", entrega: 1, ruta: "/sprint-1",
      titulo: "Del dato horario a la información",
      pregunta: "¿Cómo se convierte una medición horaria en información útil para decidir?",
      cifra: { valor: `${pct(horasBuena, horas)} %`, texto: `de las horas de marzo estuvieron en Buena, pero solo ${diasBuena} de ${dias} días` },
      venias: null,
      aprendimos: `Resumir el día oculta lo que pasa hora por hora: en marzo de 2024, ${horasBuena} de ${horas} horas (${pct(horasBuena, horas)} %) estuvieron en Buena, pero solo ${diasBuena} de ${dias} días, y ${horasPeores} horas fueron peores que la categoría de su día.`,
      siguiente: "Un mes no dice si eso es habitual. ¿Qué cambia al comparar dos años completos con los mismos criterios?",
    },
    {
      numero: 2, nombre: "2023 frente a 2024", corto: "2023–24", entrega: 2, ruta: "/sprint-2",
      titulo: "2024 frente a 2023",
      pregunta: "¿Qué cambió entre dos años al compararlos con los mismos criterios?",
      cifra: { valor: `${a} → ${b}`, texto: "días con PM₁₀ Mala o peor en diciembre de 2023 y de 2024" },
      venias: `marzo de 2024, donde un día resumido ocultó horas peores: ${horasPeores} horas quedaron por encima de la categoría de su día.`,
      aprendimos: `Con las mismas bandas y las mismas fechas, diciembre pasó de ${a} a ${b} días con PM₁₀ Mala o peor entre 2023 y 2024.`,
      siguiente: "Dos años no bastan para saber si es un patrón o un caso aislado. ¿Qué muestra una década de mediciones, con sus huecos?",
    },
    {
      numero: 3, nombre: "Década", corto: "Década", entrega: 3, ruta: "/#historico",
      titulo: "Diez años de aire en Miravalle",
      pregunta: "¿Qué patrones deja una década de mediciones y dónde faltan datos?",
      cifra: { valor: `${razon}×`, texto: `PM₁₀ promedio de ${mes(alto.bin)} frente a ${mes(bajo.bin)}, 2015–2024` },
      venias: `la comparación de 2023 y 2024, donde diciembre pasó de ${a} a ${b} días con PM₁₀ Mala o peor.`,
      aprendimos: `En la década, ${mes(alto.bin)} promedia ${razon} veces el PM₁₀ de ${mes(bajo.bin)} y la hora con la media más alta es las ${horaTexto}.`,
      siguiente: "Si se conocen los meses y las horas con más PM₁₀, ¿se puede anticipar su concentración en las próximas horas?",
    },
    {
      numero: 4, nombre: "Predicción", corto: "Predicción", entrega: 3, ruta: "/#prediccion",
      titulo: "Anticipar el PM₁₀ a pocas horas",
      pregunta: "¿Qué tan bien se anticipa el PM₁₀ a +1, +2 y +3 horas?",
      cifra: { valor: `${num(mae(1))} µg/m³`, texto: `error medio (MAE) a +1 h en 2024; sube a ${num(mae(3))} a +3 h` },
      venias: `la década, donde el PM₁₀ promedio es más alto en ${mes(alto.bin)} y a las ${horaTexto}.`,
      aprendimos: `El modelo anticipa el PM₁₀ con un MAE de ${num(mae(1))}, ${num(mae(2))} y ${num(mae(3))} µg/m³ a +1, +2 y +3 horas, y subestima las concentraciones altas.`,
      siguiente: null,
    },
  ];
}
