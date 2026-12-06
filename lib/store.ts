import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { Redis } from "@upstash/redis";
import type { Settings, MarketCategory, Order, OrderDishLine, OrderStatus, EventSettings, PublicStatus, ViajeSettings, BscSettings, BscPrep, BscPay } from "./types";
import { DEFAULT_SETTINGS, DEFAULT_MARKET, DEFAULT_EVENT, DEFAULT_VIAJE, DEFAULT_BSC } from "./defaults";
import { getNextWindow, getClientWindows, windowFromId, ORDERS_PAUSED_TITLE, ORDERS_PAUSED_MESSAGE } from "./windows";
import { priceForDishes, resolveExtraPrices } from "./pricing";
import type { TrackEvent } from "./track";
import { normalizeEmail } from "./contact";
import { topDishes } from "./favorites";
import { normalizeViaje, isRealDate, longDate, type ViajeOrderCheck } from "./viaje";
import { normalizeBsc, rollEdition, type BscOrderCheck } from "./bsc";
import { BSC_PREFIX, initialBscSeq, planRenumber, type RenumberPlan } from "./numbering";

const K = {
  settings: "sano:settings",
  market: "sano:market",
  orders: "sano:orders", // hash: id -> Order
  seq: "sano:orderseq", // contador de Sano (SANO-<n>): menú semanal, eventos y Viaje Sano
  bscSeq: "sano:bscseq", // contador propio de Bistro Social Club (BSC-<n>)
  kitchen: "sano:kitchen", // hash: windowId -> string[] (claves de ítems completados)
  event: "sano:event", // configuración del evento privado
  track: "sano:track", // hash: evento -> contador (pop-up de la tarjeta, aviso de menú)
  viaje: "sano:viaje", // configuración de Viaje Sano (estado, catálogo, packs, regalos)
  bsc: "sano:bsc", // configuración del evento Bistro Social Club (ventana, carta)
};

/** Clave estable del evento (agrupa sus pedidos) derivada del título. */
export function eventKeyFromTitle(title: string): string {
  const slug = (title || "evento")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `evt-${slug || "evento"}`;
}

// Piso del contador de órdenes: el próximo número real del negocio arranca en 223.
// El contador nunca baja de acá, así los IDs siguen la numeración real (SANO-223, 224…).
const ORDER_SEQ_FLOOR = 222;

// ── Backend selection ─────────────────────────────────────────
// Detecta las credenciales del store Redis (Upstash / Vercel KV) sin importar
// el nombre exacto que Vercel les haya puesto (con o sin prefijo). Prueba los
// nombres conocidos y, si no, escanea cualquier variable *REST_API_URL /
// *REDIS_REST_URL y su token de escritura.
function kvEnv() {
  const e = process.env;
  let url =
    e.KV_REST_API_URL ||
    e.UPSTASH_REDIS_REST_URL ||
    e.REDIS_REST_API_URL ||
    "";
  let token =
    e.KV_REST_API_TOKEN ||
    e.UPSTASH_REDIS_REST_TOKEN ||
    e.REDIS_REST_API_TOKEN ||
    "";

  if (!url) {
    const key = Object.keys(e).find(
      (k) => /(REST_API_URL|REDIS_REST_URL)$/i.test(k) && String(e[k]).startsWith("https://")
    );
    if (key) url = e[key] || "";
  }
  if (!token) {
    const key = Object.keys(e).find(
      (k) => /(REST_API_TOKEN|REDIS_REST_TOKEN)$/i.test(k) && !/READ_ONLY/i.test(k) && e[k]
    );
    if (key) token = e[key] || "";
  }
  return url && token ? { url, token } : null;
}

export function isPersistent(): boolean {
  return kvEnv() !== null;
}

let _redis: Redis | null = null;
function redis(): Redis {
  if (!_redis) {
    const env = kvEnv();
    if (!env) throw new Error("KV no configurado");
    _redis = new Redis({ url: env.url, token: env.token });
  }
  return _redis;
}

