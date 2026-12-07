/**
 * Viaje Sano — argumentos de venta, artes y copys.
 *
 * Todo sale del catálogo y la temporada reales (`ViajeSettings`): precios, platos, anticipación y último día de retiro.
 * Nada se inventa: lo que el dueño todavía no confirmó (vida útil refrigerada, cómo se calientan, alérgenos) no aparece.
 * Lo usan la página pública (bloque «Por qué Viaje Sano») y el estudio de artes del panel (Contenido → Viaje Sano).
 */
import type { ViajeCatId, ViajeItem, ViajeSettings } from "./types";
import { crc } from "./format";
import {
  PORTIONS_PER_TRAY,
  VIAJE_CAT,
  VIAJE_CATS,
  VIAJE_HOURS,
  VIAJE_PLACE,
  activeItems,
  addDays,
  clampLead,
  crToday,
  isRealDate,
  lastOrderDate,
  longDate,
  minPickupDate,
  neededTrays,
  seasonOver,
} from "./viaje";

/** Cómo se nombra cada categoría de platos fuertes en una frase ("lasañas, pechugas rellenas y arroz chaufa"). */
const CAT_PHRASE: Partial<Record<ViajeCatId, string>> = {
  las: "lasañas",
  pec: "pechugas rellenas",
  cha: "arroz chaufa",
};

/** Ejemplo fijo para los artes: una familia de 4, un fin de semana largo (3 almuerzos y 3 cenas). */
export const EXAMPLE = { people: 4, lunches: 3, dinners: 3 } as const;

export interface ViajeFacts {
  /** Platos fuertes activos (los que son bandejas de 4 porciones), en el orden del menú. */
  mains: ViajeItem[];
  /** Hay extras activos (proteínas, acompañamientos, salsas). */
  hasExtras: boolean;
  /** Bandeja más barata y su precio por porción (0 si no hay platos). */
  fromTray: number;
  fromPortion: number;
  /** "lasañas, pechugas rellenas y arroz chaufa" (solo las categorías con platos activos). */
  catsPhrase: string;
  leadDays: number;
  /** Último día de retiro y último día para pedir (AAAA-MM-DD, "" = sin límite). */
  lastPickup: string;
  lastOrder: string;
  /** Primera fecha de retiro posible si se pide hoy. */
  firstPickup: string;
  seasonOver: boolean;
  /** Días que quedan para pedir (0 = hoy es el último), o -1 si no hay límite o ya pasó. */
  daysLeft: number;
  /** Ejemplo: 4 personas, 3 almuerzos y 3 cenas → bandejas y precio desde. */
  example: { people: number; lunches: number; dinners: number; portions: number; trays: number; from: number };
}

/** "a, b y c" */
export function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts[0] || "";
  return `${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}`;
}

export function viajeFacts(s: Pick<ViajeSettings, "items" | "leadDays" | "lastPickup">, now: Date = new Date()): ViajeFacts {
  const active = activeItems(s.items);
  const mains = active.filter((i) => VIAJE_CAT[i.cat]?.tray && i.price > 0);
  const fromTray = mains.length ? Math.min(...mains.map((i) => i.price)) : 0;
  const cats = VIAJE_CATS.filter((c) => c.tray && mains.some((i) => i.cat === c.id)).map((c) => CAT_PHRASE[c.id] || c.name.toLowerCase());
  const leadDays = clampLead(s.leadDays);
  const lastPickup = isRealDate(s.lastPickup) ? s.lastPickup : "";
  const season = { leadDays, lastPickup };
  const trays = neededTrays(EXAMPLE.people, EXAMPLE.lunches, EXAMPLE.dinners);
  return {
    mains,
    hasExtras: active.some((i) => !VIAJE_CAT[i.cat]?.tray),
    fromTray,
    fromPortion: Math.round(fromTray / PORTIONS_PER_TRAY),
    catsPhrase: joinList(cats),
    leadDays,
    lastPickup,
    lastOrder: lastPickup ? lastOrderDate(season) : "",
    firstPickup: minPickupDate(now, leadDays),
    seasonOver: seasonOver(season, now),
    daysLeft: daysUntil(crToday(now), lastPickup ? lastOrderDate(season) : ""),
    example: {
      ...EXAMPLE,
      portions: EXAMPLE.people * (EXAMPLE.lunches + EXAMPLE.dinners),
      trays,
      from: trays * fromTray,
    },
  };
}

/** Días entre dos fechas AAAA-MM-DD (b − a); -1 si falta alguna o b ya pasó. */
function daysUntil(a: string, b: string): number {
  if (!isRealDate(a) || !isRealDate(b) || b < a) return -1;
  let n = 0;
  for (let d = a; d < b && n < 400; d = addDays(d, 1)) n++;
  return n;
}

/** "Quedan 19 días para pedir" / "Mañana es el último día para pedir" / "Hoy es el último día para pedir" ("" sin límite). */
export function countdownLine(f: ViajeFacts): string {
  if (f.daysLeft < 0 || f.seasonOver) return "";
  if (f.daysLeft === 0) return "Hoy es el último día para pedir";
  if (f.daysLeft === 1) return "Mañana es el último día para pedir";
  return `Quedan ${f.daysLeft} días para pedir`;
}

/** "Pedí con 7 días de anticipación" / "Pedí con 1 día de anticipación". */
export const leadLine = (f: ViajeFacts) => `Pedí con ${f.leadDays} ${f.leadDays === 1 ? "día" : "días"} de anticipación`;

