/**
 * Numeración de pedidos.
 *
 * - **Sano** (menú semanal, eventos privados y Viaje Sano) usa `SANO-<n>`.
 * - **Bistro Social Club** tiene su propio contador, `BSC-<n>`: sus pedidos nunca consumen números de Sano.
 *
 * `planRenumber` arma la «renumeración en cascada»: el dueño fija el número de un pedido de Sano y todos los demás
 * pedidos de Sano quedan seguidos, en el mismo orden en que estaban (antes y después de ese), sin los huecos que
 * dejaron los pedidos de Bistro Social Club. Los pedidos de Bistro Social Club pasan a `BSC-1…BSC-n` por orden de
 * llegada. Es lógica pura: el store la aplica de una vez.
 */
import type { Order } from "./types";

export const SANO_PREFIX = "SANO-";
export const BSC_PREFIX = "BSC-";

export const isBscOrder = (o: Pick<Order, "kind">) => o.kind === "bsc";

export interface RenumberMove {
  from: string;
  to: string;
  seq: number;
}

export type RenumberPlan =
  | {
      ok: true;
      /** Todos los pedidos con su número final (incluye los que no cambian). */
      sano: RenumberMove[];
      bsc: RenumberMove[];
      /** Cuántos cambian de número. */
      changed: number;
      /** Valor del contador de Sano después (el próximo pedido será este + 1). */
      sanoSeq: number;
      /** Valor del contador de Bistro Social Club después. */
      bscSeq: number;
      first: string;
      last: string;
    }
  | { ok: false; error: string };

/** Orden actual de los pedidos de Sano: por número y, si empatan, por fecha. */
function bySeq(a: Order, b: Order) {
  return a.seq - b.seq || a.createdAt.localeCompare(b.createdAt);
}
/** Bistro Social Club: por orden de llegada. */
function byArrival(a: Order, b: Order) {
  return a.createdAt.localeCompare(b.createdAt) || a.seq - b.seq;
}

export function planRenumber(orders: Order[], anchorId: string, anchorNumber: number): RenumberPlan {
  const n = Math.floor(anchorNumber);
  if (!Number.isFinite(n) || n < 1) return { ok: false, error: "El número debe ser mayor a 0." };
  const anchor = orders.find((o) => o.id === anchorId);
  if (!anchor) return { ok: false, error: "Pedido no encontrado." };
  if (isBscOrder(anchor)) return { ok: false, error: "Los pedidos de Bistro Social Club tienen su propia numeración (BSC)." };

  const sanoOrders = orders.filter((o) => !isBscOrder(o)).sort(bySeq);
  const idx = sanoOrders.findIndex((o) => o.id === anchorId);
  const base = n - idx;
  if (base < 1) {
    return { ok: false, error: `Con ${idx} pedidos antes de este, el número más bajo posible es ${idx + 1}.` };
  }
  const sano = sanoOrders.map((o, i) => ({ from: o.id, to: `${SANO_PREFIX}${base + i}`, seq: base + i }));
  const bsc = orders
    .filter(isBscOrder)
    .sort(byArrival)
    .map((o, i) => ({ from: o.id, to: `${BSC_PREFIX}${i + 1}`, seq: i + 1 }));
  const changed = [...sano, ...bsc].filter((m) => m.from !== m.to).length;
  return {
    ok: true,
    sano,
    bsc,
    changed,
    sanoSeq: base + sano.length - 1,
    bscSeq: bsc.length,
    first: sano[0].to,
    last: sano[sano.length - 1].to,
  };
}

/** Número inicial del contador de Bistro Social Club si todavía no existe: sigue después de lo que ya hay. */
export function initialBscSeq(orders: Order[]): number {
  const bsc = orders.filter(isBscOrder);
  const max = Math.max(0, ...bsc.filter((o) => o.id.startsWith(BSC_PREFIX)).map((o) => o.seq || 0));
  return Math.max(max, bsc.length);
}
