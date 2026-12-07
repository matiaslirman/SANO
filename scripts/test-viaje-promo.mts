// Tests de los argumentos de venta, artes y copys de Viaje Sano (lib/viajePromo.ts): todo sale del catálogo y la
// temporada reales, nada se inventa.
// Correr con: node --experimental-strip-types --import ./scripts/ts-extensionless.mjs scripts/test-viaje-promo.mts
import assert from "node:assert/strict";
import { viajeFacts, viajeCopies, artsAvailable, showDeadline, shortLong, countdownLine, joinList, leadLine, pickupLine, CAROUSEL, STORIES } from "../lib/viajePromo.ts";
import { DEFAULT_VIAJE } from "../lib/defaults.ts";
import type { ViajeSettings } from "../lib/types.ts";

const S: ViajeSettings = JSON.parse(JSON.stringify(DEFAULT_VIAJE));
const NOW = new Date("2026-12-05T18:00:00Z"); // sábado 5 de diciembre, mediodía CR

assert.equal(joinList([]), "");
assert.equal(joinList(["a"]), "a");
assert.equal(joinList(["a", "b"]), "a y b");
assert.equal(joinList(["a", "b", "c"]), "a, b y c");

// ── Datos: platos fuertes, precio desde y ejemplo ──
const f = viajeFacts(S, NOW);
assert.equal(f.mains.length, 11, "7 lasañas + 2 pechugas + 2 chaufa");
assert.ok(f.mains.every((i) => ["las", "pec", "cha"].includes(i.cat)), "los extras no son platos fuertes");
assert.equal(f.fromTray, 14000, "la bandeja más barata");
assert.equal(f.fromPortion, 3500, "₡14.000 / 4 porciones");
assert.equal(f.catsPhrase, "lasañas, pechugas rellenas y arroz chaufa");
assert.equal(f.hasExtras, true);
assert.equal(f.lastPickup, "2026-12-31");
assert.equal(f.lastOrder, "2026-12-24", "último pedido = último retiro − 7 días");
assert.equal(f.firstPickup, "2026-12-12");
assert.equal(f.seasonOver, false);
assert.equal(f.daysLeft, 19, "del 5 al 24 de diciembre");
assert.equal(countdownLine(f), "Quedan 19 días para pedir");
assert.equal(countdownLine(viajeFacts(S, new Date("2026-12-23T18:00:00Z"))), "Mañana es el último día para pedir");
assert.equal(countdownLine(viajeFacts(S, new Date("2026-12-24T18:00:00Z"))), "Hoy es el último día para pedir");
assert.equal(countdownLine(viajeFacts(S, new Date("2026-12-25T05:59:00Z"))), "Hoy es el último día para pedir", "23:59 del 24 en CR");
assert.equal(countdownLine(viajeFacts(S, new Date("2026-12-25T06:00:00Z"))), "", "el 25 en CR ya cerró");
assert.deepEqual(f.example, { people: 4, lunches: 3, dinners: 3, portions: 24, trays: 6, from: 84000 });
assert.equal(leadLine(f), "Pedí con 7 días de anticipación");
assert.equal(pickupLine(f), "Retiros todos los días hasta el jueves 31 de diciembre");

// inactivos y sin precio no cuentan
const off = viajeFacts({ ...S, items: S.items.map((i) => (i.id === "l7" ? { ...i, active: false } : i.cat === "cha" ? { ...i, price: 0 } : i)) }, NOW);
assert.equal(off.fromTray, 15000, "sin la lasaña de ₡14.000, la más barata es de ₡15.000");
assert.equal(off.catsPhrase, "lasañas y pechugas rellenas", "el chaufa sin precio no aparece");
assert.ok(!off.mains.some((i) => i.id === "l7"));

// sin límite de temporada
const open = viajeFacts({ ...S, lastPickup: "" }, NOW);
assert.equal(open.lastPickup, "");
assert.equal(open.lastOrder, "");
assert.equal(pickupLine(open), "Retiros todos los días");
assert.equal(open.daysLeft, -1);
assert.equal(countdownLine(open), "");
assert.equal(showDeadline(open), false, "sin último día no hay fecha límite en los artes");
assert.equal(artsAvailable(open), true);

// temporada cerrada
const late = viajeFacts(S, new Date("2026-12-26T18:00:00Z"));
assert.equal(late.seasonOver, true);
assert.equal(showDeadline(late), false, "temporada cerrada: sin fecha límite");

// sin platos
const empty = viajeFacts({ ...S, items: S.items.map((i) => ({ ...i, active: false })) }, NOW);
assert.equal(empty.fromTray, 0);
assert.equal(empty.fromPortion, 0);
assert.equal(artsAvailable(empty), false, "sin platos no hay artes");

// ── Secuencias ──
assert.deepEqual(CAROUSEL, ["portada", "bandeja", "cuantas", "menu", "pedir"], "carrusel: portada + cómo funciona");
assert.deepEqual(STORIES, ["portada", "bandeja", "menu", "pedir"], "historias: la bandeja lleva el ejemplo");
assert.equal(showDeadline(f), true);
assert.equal(shortLong("2026-12-24"), "jue 24 dic");
assert.equal(shortLong(""), "");

// ── Copys ──
const URL = "https://sano-pied.vercel.app/viaje-sano";
const c = viajeCopies(f, URL);
for (const k of ["feed", "story", "whatsapp"] as const) {
  assert.ok(c[k].length > 20, `${k} no está vacío`);
  assert.doesNotMatch(c[k], /\n{3,}/, `${k} sin líneas en blanco de más`);
  assert.doesNotMatch(c[k], /undefined|NaN|₡0\b/, `${k} sin datos rotos`);
}
assert.match(c.whatsapp, /https:\/\/sano-pied\.vercel\.app\/viaje-sano/, "WhatsApp lleva el enlace completo (vista previa)");
assert.match(c.story, /^https:\/\/sano-pied\.vercel\.app\/viaje-sano/, "el sticker de la historia empieza con el enlace");
assert.match(c.feed, /sano-pied\.vercel\.app\/viaje-sano \(link en la bio\)/);
assert.match(c.feed, /#ViajeSano/);
assert.match(c.feed, /ESTE VIAJE, NADIE COCINA/);
assert.match(c.feed, /Deslizá/);
assert.match(c.feed, /Desde ₡3\.500 por persona por comida/);
assert.match(c.feed, /lasañas, pechugas rellenas y arroz chaufa/);
assert.match(c.feed, /4 personas, 3 almuerzos y 3 cenas = 6 bandejas, desde ₡84\.000/);
assert.match(c.feed, /Quedan 19 días para pedir: el último pedido entra el jueves 24 de diciembre\./);
assert.match(c.feed, /retiros todos los días hasta el jueves 31 de diciembre/);
assert.match(c.feed, /de 8 a\. m\. a 12 md/);
assert.match(c.whatsapp, /• Lasaña de vegetales y salsa de tomate · ₡14\.000/);
assert.match(c.whatsapp, /• Arroz chaufa de pollo · ₡15\.000/);
assert.match(c.whatsapp, /\*jueves 24 de diciembre\*/);

// sin límite de temporada, ningún copy habla de fecha límite
const co = viajeCopies(open, URL);
assert.doesNotMatch(co.feed + co.whatsapp, /último pedido/i);

// lo que el dueño todavía no confirmó no aparece en ningún copy
for (const cc of [c, co]) {
  const all = Object.values(cc).join("\n").toLowerCase();
  assert.doesNotMatch(all, /microondas|horno|dura|duran|vida útil|alérgen|congel/, "sin promesas pendientes");
}

console.log("viaje-promo: todos los tests OK");
