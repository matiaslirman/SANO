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

// ── Artes ───────────────────────────────────────────────────

export type ViajeArtKind = "nadie" | "menu" | "como" | "limite";

export const VIAJE_ARTS: { id: ViajeArtKind; name: string; hint: string }[] = [
  { id: "nadie", name: "Este viaje, nadie cocina", hint: "El gancho: por qué llevar Viaje Sano." },
  { id: "menu", name: "Menú de viaje", hint: "Los platos activos con su precio." },
  { id: "como", name: "Cómo funciona", hint: "Bandejas, ejemplo para una familia y los 3 pasos." },
  { id: "limite", name: "Fecha límite", hint: "Último día para pedir y último retiro." },
];

/** Un arte se puede generar si tiene con qué: platos con precio y, para la fecha límite, una temporada con fin. */
export function artAvailable(kind: ViajeArtKind, f: ViajeFacts): boolean {
  if (!f.mains.length) return false;
  if (kind === "limite") return !!f.lastPickup && !f.seasonOver;
  return true;
}

// ── Copys ───────────────────────────────────────────────────

export interface ViajeCopies {
  feed: string;
  story: string;
  /** Mensaje para difusión, estados o grupos de WhatsApp (el enlace muestra la vista previa con el menú). */
  whatsapp: string;
}

const TAGS = "#ViajeSano #SanoBy22Bistro #22Bistro #CiudadColón #VacacionesEnFamilia #ComidaDeChef #PlatosListos #CostaRica";