// ── Input from the client when creating an order ──────────────
export interface NewOrderInput {
  customerName: string;
  whatsapp?: string;
  email?: string;
  notes?: string;
  windowId?: string; // entrega elegida por el cliente (una de las ofrecidas)
  dishes: { name: string; qty: number; extraQty?: number }[];
  market: { category: string; name: string; qty: number }[];
}

/** Se lanza al crear un pedido cuando el sitio está pausado (ver `getClientWindows`). */
export class OrdersPausedError extends Error {
  constructor() {
    super(`${ORDERS_PAUSED_TITLE}. ${ORDERS_PAUSED_MESSAGE}`);
    this.name = "OrdersPausedError";
  }
}

// ── Public API ────────────────────────────────────────────────
export const store = {
  isPersistent,

  async getSettings(): Promise<Settings> {
    if (isPersistent()) {
      const s = (await redis().get<Settings>(K.settings)) || null;
      if (!s) {
        await redis().set(K.settings, DEFAULT_SETTINGS);
        return DEFAULT_SETTINGS;
      }
      return { ...DEFAULT_SETTINGS, ...s };
    }
    const db = await readFile();
    return db.settings;
  },

  async saveSettings(patch: Partial<Settings>): Promise<Settings> {
    const current = await this.getSettings();
    const next: Settings = { ...current, ...patch };
    if (isPersistent()) {
      await redis().set(K.settings, next);
    } else {
      const db = await readFile();
      db.settings = next;
      await writeFile(db);
    }
    return next;
  },

  async getMarket(): Promise<MarketCategory[]> {
    if (isPersistent()) {
      const m = (await redis().get<MarketCategory[]>(K.market)) || null;
      if (!m) {
        await redis().set(K.market, DEFAULT_MARKET);
        return DEFAULT_MARKET;
      }
      return m;
    }
    const db = await readFile();
    return db.market;
  },

  async saveMarket(market: MarketCategory[]): Promise<MarketCategory[]> {
    if (isPersistent()) {
      await redis().set(K.market, market);
    } else {
      const db = await readFile();
      db.market = market;
      await writeFile(db);
    }
    return market;
  },

  // ── Evento privado ──────────────────────────────────────────
  async getEvent(): Promise<EventSettings> {
    if (isPersistent()) {
      const e = (await redis().get<EventSettings>(K.event)) || null;
      if (!e) {
        await redis().set(K.event, DEFAULT_EVENT);
        return DEFAULT_EVENT;
      }
      return { ...DEFAULT_EVENT, ...e };
    }
    const db = await readFile();
    return db.event || DEFAULT_EVENT;
  },

  async saveEvent(patch: Partial<EventSettings>): Promise<EventSettings> {
    const current = await this.getEvent();
    const next: EventSettings = { ...current, ...patch };
    if (isPersistent()) {
      await redis().set(K.event, next);
    } else {
      const db = await readFile();
      db.event = next;
      await writeFile(db);
    }
    return next;
  },

  /**
   * Estado público del evento con la forma de `PublicStatus` (para reusar el
   * componente de pedido). Una sola ventana fija con la etiqueta del evento y
   * los cupos del evento. Los precios (basePrice/combos) son los globales.
   */
  async getEventStatus(): Promise<{ event: EventSettings; eventId: string; status: PublicStatus }> {
    const settings = await this.getSettings();
    const event = await this.getEvent();
    const eventId = eventKeyFromTitle(event.title);
    const orders = await this.listOrders();
    const confirmados = orders.filter((o) => o.status === "pagado" && o.eventId === eventId).length;
    const status: PublicStatus = {
      menu: event.menu,
      weekLabel: event.title,
      basePrice: settings.basePrice,
      combos: settings.combos,
      windows: [
        {
          id: eventId,
          // Sin cierre real: el evento no usa el countdown de la home.
          cutoffISO: new Date(Date.now() + 365 * 864e5).toISOString(),
          deliveryLabel: "",
          deliveryDateLabel: event.deliveryLabel,
          cuposTotales: event.cuposTotales,
          cuposDisponibles: Math.max(0, event.cuposTotales - confirmados),
        },
      ],
    };
    return { event, eventId, status };
  },

  // ── Viaje Sano ──────────────────────────────────────────────
  async getViaje(): Promise<ViajeSettings> {
    if (isPersistent()) {
      const v = (await redis().get<Partial<ViajeSettings>>(K.viaje)) || null;
      if (!v) return DEFAULT_VIAJE;
      return normalizeViaje(v, DEFAULT_VIAJE);
    }
    const db = await readFile();
    return db.viaje ? normalizeViaje(db.viaje, DEFAULT_VIAJE) : DEFAULT_VIAJE;
  },

  async saveViaje(patch: Partial<ViajeSettings>): Promise<ViajeSettings> {
    const current = await this.getViaje();
    const next = normalizeViaje({ ...current, ...patch }, DEFAULT_VIAJE);
    if (isPersistent()) {
      await redis().set(K.viaje, next);
    } else {
      const db = await readFile();
      db.viaje = next;
      await writeFile(db);
    }
    return next;
  },

  /** Crea un pedido de Viaje Sano ya validado (ver `checkViajeOrder`). Comparte la numeración SANO-<n>. */
  async createViajeOrder(c: Extract<ViajeOrderCheck, { ok: true }>): Promise<Order> {
    const seq = await this.nextSeq();
    const id = `SANO-${seq}`;
    const order: Order = {
      id,
      seq,
      createdAt: new Date().toISOString(),
      windowId: "viaje",
      windowLabel: `Viaje Sano · retiro ${longDate(c.pickupDate)}`,
      customerName: c.name.slice(0, 80),
      whatsapp: c.whatsapp,
      notes: c.notes,
      dishes: [],
      market: [],
      dishesQty: 0,
      dishesTotal: 0,
      marketTotal: 0,
      total: c.total,
      status: "pendiente",
      completed: false,
      kind: "viaje",
      pickupDate: c.pickupDate,
      pickupConfirmed: false,
      viaje: c.lines,
      ...(c.packId ? { viajePack: c.packId } : {}),
      ...(c.gift ? { viajeGift: c.gift.text } : {}),
    };
    if (isPersistent()) {
      await redis().hset(K.orders, { [id]: order });
    } else {
      const db = await readFile();
      db.orders[id] = order;
      await writeFile(db);
    }
    return order;
  },

  // ── Bistro Social Club (evento temporal) ────────────────────
  async getBsc(): Promise<BscSettings> {
    let current: BscSettings;
    if (isPersistent()) {
      const v = (await redis().get<Partial<BscSettings>>(K.bsc)) || null;
      current = v ? normalizeBsc(v, DEFAULT_BSC) : DEFAULT_BSC;
    } else {
      const db = await readFile();
      current = db.bsc ? normalizeBsc(db.bsc, DEFAULT_BSC) : DEFAULT_BSC;
    }
    // apertura semanal automática: si la ventana ya terminó (con margen), pasa a la del próximo jueves y se guarda
    const rolled = rollEdition(current, new Date());
    if (rolled !== current) {
      try {
        if (isPersistent()) await redis().set(K.bsc, rolled);
        else {
          const db = await readFile();
          db.bsc = rolled;
          await writeFile(db);
        }
      } catch {
        /* si no se pudo guardar, igual se devuelve la edición que corresponde (se vuelve a calcular en la próxima lectura) */
      }
    }
    return rolled;
  },

  async saveBsc(patch: Partial<BscSettings>): Promise<BscSettings> {
    const current = await this.getBsc();
    const next = normalizeBsc({ ...current, ...patch }, DEFAULT_BSC);
    if (isPersistent()) {
      await redis().set(K.bsc, next);
    } else {
      const db = await readFile();
      db.bsc = next;
      await writeFile(db);
    }
    return next;
  },

  /** Crea un pedido del evento ya validado (ver `checkBscOrder`). Tiene su propia numeración BSC-<n>: no consume números de Sano. */
  async createBscOrder(c: Extract<BscOrderCheck, { ok: true }>, meta: { edition: string; by: "cliente" | "staff" }): Promise<Order> {
    let seq = await this.nextBscSeq();
    let id = `${BSC_PREFIX}${seq}`;
    // por las dudas (contador borrado a mano): nunca pisar un pedido existente
    while (await this.getOrder(id)) {
      seq = await this.nextBscSeq();
      id = `${BSC_PREFIX}${seq}`;
    }
    const order: Order = {
      id,
      seq,
      createdAt: new Date().toISOString(),
      windowId: "bsc",
      windowLabel: "Bistro Social Club",
      customerName: c.name.slice(0, 80),
      whatsapp: c.whatsapp,
      notes: c.notes,
      dishes: [],
      market: [],
      dishesQty: 0,
      dishesTotal: 0,
      marketTotal: 0,
      total: c.total,
      status: "pendiente",
      completed: false,
      kind: "bsc",
      bsc: c.lines,
      bscPrep: "recibido",
      bscEdition: meta.edition,
      bscBy: meta.by,
      ...(c.combo ? { bscCombo: c.combo } : {}),
      ...(c.table ? { bscTable: c.table } : {}),
    };
    if (isPersistent()) {
      await redis().hset(K.orders, { [id]: order });
    } else {
      const db = await readFile();
      db.orders[id] = order;
      await writeFile(db);
    }
    return order;
  },

  /** Solo los pedidos del evento, el más reciente primero. */
  async listBscOrders(): Promise<Order[]> {
    return (await this.listAllOrders()).filter((o) => o.kind === "bsc");
  },

  /** Qué se muestra con los pedidos cerrados: el menú que cerró y los platos más pedidos (solo nombres). */
  async getClosedShowcase(menu: string[]): Promise<{ thisWeek: string[]; favorites: string[] }> {
    const orders = await this.listOrders();
    return { thisWeek: menu, favorites: topDishes(orders, menu) };
  },

  /**
   * Pedidos del ciclo semanal y de eventos privados. Los de Viaje Sano y los de Bistro Social Club NO vienen acá
   * a propósito: no tienen ventana, no usan cupos y no son platos del menú. Para ellos están `listViajeOrders`,
   * `listBscOrders` y `listAllOrders`.
   */
  async listOrders(): Promise<Order[]> {
    return (await this.listAllOrders()).filter((o) => o.kind !== "viaje" && o.kind !== "bsc");
  },

  /** Solo los pedidos de Viaje Sano, el más reciente primero. */
  async listViajeOrders(): Promise<Order[]> {
    return (await this.listAllOrders()).filter((o) => o.kind === "viaje");
  },

  /** Todos los pedidos, de cualquier tipo (para el ingreso del negocio). */
  async listAllOrders(): Promise<Order[]> {
    let orders: Order[];
    if (isPersistent()) {
      const all = (await redis().hgetall<Record<string, Order>>(K.orders)) || {};
      orders = Object.values(all);
    } else {
      const db = await readFile();
      orders = Object.values(db.orders);
    }
    return orders.sort((a, b) => b.seq - a.seq);
  },

  async getOrder(id: string): Promise<Order | null> {
    if (isPersistent()) {
      return (await redis().hget<Order>(K.orders, id)) || null;
    }
    const db = await readFile();
    return db.orders[id] || null;
  },

  async createOrder(input: NewOrderInput): Promise<Order> {
    const settings = await this.getSettings();
    const market = await this.getMarket();
    // Ventana del ciclo actual (atado al menú). Respeta la elegida por el cliente
    // si sigue abierta; si no (ej. pedido tardío), cae en la del ciclo actual.
    const offered = getClientWindows(settings.menuPublishedAt);
    // Pausado: cerraron todas las ventanas del menú y no se publicó uno nuevo.
    if (offered.length === 0) throw new OrdersPausedError();
    const win = offered.find((w) => w.id === input.windowId) || offered[0];

    // Dishes: only keep known menu items with qty > 0
    // "Proteína Extra": el precio lo fija el servidor; el cliente solo dice cuántas unidades.
    const extraPrices = resolveExtraPrices(settings);
    const dishes: OrderDishLine[] = (input.dishes || [])
      .filter((d) => d.qty > 0 && settings.menu.includes(d.name))
      .map((d) => {
        const qty = Math.floor(d.qty);
        const unit = extraPrices[d.name] || 0;
        const extraQty = unit > 0 ? Math.min(qty, Math.max(0, Math.floor(d.extraQty || 0))) : 0;
        return extraQty > 0 ? { name: d.name, qty, extraQty, extraUnit: unit } : { name: d.name, qty };
      });
    const dishesQty = dishes.reduce((s, d) => s + d.qty, 0);
    const dishesTotal = priceForDishes(dishesQty, settings.basePrice, settings.combos);
    const extrasTotal = dishes.reduce((s, d) => s + (d.extraQty || 0) * (d.extraUnit || 0), 0);

    // Market: resolve unit price from the catalog (server authoritative)
    const marketLines = [];
    for (const m of input.market || []) {
      if (!m.qty || m.qty <= 0) continue;
      const cat = market.find((c) => c.name === m.category);
      if (!cat || !cat.items.includes(m.name)) continue;
      const qty = Math.floor(m.qty);
      marketLines.push({
        category: cat.name,
        name: m.name,
        qty,
        unitPrice: cat.price,
        subtotal: qty * cat.price,
      });
    }
    const marketTotal = marketLines.reduce((s, l) => s + l.subtotal, 0);

    const seq = await this.nextSeq();
    const id = `SANO-${seq}`;
    const order: Order = {
      id,
      seq,
      createdAt: new Date().toISOString(),
      windowId: win.id,
      windowLabel: win.shortLabel,
      customerName: (input.customerName || "").slice(0, 80).trim() || "Cliente",
      whatsapp: (input.whatsapp || "").slice(0, 40).trim(),
      ...(normalizeEmail(input.email) ? { email: normalizeEmail(input.email) } : {}),
      notes: (input.notes || "").slice(0, 500).trim(),
      dishes,
      market: marketLines,
      dishesQty,
      dishesTotal,
      marketTotal,
      ...(extrasTotal > 0 ? { extrasTotal } : {}),
      total: dishesTotal + extrasTotal + marketTotal,
      status: "pendiente",
      completed: false,
    };

    if (isPersistent()) {
      await redis().hset(K.orders, { [id]: order });
    } else {
      const db = await readFile();
      db.orders[id] = order;
      await writeFile(db);
    }
    return order;
  },

  /**
   * Pedido de un evento privado. Mismo flujo/precios que un pedido normal
   * (reusa basePrice/combos globales), pero valida contra el menú del evento
   * y lo agrupa en la ventana fija del evento. Sin Sano Market.
   */
  async createEventOrder(input: NewOrderInput): Promise<Order> {
    const settings = await this.getSettings();
    const event = await this.getEvent();
    const eventId = eventKeyFromTitle(event.title);

    const dishes = (input.dishes || [])
      .filter((d) => d.qty > 0 && event.menu.includes(d.name))
      .map((d) => ({ name: d.name, qty: Math.floor(d.qty) }));
    const dishesQty = dishes.reduce((s, d) => s + d.qty, 0);
    const dishesTotal = priceForDishes(dishesQty, settings.basePrice, settings.combos);

    const seq = await this.nextSeq();
    const id = `SANO-${seq}`;
    const order: Order = {
      id,
      seq,
      createdAt: new Date().toISOString(),
      windowId: eventId,
      windowLabel: event.deliveryLabel,
      customerName: (input.customerName || "").slice(0, 80).trim() || "Cliente",
      whatsapp: (input.whatsapp || "").slice(0, 40).trim(),
      notes: (input.notes || "").slice(0, 500).trim(),
      dishes,
      market: [],
      dishesQty,
      dishesTotal,
      marketTotal: 0,
      total: dishesTotal,
      status: "pendiente",
      completed: false,
      eventId,
    };

    if (isPersistent()) {
      await redis().hset(K.orders, { [id]: order });
    } else {
      const db = await readFile();
      db.orders[id] = order;
      await writeFile(db);
    }
    return order;
  },

  async updateOrder(
    id: string,
    patch: { status?: OrderStatus; completed?: boolean; pickupDate?: string; pickupConfirmed?: boolean; pickupReminded?: boolean; bscPrep?: BscPrep; bscPay?: BscPay | null; bscPaidAt?: string | null }
  ): Promise<Order | null> {
    const order = await this.getOrder(id);
    if (!order) return null;
    if (patch.status === "pendiente" || patch.status === "pagado") order.status = patch.status;
    if (typeof patch.completed === "boolean") order.completed = patch.completed;
    if (order.kind === "bsc" && (patch.bscPrep === "recibido" || patch.bscPrep === "preparando" || patch.bscPrep === "entregado")) {
      order.bscPrep = patch.bscPrep;
    }
    if (order.kind === "bsc") {
      // cobro: método y hora; al reabrir la cuenta (null) se borran
      if (patch.bscPay === null) delete order.bscPay;
      else if (patch.bscPay === "efectivo" || patch.bscPay === "sinpe" || patch.bscPay === "tarjeta") order.bscPay = patch.bscPay;
      if (patch.bscPaidAt === null) delete order.bscPaidAt;
      else if (typeof patch.bscPaidAt === "string" && Number.isFinite(Date.parse(patch.bscPaidAt))) order.bscPaidAt = patch.bscPaidAt;
    }
    if (order.kind === "viaje") {
      if (isRealDate(patch.pickupDate) && patch.pickupDate !== order.pickupDate) {
        order.pickupDate = patch.pickupDate;
        delete order.pickupRemindedAt; // el recordatorio era para la fecha anterior
        order.windowLabel = `Viaje Sano · retiro ${longDate(patch.pickupDate)}`;
        order.pickupConfirmed = false; // cambió la fecha: hay que volver a confirmarla
      }
      if (typeof patch.pickupConfirmed === "boolean") order.pickupConfirmed = patch.pickupConfirmed;
      if (patch.pickupReminded === true) order.pickupRemindedAt = new Date().toISOString();
      else if (patch.pickupReminded === false) delete order.pickupRemindedAt;
    }
    if (isPersistent()) {
      await redis().hset(K.orders, { [id]: order });
    } else {
      const db = await readFile();
      db.orders[id] = order;
      await writeFile(db);
    }
    return order;
  },

  async deleteOrder(id: string): Promise<void> {
    if (isPersistent()) {
      await redis().hdel(K.orders, id);
    } else {
      const db = await readFile();
      delete db.orders[id];
      await writeFile(db);
    }
  },

  /**
   * Ítems del resumen de cocina completados en una ventana, como mapa
   * `clave -> cantidad completada`. Guardar la cantidad permite reabrir un
   * ítem cuando entran pedidos nuevos que la aumentan (trazabilidad de lo
   * que falta producir).
   */
  async getKitchenDone(windowId: string): Promise<Record<string, number>> {
    let raw: unknown;
    if (isPersistent()) {
      raw = await redis().hget(K.kitchen, windowId);
    } else {
      const db = await readFile();
      raw = db.kitchen?.[windowId];
    }
    return normalizeKitchen(raw);
  },

  /** Suma 1 a un contador de uso (solo eventos de la lista de `lib/track.ts`). */
  async trackEvent(name: TrackEvent): Promise<void> {
    if (isPersistent()) {
      await redis().hincrby(K.track, name, 1);
    } else {
      const db = await readFile();
      db.track = db.track || {};
      db.track[name] = (db.track[name] || 0) + 1;
      await writeFile(db);
    }
  },

  async getTrack(): Promise<Record<string, number>> {
    let raw: Record<string, unknown> | null | undefined;
    if (isPersistent()) raw = await redis().hgetall<Record<string, unknown>>(K.track);
    else raw = (await readFile()).track;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw || {})) out[k] = Number(v) || 0;
    return out;
  },

  /** Marca/desmarca un ítem; al marcar guarda la cantidad. Devuelve el mapa actualizado. */
  async setKitchenItemDone(
    windowId: string,
    key: string,
    done: boolean,
    qty: number
  ): Promise<Record<string, number>> {
    const current = await this.getKitchenDone(windowId);
    if (done) current[key] = Math.max(0, Math.floor(qty) || 0);
    else delete current[key];
    if (isPersistent()) {
      await redis().hset(K.kitchen, { [windowId]: current });
    } else {
      const db = await readFile();
      db.kitchen = db.kitchen || {};
      db.kitchen[windowId] = current;
      await writeFile(db);
    }
    return current;
  },

  async nextSeq(): Promise<number> {
    if (isPersistent()) {
      // Un contador nuevo arranca en el piso real del negocio. Si ya existe se respeta tal cual: puede haberlo fijado
      // el dueño con la renumeración en cascada.
      const cur = await redis().get<number>(K.seq);
      if (typeof cur !== "number" || cur < 1) {
        await redis().set(K.seq, ORDER_SEQ_FLOOR);
      }
      return await redis().incr(K.seq);
    }
    const db = await readFile();
    db.seq = (db.seq > 0 ? db.seq : ORDER_SEQ_FLOOR) + 1;
    await writeFile(db);
    return db.seq;
  },

  /** Contador de Bistro Social Club. Si todavía no existe, arranca después de los pedidos del evento que ya hay. */
  async nextBscSeq(): Promise<number> {
    if (isPersistent()) {
      const cur = await redis().get<number>(K.bscSeq);
      if (typeof cur !== "number") {
        await redis().set(K.bscSeq, initialBscSeq(await this.listAllOrders()), { nx: true });
      }
      return await redis().incr(K.bscSeq);
    }
    const db = await readFile();
    const base = typeof db.bscSeq === "number" ? db.bscSeq : initialBscSeq(Object.values(db.orders));
    db.bscSeq = base + 1;
    await writeFile(db);
    return db.bscSeq;
  },

  /**
   * Renumeración en cascada (ver `planRenumber`): el pedido `anchorId` pasa a `SANO-<number>`, el resto de Sano queda
   * seguido en el mismo orden y Bistro Social Club pasa a BSC-1…; los contadores siguen desde ahí.
   * Con `dryRun` solo devuelve el plan, sin tocar nada.
   */
  async renumberCascade(anchorId: string, number: number, dryRun = false): Promise<RenumberPlan> {
    const orders = await this.listAllOrders();
    const plan = planRenumber(orders, anchorId, number);
    if (!plan.ok || dryRun) return plan;
    const byId = new Map(orders.map((o) => [o.id, o]));
    const moves = [...plan.sano, ...plan.bsc].filter((m) => m.from !== m.to);
    const next: Record<string, Order> = {};
    for (const m of moves) {
      const o = byId.get(m.from);
      if (o) next[m.to] = { ...o, id: m.to, seq: m.seq };
    }
    // los que dejan de existir: ids viejos que ningún pedido vuelve a usar
    const gone = moves.map((m) => m.from).filter((id) => !(id in next));
    if (isPersistent()) {
      const tx = redis().multi();
      if (gone.length) tx.hdel(K.orders, ...gone);
      if (Object.keys(next).length) tx.hset(K.orders, next);
      tx.set(K.seq, plan.sanoSeq);
      tx.set(K.bscSeq, plan.bscSeq);
      await tx.exec();
    } else {
      const db = await readFile();
      for (const id of gone) delete db.orders[id];
      Object.assign(db.orders, next);
      db.seq = plan.sanoSeq;
      db.bscSeq = plan.bscSeq;
      await writeFile(db);
    }
    return plan;
  },

  /** Cambia el número de un pedido (renumerar). Devuelve el pedido con el nuevo ID. */
  async renumberOrder(oldId: string, newNumber: number): Promise<Order | null> {
    const order = await this.getOrder(oldId);
    if (!order) return null;
    const seq = Math.max(1, Math.floor(newNumber));
    const newId = `SANO-${seq}`;
    if (newId !== oldId && (await this.getOrder(newId))) {
      throw new Error(`Ya existe un pedido ${newId}`);
    }
    order.id = newId;
    order.seq = seq;
    if (isPersistent()) {
      if (newId !== oldId) await redis().hdel(K.orders, oldId);
      await redis().hset(K.orders, { [newId]: order });
    } else {
      const db = await readFile();
      if (newId !== oldId) delete db.orders[oldId];
      db.orders[newId] = order;
      await writeFile(db);
    }
    return order;
  },

  /** Cambia la ventana (fecha de entrega) de un pedido. */
  async setOrderWindow(id: string, windowId: string): Promise<Order | null> {
    const order = await this.getOrder(id);
    if (!order) return null;
    const win = windowFromId(windowId);
    if (!win) throw new Error("Ventana de entrega inválida");
    order.windowId = win.id;
    order.windowLabel = win.shortLabel;
    if (isPersistent()) {
      await redis().hset(K.orders, { [id]: order });
    } else {
      const db = await readFile();
      db.orders[id] = order;
      await writeFile(db);
    }
    return order;
  },

  /** Cupos disponibles = totales − pedidos confirmados (pagados) de la ventana activa. */
  async computeCupos(): Promise<{ totales: number; disponibles: number; confirmados: number }> {
    return this.computeCuposFor(getNextWindow().id);
  },

  /** Cupos de una ventana específica. */
  async computeCuposFor(
    windowId: string
  ): Promise<{ totales: number; disponibles: number; confirmados: number }> {
    const settings = await this.getSettings();
    const orders = await this.listOrders();
    const confirmados = orders.filter(
      (o) => o.status === "pagado" && o.windowId === windowId
    ).length;
    const totales = settings.cuposTotales;
    return {
      totales,
      confirmados,
      disponibles: Math.max(0, totales - confirmados),
    };
  },
};

