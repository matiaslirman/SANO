/**
 * Ventanas de entrega de Sano.
 *
 * Dos cierres de pedido por semana (hora de Costa Rica, UTC-6, sin horario de verano):
 *   - Jueves 12:00 md                       -> entrega Viernes (8:00 a.m. – 12:00 md)
 *   - Lunes 12:00 a. m. (domingo a medianoche) -> entrega Lunes   (8:00 a.m. – 12:00 md)
 *
 * El `id` de cada ventana es una fecha CR fija de la semana: el jueves para el viernes y el **sábado** para
 * el lunes. El cierre del lunes era el sábado 7:30 p. m.; en diciembre 2026 el dueño lo pasó a la medianoche
 * del domingo al lunes, pero el id sigue siendo el sábado para que los pedidos ya guardados no se muevan.
 * Por eso el cierre se calcula como `id + closeAfter días` a la hora indicada.
 */

export interface DeliveryWindow {
  id: string;            // YYYY-MM-DD (fecha CR): el jueves (entrega viernes) o el sábado (entrega lunes)
  cutoff: Date;          // instante absoluto del cierre
  cutoffISO: string;
  deliveryEnd: Date;     // fin del retiro (12:00 md CR del día de entrega)
  deliveryISO: string;   // ISO del fin del retiro
  deliveryLabel: string;     // "Viernes" | "Lunes"
  deliveryDateLabel: string; // "Viernes 19 de septiembre"
  shortLabel: string;        // "Entrega Viernes 19 sep"
}

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const MESES_CORTO = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sep", "oct", "nov", "dic",
];
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** Costa Rica = UTC-6 todo el año. */
const CR_OFFSET_MS = 6 * 3600 * 1000;
const DAY_MS = 86400000;

/**
 * Por día de la semana del id (0 = domingo): cierre `closeAfter` días después del id, a `hour:minute` (hora CR),
 * y entrega `deliver` días después del id. Para mover un cierre, tocá solo esta tabla.
 */
const CUTOFFS: Record<number, { closeAfter: number; hour: number; minute: number; deliver: number }> = {
  4: { closeAfter: 0, hour: 12, minute: 0, deliver: 1 }, // Jueves 12 md -> Viernes
  6: { closeAfter: 2, hour: 0, minute: 0, deliver: 2 },  // Lunes 12:00 a. m. (domingo a medianoche) -> Lunes
};
const DEFAULT_CUTOFF = { closeAfter: 0, hour: 12, minute: 0, deliver: 2 }; // ids de otros días (reasignación a mano)
/** Lo más que un cierre puede caer después de su id (para buscar ventanas todavía abiertas). */
const MAX_CLOSE_AFTER = Math.max(...Object.values(CUTOFFS).map((c) => c.closeAfter));

/** Fecha "de pared" CR: un Date cuyos campos UTC son la hora CR. */
const toCR = (d: Date) => new Date(d.getTime() - CR_OFFSET_MS);
const fromCR = (d: Date) => new Date(d.getTime() + CR_OFFSET_MS);
/** Medianoche (campos UTC) de la fecha CR de `d`. */
const crDayOf = (d: Date) => {
  const cr = toCR(d);
  return new Date(Date.UTC(cr.getUTCFullYear(), cr.getUTCMonth(), cr.getUTCDate()));
};
const addDays = (day: Date, n: number) => new Date(day.getTime() + n * DAY_MS);

/** Instante del cierre de la ventana cuyo id es la fecha CR `idDay` (campos UTC: año/mes/día). */
function cutoffAt(idDay: Date): Date {
  const c = CUTOFFS[idDay.getUTCDay()] || DEFAULT_CUTOFF;
  const d = addDays(idDay, c.closeAfter);
  return fromCR(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), c.hour, c.minute, 0, 0)));
}

/** La ventana (de id con día de semana `dow`) más próxima cuyo cierre todavía no pasó en `now`. */
function nextWindowForDow(now: Date, dow: number): DeliveryWindow {
  let day = addDays(crDayOf(now), -MAX_CLOSE_AFTER);
  for (let i = 0; i < 7 + MAX_CLOSE_AFTER + 1; i++, day = addDays(day, 1)) {
    if (day.getUTCDay() === dow && cutoffAt(day).getTime() > now.getTime()) return buildWindow(day);
  }
  throw new Error("Sin ventana"); // inalcanzable: siempre hay una en 7 días
}

function buildWindow(idDay: Date): DeliveryWindow {
  const c = CUTOFFS[idDay.getUTCDay()] || DEFAULT_CUTOFF;
  const cutoff = cutoffAt(idDay);
  // Fin del retiro: 12:00 md CR del día de entrega.
  const dd = addDays(idDay, c.deliver);
  const deliveryCR = new Date(Date.UTC(dd.getUTCFullYear(), dd.getUTCMonth(), dd.getUTCDate(), 12, 0, 0, 0));
  const delivery = fromCR(deliveryCR);

  const dLabel = DIAS[deliveryCR.getUTCDay()];
  const day = deliveryCR.getUTCDate();
  const month = deliveryCR.getUTCMonth();

  return {
    id: idDay.toISOString().slice(0, 10),
    cutoff,
    cutoffISO: cutoff.toISOString(),
    deliveryEnd: delivery,
    deliveryISO: delivery.toISOString(),
    deliveryLabel: dLabel,
    deliveryDateLabel: `${dLabel} ${day} de ${MESES[month]}`,
    shortLabel: `Entrega ${dLabel} ${day} ${MESES_CORTO[month]}`,
  };
}

