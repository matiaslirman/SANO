// Tests de los argumentos de venta, artes y copys de Viaje Sano (lib/viajePromo.ts): todo sale del catálogo y la
// temporada reales, nada se inventa.
// Correr con: node --experimental-strip-types --import ./scripts/ts-extensionless.mjs scripts/test-viaje-promo.mts
import assert from "node:assert/strict";
import { viajeFacts, viajeCopies, artAvailable, countdownLine, joinList, leadLine, pickupLine, VIAJE_ARTS } from "../lib/viajePromo.ts";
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
assert.equal(artAvailable("limite", open), false, "sin último día no hay arte de fecha límite");
assert.equal(artAvailable("nadie", open), true);

// temporada cerrada
const late = viajeFacts(S, new Date("2026-12-26T18:00:00Z"));
assert.equal(late.seasonOver, true);
assert.equal(artAvailable("limite", late), false);

// sin platos
const empty = viajeFacts({ ...S, items: S.items.map((i) => ({ ...i, active: false })) }, NOW);
assert.equal(empty.fromTray, 0);
assert.equal(empty.fromPortion, 0);
for (const a of VIAJE_ARTS) assert.equal(artAvailable(a.id, empty), false, `${a.id} sin platos`);

// ── Copys ──
const URL = "https://sano-pied.vercel.app/viaje-sano";
for (const a of VIAJE_ARTS) {
  const c = viajeCopies(a.id, f, URL);
  for (const k of ["feed", "story", "whatsapp"] as const) {
    assert.ok(c[k].length > 20, `${a.id}.${k} no está vacío`);
    assert.doesNotMatch(c[k], /\n{3,}/, `${a.id}.${k} sin líneas en blanco de más`);
    assert.doesNotMatch(c[k], /undefined|NaN|₡0\b/, `${a.id}.${k} sin datos rotos`);
  }
  assert.match(c.whatsapp, /https:\/\/sano-pied\.vercel\.app\/viaje-sano/, `${a.id}: WhatsApp lleva el enlace completo (vista previa)`);
  assert.match(c.feed, /sano-pied\.vercel\.app\/viaje-sano/, `${a.id}: el feed nombra el enlace`);
  assert.match(c.feed, /#ViajeSano/);
}
const nadie = viajeCopies("nadie", f, URL);
assert.match(nadie.feed, /ESTE VIAJE, NADIE COCINA/);
assert.match(nadie.feed, /Desde ₡3\.500 por persona por comida/);
assert.match(nadie.feed, /lasañas, pechugas rellenas y arroz chaufa/);
assert.match(nadie.feed, /retiros todos los días hasta el jueves 31 de diciembre/);
assert.match(nadie.feed, /de 8 a\. m\. a 12 md/);

const menu = viajeCopies("menu", f, URL);
assert.match(menu.feed, /• Lasaña de vegetales y salsa de tomate · ₡14\.000/);
assert.match(menu.feed, /• Pechugas cordon bleu · ₡20\.000/);
assert.match(menu.feed, /ARROZ CHAUFA/);
assert.match(menu.whatsapp, /• Arroz chaufa de pollo · ₡15\.000/);

const como = viajeCopies("como", f, URL);
assert.match(como.feed, /4 personas, 3 almuerzos y 3 cenas = 24 porciones = 6 bandejas, desde ₡84\.000/);

const lim = viajeCopies("limite", f, URL);
assert.match(lim.feed, /el último día para pedir es el jueves 24 de diciembre/);
assert.match(lim.whatsapp, /\*jueves 24 de diciembre\*/);
assert.match(lim.feed, /Quedan 19 días para pedir\./);
assert.match(lim.whatsapp, /quedan 19 días para pedir/);

// lo que el dueño todavía no confirmó no aparece en ningún copy
for (const a of VIAJE_ARTS) {
  const all = Object.values(viajeCopies(a.id, f, URL)).join("\n").toLowerCase();
  assert.doesNotMatch(all, /microondas|horno|dura|duran|vida útil|alérgen|congel/, `${a.id}: sin promesas pendientes`);
}

console.log("viaje-promo: todos los tests OK");