// ── File backend (solo desarrollo local / fallback) ───────────
/**
 * Normaliza el valor guardado del checklist de cocina a `clave -> cantidad`.
 * Tolera el formato viejo (array de claves completadas) tratándolo como
 * "completado sin límite de cantidad".
 */
function normalizeKitchen(raw: unknown): Record<string, number> {
  if (!raw) return {};
  if (Array.isArray(raw)) {
    const out: Record<string, number> = {};
    for (const k of raw) if (typeof k === "string") out[k] = Number.MAX_SAFE_INTEGER;
    return out;
  }
  if (typeof raw === "object") {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const n = Number(v);
      if (Number.isFinite(n)) out[k] = n;
    }
    return out;
  }
  return {};
}

interface DbFile {
  settings: Settings;
  market: MarketCategory[];
  orders: Record<string, Order>;
  seq: number;
  bscSeq?: number;
  kitchen?: Record<string, Record<string, number>>;
  event?: EventSettings;
  track?: Record<string, number>;
  viaje?: ViajeSettings;
  bsc?: BscSettings;
}

function dataFile(): string {
  const base = process.env.VERCEL ? path.join(os.tmpdir(), "sano-data") : path.join(process.cwd(), ".data");
  return path.join(base, "db.json");
}

let _writeChain: Promise<void> = Promise.resolve();

