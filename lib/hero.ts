import type { ComboTier, HeroPillMode, Settings } from "./types";
import { crc } from "./format";

/** Cuántas horas antes del cierre aparece el contador del hero (valor por defecto; editable en Contenido). */
export const HERO_PILL_DEFAULT_HOURS = 2;
export const HERO_PILL_MAX_HOURS = 72;

const MODES: HeroPillMode[] = ["auto", "siempre", "nunca"];

/** Modo y horas del contador del hero, con valores por defecto y saneados (para el sitio público). */
export function resolveHeroPill(s: Pick<Settings, "heroPillMode" | "heroPillHours">): { mode: HeroPillMode; hours: number } {
  const mode = MODES.includes(s.heroPillMode as HeroPillMode) ? (s.heroPillMode as HeroPillMode) : "auto";
  const h = Math.floor(Number(s.heroPillHours));
  const hours = Number.isFinite(h) && h >= 1 ? Math.min(h, HERO_PILL_MAX_HOURS) : HERO_PILL_DEFAULT_HOURS;
  return { mode, hours };
}

/**
 * ¿Se muestra el contador (pill) del hero?
 * - "siempre": siempre. - "nunca": nunca.
 * - "auto": solo cuando faltan `hours` horas o menos para el cierre; después del cierre queda escondido.
 * `minutesLeft` es Infinity hasta que el reloj del cliente arranca (así no aparece antes de tiempo).
 */
export function shouldShowHeroPill(mode: HeroPillMode, hours: number, minutesLeft: number, closed: boolean): boolean {
  if (mode === "siempre") return true;
  if (mode === "nunca") return false;
  return !closed && minutesLeft <= hours * 60;
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** true si el cierre cae justo a las 12:00 a. m. CR (se dice «el domingo a medianoche», no «el lunes 12 a. m.»). */
function atMidnight(t: number): boolean {
  const cr = new Date(t - 6 * 3600 * 1000);
  return cr.getUTCHours() === 0 && cr.getUTCMinutes() === 0;
}

/** Día de la semana del cierre en hora de Costa Rica (UTC-6): "jueves". Un cierre a medianoche cuenta como el día que termina ("domingo"). */
export function cutoffDayLabel(cutoffISO: string): string {
  const t = new Date(cutoffISO).getTime();
  if (Number.isNaN(t)) return "";
  return DIAS[new Date(t - 6 * 3600 * 1000 - (atMidnight(t) ? 1 : 0)).getUTCDay()];
}

/** Hora del cierre en hora CR: "12 md", "7:30 p. m." o "a medianoche" (según el cierre real de la ventana). */
export function cutoffTimeLabel(cutoffISO: string): string {
  const t = new Date(cutoffISO).getTime();
  if (Number.isNaN(t)) return "";
  if (atMidnight(t)) return "a medianoche";
  const cr = new Date(t - 6 * 3600 * 1000);
  const h = cr.getUTCHours();
  const m = cr.getUTCMinutes();
  if (h === 12 && m === 0) return "12 md";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h >= 12 ? "p. m." : "a. m."}`;
}

/** "Pedidos abiertos hasta el domingo a medianoche · Retiro lunes 19 de octubre" */
export function closingLine(cutoffISO: string, deliveryDateLabel: string): string {
  const day = cutoffDayLabel(cutoffISO);
  if (!day) return "";
  const retiro = deliveryDateLabel ? ` · Retiro ${deliveryDateLabel.charAt(0).toLowerCase()}${deliveryDateLabel.slice(1)}` : "";
  return `Pedidos abiertos hasta el ${day} ${cutoffTimeLabel(cutoffISO)}${retiro}`;
}

/** "Platos desde ₡5.500 · Combo de 6 por ₡31.000" (con los precios reales del sitio). */
export function heroPriceLine(basePrice: number, combos: ComboTier[]): string {
  const first = [...combos].sort((a, b) => a.min - b.min)[0];
  const base = `Platos desde ${crc(basePrice)}`;
  return first ? `${base} · Combo de ${first.min} por ${crc(first.price)}` : base;
}

/** "₡5.500 c/u · combo de 6 por ₡31.000" (la línea de precio del menú semanal; sin combos, solo el precio). */
export function menuPriceLine(basePrice: number, combos: ComboTier[]): string {
  const first = [...combos].sort((a, b) => a.min - b.min)[0];
  const base = `${crc(basePrice)} c/u`;
  return first ? `${base} · combo de ${first.min} por ${crc(first.price)}` : base;
}

/** Texto de la tarjeta «Esta semana»: "Platos listos · pedí hasta el domingo a medianoche" (sin cierre válido, sin plazo). */
export function tileDeadline(cutoffISO: string | undefined): string {
  const day = cutoffISO ? cutoffDayLabel(cutoffISO) : "";
  if (!day) return "Platos listos para retirar";
  return `Platos listos · pedí hasta el ${day} ${cutoffTimeLabel(cutoffISO as string)}`;
}