/** Copys listos para copiar y pegar. `url` es el enlace a /viaje-sano (sin https:// queda más limpio en el texto). */
export function viajeCopies(kind: ViajeArtKind, f: ViajeFacts, url: string): ViajeCopies {
  const link = url.replace(/^https?:\/\//, "");
  const from = f.fromPortion ? crc(f.fromPortion) : "";
  const ex = f.example;
  const lead = leadLine(f);
  const pick = pickupLine(f);
  const place = `📍 ${VIAJE_PLACE} · ${VIAJE_HOURS}`;
  const what = f.catsPhrase ? ` (${f.catsPhrase})` : "";

  const benefits = [
    `✅ Platos de chef${what} listos, en bandejas de ${PORTIONS_PER_TRAY} porciones`,
    `✅ 1 bandeja = 1 almuerzo o cena para ${PORTIONS_PER_TRAY} personas`,
    from ? `✅ Desde ${from} por persona por comida` : "",
    "✅ Las retirás refrigeradas y en el viaje solo calentás y servís",
  ].filter(Boolean);

  let feed: string[];
  let story: string[];
  let whatsapp: string[];

  if (kind === "menu") {
    const byCat = VIAJE_CATS.filter((c) => c.tray)
      .map((c) => {
        const rows = f.mains.filter((i) => i.cat === c.id);
        if (!rows.length) return "";
        return [`${c.name.toUpperCase()}`, ...rows.map((i) => `• ${i.name} · ${crc(i.price)}`)].join("\n");
      })
      .filter(Boolean);
    feed = [
      "🧳 MENÚ DE VIAJE · Viaje Sano",
      `Bandejas de ${PORTIONS_PER_TRAY} porciones, listas para llevar${f.fromTray ? ` · desde ${crc(f.fromTray)}` : ""}`,
      "",
      ...byCat.flatMap((b) => [b, ""]),
      f.hasExtras ? "➕ Sumá proteínas, acompañamientos y salsas.\n" : "",
      `📅 ${lead} · ${lcFirst(pick)}`,
      place,
      `👉 Armá tu pedido en ${link} (link en la bio)`,
      "",
      TAGS,
    ];
    story = ["🧳 Menú de viaje", f.fromTray ? `Bandejas de ${PORTIONS_PER_TRAY} porciones desde ${crc(f.fromTray)}` : "", "", "Armá tu pedido y confirmás por WhatsApp 📲", "👉 Tocá el enlace"];
    whatsapp = [
      "🧳 *Viaje Sano* · menú de viaje",
      `Platos de chef en bandejas de ${PORTIONS_PER_TRAY} porciones, listas para llevar${f.fromTray ? `, desde ${crc(f.fromTray)} la bandeja` : ""}.`,
      "",
      ...f.mains.map((i) => `• ${i.name} · ${crc(i.price)}`),
      "",
      `${lead}. ${pick}, ${VIAJE_HOURS}, en ${VIAJE_PLACE}.`,
      `Armá tu pedido acá 👉 ${url}`,
    ];
  } else if (kind === "como") {
    feed = [
      "🧳 VIAJE SANO · ASÍ DE FÁCIL",
      "",
      `1️⃣ Calculá: nos decís cuántos son y cuántas comidas, y te decimos cuántas bandejas llevar.`,
      `2️⃣ Elegí tus platos y el día de retiro (${lead.toLowerCase()}).`,
      `3️⃣ Confirmá por WhatsApp y retirá en ${VIAJE_PLACE}, ${VIAJE_HOURS}.`,
      "",
      ex.trays && ex.from
        ? `Ejemplo: ${ex.people} personas, ${ex.lunches} almuerzos y ${ex.dinners} cenas = ${ex.portions} porciones = ${ex.trays} bandejas, desde ${crc(ex.from)}.`
        : "",
      "",
      "Llevá una hielera: las bandejas van refrigeradas 🧊",
      `👉 ${link} (link en la bio)`,
      "",
      TAGS,
    ];
    story = ["🧳 Viaje Sano, así de fácil", "1. Calculá  2. Elegí  3. Confirmá por WhatsApp", "", "👉 Tocá el enlace y calculá tu pedido"];
    whatsapp = [
      "🧳 *Viaje Sano* · ¿cómo funciona?",
      "1. Nos decís cuántos son y cuántas comidas, y te decimos cuántas bandejas llevar.",
      "2. Elegís tus platos y el día de retiro.",
      `3. Confirmás por WhatsApp y retirás en ${VIAJE_PLACE}, ${VIAJE_HOURS}.`,
      ex.trays && ex.from ? `\nEjemplo: ${ex.people} personas, ${ex.lunches} almuerzos y ${ex.dinners} cenas = ${ex.trays} bandejas, desde ${crc(ex.from)}.` : "",
      `\nCalculá el tuyo 👉 ${url}`,
    ];
  } else if (kind === "limite") {
    const lo = f.lastOrder ? longDate(f.lastOrder) : "";
    const lp = f.lastPickup ? longDate(f.lastPickup) : "";
    const cd = countdownLine(f);
    feed = [
      "⏰ VIAJE SANO · ÚLTIMOS DÍAS PARA PEDIR",
      cd ? `${cd}.` : "",
      "",
      lo ? `${lead}: el último día para pedir es el ${lo}.` : "",
      lp ? `Retiramos todos los días hasta el ${lp}, ${VIAJE_HOURS}, en ${VIAJE_PLACE}.` : "",
      "",
      "Que el viaje de fin de año sea para disfrutar, no para cocinar 🌴",
      ...benefits,
      "",
      `👉 ${link} (link en la bio)`,
      "",
      TAGS,
    ];
    story = [`⏰ ${cd || "Últimos días para pedir"}`, lo ? `Último pedido: ${lo}` : "", lp ? `Retiros hasta el ${lp}` : "", "", "👉 Tocá el enlace y pedí el tuyo"];
    whatsapp = [
      `⏰ *Viaje Sano* · ${cd ? cd.toLowerCase() : "últimos días"}`,
      lo ? `El último día para pedir tus bandejas para el viaje es el *${lo}*.` : "",
      lp ? `Retiramos todos los días hasta el ${lp}, ${VIAJE_HOURS}, en ${VIAJE_PLACE}.` : "",
      `\nPedí acá 👉 ${url}`,
    ];
  } else {
    feed = [
      "🧳 ESTE VIAJE, NADIE COCINA",
      `Viaje Sano: los platos de chef de SANO by 22 Bistro en bandejas para llevar de viaje.`,
      "",
      ...benefits,
      "",
      "Menos súper y menos cocina; más playa, montaña y sobremesa 🌴",
      "",
      `📅 ${lead} · ${lcFirst(pick)}`,
      place,
      `👉 Armá tu pedido en ${link} (link en la bio)`,
      "",
      TAGS,
    ];
    story = ["🧳 Este viaje, nadie cocina", from ? `Platos de chef desde ${from} por persona` : "Platos de chef listos para llevar", "", "👉 Tocá el enlace y armá tu pedido"];
    whatsapp = [
      "🧳 *Este viaje, nadie cocina.*",
      `Viaje Sano: platos de chef${what} en bandejas de ${PORTIONS_PER_TRAY} porciones, listas para llevar${from ? `, desde ${from} por persona por comida` : ""}.`,
      "Las retirás refrigeradas y en el viaje solo calentás y servís.",
      "",
      `${lead}. ${pick}.`,
      `Armá tu pedido 👉 ${url}`,
    ];
  }

  const clean = (lines: string[]) =>
    lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  return { feed: clean(feed), story: clean(story), whatsapp: clean(whatsapp) };
}
