// Tests de la numeración de pedidos (lib/numbering.ts): renumeración en cascada de Sano y contador propio de Bistro Social Club.
// Correr con: node --experimental-strip-types --import ./scripts/ts-extensionless.mjs scripts/test-numbering.mts
import assert from "node:assert/strict";
import { planRenumber, initialBscSeq } from "../lib/numbering.ts";
import type { Order } from "../lib/types.ts";

let t = 0;
const mk = (id: string, seq: number, kind?: Order["kind"]): Order =>
  ({ id, seq, kind, createdAt: new Date(Date.UTC(2026, 10, 1, 12, t++)).toISOString(), customerName: id } as unknown as Order);

// Sano y Bistro Social Club mezclados en el mismo contador (lo que pasó en noviembre)
const orders = [
  mk("SANO-223", 223),
  mk("SANO-224", 224, "viaje"),
  mk("SANO-225", 225, "bsc"),
  mk("SANO-226", 226, "bsc"),
  mk("SANO-227", 227),
  mk("SANO-228", 228, "bsc"),
  mk("SANO-229", 229),
];

// El dueño dice: el último pedido de Sano es el 310
const p = planRenumber(orders, "SANO-229", 310);
assert.ok(p.ok);
if (p.ok) {
  assert.deepEqual(p.sano.map((m) => `${m.from}>${m.to}`), ["SANO-223>SANO-307", "SANO-224>SANO-308", "SANO-227>SANO-309", "SANO-229>SANO-310"]);
  assert.deepEqual(p.bsc.map((m) => `${m.from}>${m.to}`), ["SANO-225>BSC-1", "SANO-226>BSC-2", "SANO-228>BSC-3"]);
  assert.equal(p.sanoSeq, 310, "el próximo pedido de Sano será el 311");
  assert.equal(p.bscSeq, 3);
  assert.equal(p.first, "SANO-307");
  assert.equal(p.last, "SANO-310");
  assert.equal(p.changed, 7);
  const ids = [...p.sano, ...p.bsc].map((m) => m.to);
  assert.equal(new Set(ids).size, ids.length, "sin números repetidos");
}

// Fijar uno del medio: los anteriores bajan y los siguientes suben, todos seguidos
const mid = planRenumber(orders, "SANO-227", 100);
assert.ok(mid.ok);
if (mid.ok) {
  assert.deepEqual(mid.sano.map((m) => m.to), ["SANO-98", "SANO-99", "SANO-100", "SANO-101"]);
  assert.equal(mid.sanoSeq, 101);
}

// Sin cambios: ya está todo seguido y sin BSC
const clean = [mk("SANO-10", 10), mk("SANO-11", 11)];
const same = planRenumber(clean, "SANO-11", 11);
assert.ok(same.ok && same.changed === 0);

// El orden se respeta por número (aunque un pedido se haya renumerado a mano antes)
const manual = [mk("SANO-500", 500), mk("SANO-222", 222)]; // el segundo llegó después, pero el dueño le puso 222
const m2 = planRenumber(manual, "SANO-500", 5);
assert.ok(m2.ok);
if (m2.ok) assert.deepEqual(m2.sano.map((m) => `${m.from}>${m.to}`), ["SANO-222>SANO-4", "SANO-500>SANO-5"]);

// Errores
assert.equal(planRenumber(orders, "SANO-999", 5).ok, false, "pedido inexistente");
assert.equal(planRenumber(orders, "SANO-225", 5).ok, false, "un pedido de Bistro Social Club no fija la numeración de Sano");
const low = planRenumber(orders, "SANO-229", 3);
assert.equal(low.ok, false, "hay 3 pedidos antes: el mínimo es 4");
if (!low.ok) assert.match(low.error, /más bajo posible es 4/);
assert.equal(planRenumber(orders, "SANO-223", 0).ok, false);

// Contador de Bistro Social Club: sigue después de lo que ya hay
assert.equal(initialBscSeq([]), 0);
assert.equal(initialBscSeq(orders), 3, "3 pedidos viejos con SANO-: el próximo es BSC-4");
assert.equal(initialBscSeq([mk("BSC-1", 1, "bsc"), mk("BSC-7", 7, "bsc")]), 7);

console.log("numbering: todos los tests OK");