async function readFile(): Promise<DbFile> {
  try {
    const raw = await fs.readFile(dataFile(), "utf8");
    const parsed = JSON.parse(raw) as Partial<DbFile>;
    return {
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
      market: parsed.market || DEFAULT_MARKET,
      orders: parsed.orders || {},
      seq: parsed.seq || 0,
      ...(typeof parsed.bscSeq === "number" ? { bscSeq: parsed.bscSeq } : {}),
      kitchen: parsed.kitchen || {},
      track: parsed.track || {},
      event: parsed.event ? { ...DEFAULT_EVENT, ...parsed.event } : DEFAULT_EVENT,
      viaje: parsed.viaje ? normalizeViaje(parsed.viaje, DEFAULT_VIAJE) : DEFAULT_VIAJE,
      bsc: parsed.bsc ? normalizeBsc(parsed.bsc, DEFAULT_BSC) : DEFAULT_BSC,
    };
  } catch {
    return { settings: DEFAULT_SETTINGS, market: DEFAULT_MARKET, orders: {}, seq: 0, kitchen: {}, event: DEFAULT_EVENT, viaje: DEFAULT_VIAJE, bsc: DEFAULT_BSC };
  }
}

async function writeFile(db: DbFile): Promise<void> {
  _writeChain = _writeChain.then(async () => {
    try {
      const file = dataFile();
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify(db, null, 2), "utf8");
    } catch (e) {
      // en Vercel sin KV el filesystem es efímero/solo lectura; no rompemos la request
      console.warn("No se pudo escribir el almacén local:", (e as Error).message);
    }
  });
  return _writeChain;
}