/** El próximo cierre (la ventana más cercana). */
export function getNextWindow(now: Date = new Date()): DeliveryWindow {
  return getOfferedWindows(now)[0];
}

/** Las entregas abiertas por reloj: el próximo viernes y el próximo lunes, ordenadas por cierre. */
export function getOfferedWindows(now: Date = new Date()): DeliveryWindow[] {
  const fri = nextWindowForDow(now, 4); // Jueves 12 md -> Viernes
  const mon = nextWindowForDow(now, 6); // id sábado, cierre lunes 12:00 a. m. -> Lunes
  return [fri, mon].sort((a, b) => a.cutoff.getTime() - b.cutoff.getTime());
}

/**
 * Las dos entregas del ciclo de un menú publicado en `anchor`: el próximo viernes (cierre jueves 12 md) y el
 * lunes siguiente a ese viernes. Publicar un menú abre la semana que viene aunque el lunes anterior siga abierto.
 */
function cycleFromAnchor(anchor: Date): DeliveryWindow[] {
  const fri = nextWindowForDow(anchor, 4);
  const mon = buildWindow(addDays(new Date(`${fri.id}T00:00:00.000Z`), 2));
  return [fri, mon];
}

/**
 * Reconstruye una ventana a partir de su id (YYYY-MM-DD, fecha CR).
 * Jueves -> entrega Viernes (+1); Sábado -> entrega Lunes (+2).
 */
export function windowFromId(id: string): DeliveryWindow | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return null;
  const day = new Date(`${id}T00:00:00.000Z`); // fecha CR
  if (Number.isNaN(day.getTime())) return null;
  return buildWindow(day);
}

/**
 * Ciclo de entregas atado al menú: las dos ventanas (viernes + lunes) de la
 * semana del menú publicado. Se congela en el momento en que el dueño publica
 * el menú (`anchorISO`). Si no hay ancla, o el ciclo ya venció (su última
 * entrega pasó), cae al ciclo por reloj para no dejar el sitio sin ventanas.
 */
export function getCycleWindows(anchorISO?: string, now: Date = new Date()): DeliveryWindow[] {
  const anchor = anchorISO ? new Date(anchorISO) : null;
  if (!anchor || Number.isNaN(anchor.getTime())) return getOfferedWindows(now);
  const wins = cycleFromAnchor(anchor);
  const lastDelivery = Math.max(...wins.map((w) => w.deliveryEnd.getTime()));
  if (lastDelivery < now.getTime()) return getOfferedWindows(now);
  return wins;
}

/** Mensaje que ve el cliente cuando el sitio está pausado (sin ventanas abiertas). */
export const ORDERS_PAUSED_TITLE = "Pedidos cerrados por ahora";
export const ORDERS_PAUSED_MESSAGE = "Abrimos apenas publiquemos el nuevo menú 🍽️";

/**
 * Entregas en las que el cliente puede pedir ahora: las del ciclo del menú
 * publicado cuyo CIERRE de pedidos (`cutoff`, no la entrega) todavía no pasó.
 *
 * Si el menú ya se publicó y todas las ventanas de su ciclo cerraron, devuelve
 * vacío: el sitio queda **pausado** hasta que el dueño publique un menú nuevo
 * (eso re-fija `menuPublishedAt` y abre la semana). No auto-avanza por reloj.
 *
 * Solo si nunca se publicó un menú (sin ancla) se usan las próximas ventanas
 * por reloj, para que una instalación nueva no arranque pausada.
 */
export function getClientWindows(anchorISO?: string, now: Date = new Date()): DeliveryWindow[] {
  const anchor = anchorISO ? new Date(anchorISO) : null;
  if (!anchor || Number.isNaN(anchor.getTime())) return getOfferedWindows(now);
  return cycleFromAnchor(anchor).filter((w) => w.cutoff.getTime() > now.getTime());
}

/** true si no hay ninguna ventana abierta para pedir (ver `getClientWindows`). */
export function isOrderingPaused(anchorISO?: string, now: Date = new Date()): boolean {
  return getClientWindows(anchorISO, now).length === 0;
}

/** Todas las ventanas viernes/lunes en un rango (para reasignar pedidos a mano). Más reciente primero. */
export function getWindowRange(now: Date = new Date(), backDays = 42, fwdDays = 42): DeliveryWindow[] {
  const out: DeliveryWindow[] = [];
  const cr = toCR(new Date(now.getTime() - backDays * 86400000));
  const d = new Date(Date.UTC(cr.getUTCFullYear(), cr.getUTCMonth(), cr.getUTCDate()));
  const end = now.getTime() + fwdDays * 86400000;
  while (fromCR(d).getTime() <= end) {
    if (CUTOFFS[d.getUTCDay()]) out.push(buildWindow(new Date(d)));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out.sort((a, b) => b.cutoff.getTime() - a.cutoff.getTime());
}