/** "Retiros todos los días hasta el jueves 31 de diciembre" o "Retiros todos los días". */
const lcFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

export const pickupLine = (f: ViajeFacts) =>
  f.lastPickup ? `Retiros todos los días hasta el ${longDate(f.lastPickup)}` : "Retiros todos los días";

// ── Artes: carrusel y secuencia de historias ─────────────────

/**
 * Slides de Viaje Sano. La portada es el gancho (frena el scroll); las demás explican cómo funciona.
 * El carrusel del feed lleva las cinco; las historias juntan «bandeja» y «cuántas» en una sola para no cansar.
 */
export type ViajeSlideId = "portada" | "bandeja" | "cuantas" | "menu" | "pedir";

export const SLIDE_NAMES: Record<ViajeSlideId, string> = {
  portada: "Portada",
  bandeja: "Qué te llevás",
  cuantas: "Cuántas llevo",
  menu: "Menú de viaje",
  pedir: "Cómo pedir",
};

export const CAROUSEL: ViajeSlideId[] = ["portada", "bandeja", "cuantas", "menu", "pedir"];
export const STORIES: ViajeSlideId[] = ["portada", "bandeja", "menu", "pedir"];

/** Hay con qué armar los artes: al menos un plato fuerte activo con precio. */
export const artsAvailable = (f: ViajeFacts) => f.mains.length > 0;

/** Se puede mostrar la fecha límite: hay último día de retiro y todavía se puede pedir. */
export const showDeadline = (f: ViajeFacts) => !!f.lastOrder && !f.seasonOver && f.daysLeft >= 0;

/** "jueves 24 de diciembre" → "jue 24 dic" para los sellos chicos. */
export function shortLong(iso: string): string {
  const l = longDate(iso);
  if (!l) return "";
  const [dow, day, , month] = l.split(" ");
  return `${dow.slice(0, 3)} ${day} ${month.slice(0, 3)}`;
}

// ── Copys ───────────────────────────────────────────────────

export interface ViajeCopies {
  /** Texto de la publicación del carrusel. */
  feed: string;
  /** Enlace y texto sugerido para el sticker de enlace de la última historia. */
  story: string;
  /** Mensaje para difusión, estados o grupos de WhatsApp (el enlace muestra la vista previa con el menú). */
  whatsapp: string;
}

const TAGS = "#ViajeSano #SanoBy22Bistro #22Bistro #CiudadColón #VacacionesEnFamilia #ComidaDeChef #PlatosListos #CostaRica";

/** Copys listos para copiar y pegar. `url` es el enlace a /viaje-sano (sin https:// queda más limpio en el texto). */
export function viajeCopies(f: ViajeFacts, url: string): ViajeCopies {
  const link = url.replace(/^https?:\/\//, "");
  const from = f.fromPortion ? crc(f.fromPortion) : "";
  const ex = f.example;
  const lead = leadLine(f);
  const pick = pickupLine(f);
  const what = f.catsPhrase ? ` (${f.catsPhrase})` : "";
  const deadline = showDeadline(f) ? longDate(f.lastOrder) : "";
  const cd = countdownLine(f);

  const feed = [
    "🧳 ESTE VIAJE, NADIE COCINA",
    "Deslizá 👉 y mirá cómo funciona Viaje Sano.",
    "",
    `Platos de chef${what} en bandejas de ${PORTIONS_PER_TRAY} porciones, listas para llevar de viaje.`,
    `✅ 1 bandeja = 1 almuerzo o cena para ${PORTIONS_PER_TRAY} personas`,
    from ? `✅ Desde ${from} por persona por comida` : "",
    ex.trays && ex.from
      ? `✅ Ejemplo: ${ex.people} personas, ${ex.lunches} almuerzos y ${ex.dinners} cenas = ${ex.trays} bandejas, desde ${crc(ex.from)}`
      : "",
    "✅ Las retirás refrigeradas y en el viaje solo calentás y servís",
    "",
    deadline ? `⏰ ${cd ? `${cd}: ` : ""}el último pedido entra el ${deadline}.` : "",
    `📅 ${lead} · ${lcFirst(pick)}`,
    `📍 ${VIAJE_PLACE} · ${VIAJE_HOURS}`,
    `👉 Armá tu pedido en ${link} (link en la bio)`,
    "",
    TAGS,
  ];
  const story = [url, "", "Texto del sticker: PEDÍ TU VIAJE SANO"];
  const whatsapp = [
    "🧳 *Este viaje, nadie cocina.*",
    `Viaje Sano: platos de chef${what} en bandejas de ${PORTIONS_PER_TRAY} porciones, listas para llevar${from ? `, desde ${from} por persona por comida` : ""}.`,
    "",
    ...f.mains.map((i) => `• ${i.name} · ${crc(i.price)}`),
    "",
    "Las retirás refrigeradas y en el viaje solo calentás y servís.",
    deadline ? `⏰ El último pedido entra el *${deadline}*.` : "",
    `${lead}. ${pick}, ${VIAJE_HOURS}, en ${VIAJE_PLACE}.`,
    `Armá tu pedido 👉 ${url}`,
  ];

  const clean = (lines: string[]) =>
    lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  return { feed: clean(feed), story: clean(story), whatsapp: clean(whatsapp) };
}
