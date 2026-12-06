"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Order } from "@/lib/types";
import { crc } from "@/lib/format";
import { PROTEIN_EXTRA_LABEL } from "@/lib/pricing";
import type { WinOpt } from "./WindowTabs";
import { DaySelect, type DayOpt } from "./DaySelect";

interface Data {
  orders: Order[];
  cuposTotales: number;
  cycleWindows: WinOpt[];   // entregas del ciclo actual (viernes + lunes)
  deliveryWindows: WinOpt[]; // rango de viernes/lunes para reasignar un pedido
  event: { label: string; cuposTotales: number } | null; // pestaña del evento privado
}

const shortWinLabel = (label: string) => label.replace(/^Entrega\s+/i, "");

/** Teléfono del cliente en formato wa.me. Un número tico de 8 dígitos lleva 506 adelante. */
function waNumber(raw: string | undefined): string {
  const d = (raw || "").replace(/\D/g, "");
  if (d.length === 8) return `506${d}`;
  return d.length >= 10 ? d : "";
}

/** Link de WhatsApp con el recordatorio de pago ya escrito. */
function reminderLink(o: Order): string {
  const num = waNumber(o.whatsapp);
  if (!num) return "";
  const first = (o.customerName || "").trim().split(/\s+/)[0] || "";
  const msg = [
    `¡Hola ${first}! Te escribimos de SANO.`,
    `Tu pedido ${o.id} (${shortWinLabel(o.windowLabel)}) quedó reservado por ${crc(o.total)}.`,
    `Nos falta confirmar el pago para dejarlo listo — lo coordinamos por acá cuando puedas. ¡Gracias!`,
  ].join("\n");
  return `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("es-CR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

function itemsSummary(o: Order): string {
  const parts = o.dishes.map(
    (d) => `${d.qty}× ${d.name}${d.extraQty ? ` (💪 ${d.extraQty} ${PROTEIN_EXTRA_LABEL})` : ""}`
  );
  o.market.forEach((m) => parts.push(`${m.qty}× ${m.name}`));
  return parts.join(" · ");
}

export function OrdersView({ initial }: { initial: Data }) {
  const [orders, setOrders] = useState<Order[]>(initial.orders);
  const [busyId, setBusyId] = useState<string>("");
  const [selTab, setSelTab] = useState<string>(
    initial.cycleWindows[0]?.id || (initial.event ? "event" : "hist")
  );

  const cuposTotales = initial.cuposTotales;
  const evt = initial.event;
  const cycleIds = useMemo(() => new Set(initial.cycleWindows.map((w) => w.id)), [initial.cycleWindows]);

  const refetch = useCallback(async () => {
    try {
      const r = await fetch("/api/orders", { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json();
      if (Array.isArray(d.orders)) setOrders(d.orders);
    } catch {
      /* silencioso */
    }
  }, []);
  useEffect(() => {
    const id = setInterval(refetch, 15000);
    return () => clearInterval(id);
  }, [refetch]);

  async function patchOrder(o: Order, patch: { status?: Order["status"]; completed?: boolean }) {
    setBusyId(o.id);
    try {
      const r = await fetch(`/api/orders/${o.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const d = await r.json();
      if (r.ok) setOrders((prev) => prev.map((x) => (x.id === o.id ? d.order : x)));
    } finally {
      setBusyId("");
    }
  }
  const togglePaid = (o: Order) =>
    patchOrder(o, { status: o.status === "pagado" ? "pendiente" : "pagado" });
  const toggleCompleted = (o: Order) => patchOrder(o, { completed: !o.completed });

  async function changeWindow(o: Order, windowId: string) {
    if (windowId === o.windowId) return;
    setBusyId(o.id);
    try {
      const r = await fetch(`/api/orders/${o.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ window: windowId }),
      });
      const d = await r.json();
      if (r.ok) refetch();
      else alert(d.error || "No se pudo cambiar la entrega.");
    } finally {
      setBusyId("");
    }
  }

  async function renumberOrder(o: Order) {
    const input = window.prompt(
      `Nuevo número de orden para ${o.customerName} (actual: ${o.seq}).\nSe usa para alinear con la numeración real del sistema.\nDespués podés aplicarlo en cascada a todos los pedidos de Sano.`,
      String(o.seq)
    );
    if (input == null) return;
    const n = parseInt(input.trim(), 10);
    if (!Number.isFinite(n) || n < 1) {
      alert("Ingresá un número válido (mayor a 0).");
      return;
    }
    setBusyId(o.id);
    try {
      // 1) ¿En cascada? Primero se muestra qué cambiaría, sin tocar nada.
      const post = (dryRun: boolean) =>
        fetch("/api/orders/renumber", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ anchorId: o.id, number: n, dryRun }),
        });
      const pr = await post(true);
      const plan = await pr.json();
      if (pr.ok && plan.changed > 0) {
        const lines = [
          "Renumerar en cascada:",
          "",
          `• ${o.id} (${o.customerName}) pasa a SANO-${n}.`,
          `• Los ${plan.sano.count} pedidos de Sano (menú, eventos y Viaje Sano) quedan seguidos, del ${plan.sano.first} al ${plan.sano.last}, en el mismo orden (${plan.sano.moved} cambian de número).`,
          plan.bsc.count
            ? plan.bsc.moved
              ? `• Los ${plan.bsc.count} pedidos de Bistro Social Club pasan a su propia numeración: BSC-1 a BSC-${plan.bsc.count}.`
              : `• Los ${plan.bsc.count} pedidos de Bistro Social Club ya tienen su propia numeración (BSC) y no cambian.`
            : "",
          `• El próximo pedido de Sano será ${plan.sano.next}.`,
          "",
          "Los mensajes de WhatsApp que ya se enviaron conservan el número viejo.",
          "",
          "Aceptar = renumerar en cascada · Cancelar = otras opciones",
        ].filter((l, i, arr) => l !== "" || arr[i - 1] !== "");
        if (confirm(lines.join("\n"))) {
          const ar = await post(false);
          const d = await ar.json();
          if (ar.ok) refetch();
          else alert(d.error || "No se pudo renumerar.");
          return;
        }
      } else if (!pr.ok) {
        alert(plan.error || "No se pudo calcular la renumeración.");
        return;
      }
      // 2) Solo este pedido (como antes).
      if (n === o.seq) return;
      if (plan?.changed > 0 && !confirm(`¿Cambiar solo ${o.id} a SANO-${n}, sin tocar los demás?`)) return;
      const r = await fetch(`/api/orders/${o.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ renumber: n }),
      });
      const d = await r.json();
      if (r.ok) refetch();
      else alert(d.error || "No se pudo renumerar el pedido.");
    } finally {
      setBusyId("");
    }
  }

  async function removeOrder(o: Order) {
    if (!confirm(`¿Eliminar el pedido ${o.id} de ${o.customerName}?\nEsta acción no se puede deshacer.`)) return;
    setBusyId(o.id);
    try {
      const r = await fetch(`/api/orders/${o.id}`, { method: "DELETE" });
      if (r.ok) {
        setOrders((prev) => prev.filter((x) => x.id !== o.id));
        refetch();
      }
    } finally {
      setBusyId("");
    }
  }

  // Opciones de entrega para un pedido: el rango de viernes/lunes + su ventana actual.
  const winOptionsFor = (o: Order): WinOpt[] => {
    const m = new Map<string, string>();
    m.set(o.windowId, o.windowLabel);
    for (const w of initial.deliveryWindows) m.set(w.id, w.label);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([id, label]) => ({ id, label }));
  };

  const isHist = selTab === "hist";
  const isEventTab = selTab === "event";
  const scoped = useMemo(() => {
    if (isEventTab) return orders.filter((o) => o.eventId);
    if (isHist) return orders.filter((o) => !cycleIds.has(o.windowId) && !o.eventId);
    return orders.filter((o) => o.windowId === selTab && !o.eventId);
  }, [orders, isHist, isEventTab, selTab, cycleIds]);
  const histPending = useMemo(
    () => orders.filter((o) => !cycleIds.has(o.windowId) && !o.eventId && !o.completed).length,
    [orders, cycleIds]
  );
  const eventPending = useMemo(
    () => orders.filter((o) => o.eventId && !o.completed).length,
    [orders]
  );

  const dayOptions = useMemo<DayOpt[]>(() => {
    const opts: DayOpt[] = initial.cycleWindows.map((w) => ({ id: w.id, label: shortWinLabel(w.label) }));
    if (evt) opts.push({ id: "event", label: `★ ${evt.label}`, badge: eventPending });
    opts.push({ id: "hist", label: "Histórico", badge: histPending });
    return opts;
  }, [initial.cycleWindows, evt, eventPending, histPending]);

  const stats = useMemo(() => {
    const paid = scoped.filter((o) => o.status === "pagado");
    const total = isEventTab ? (evt?.cuposTotales ?? 0) : cuposTotales;
    return {
      pedidos: scoped.length,
      confirmados: paid.length,
      revenue: paid.reduce((s, o) => s + o.total, 0),
      disponibles: isHist ? null : Math.max(0, total - paid.length),
      total,
    };
  }, [scoped, isHist, isEventTab, cuposTotales, evt]);

  const tabLabel = isHist
    ? "Histórico"
    : isEventTab
    ? "Evento"
    : shortWinLabel(initial.cycleWindows.find((w) => w.id === selTab)?.label || "");

  return (
    <>
      <div className="wtabs">
        <DaySelect options={dayOptions} value={selTab} onChange={setSelTab} />
      </div>

      <div className="astat">
        <div className="box">
          <div className="k">Pedidos · {tabLabel}</div>
          <div className="v">{stats.pedidos}</div>
        </div>
        <div className="box">
          <div className="k">Confirmados</div>
          <div className="v">{stats.confirmados}</div>
        </div>
        <div className="box accent">
          <div className="k">Cupos disponibles</div>
          <div className="v">{stats.disponibles === null ? "—" : `${stats.disponibles} / ${stats.total}`}</div>
        </div>
        <div className="box">
          <div className="k">Ingreso confirmado</div>
          <div className="v tnum">{crc(stats.revenue)}</div>
        </div>
      </div>

      {scoped.length === 0 ? (
        <div className="otable">
          <div className="empty" style={{ padding: 20 }}>
            {isHist ? "No hay pedidos en el histórico." : "No hay pedidos en esta entrega."}
          </div>
        </div>
      ) : (
        <div className="otable">
          <div className="orow head">
            <span>N°</span>
            <span>Cliente</span>
            <span>Pedido</span>
            <span>Total</span>
            <span>Estado</span>
          </div>
          {scoped.map((o) => (
            <div className={`orow${o.completed ? " done" : ""}`} key={o.id}>
              <button
                className="ono ono-btn"
                onClick={() => renumberOrder(o)}
                disabled={busyId === o.id}
                title="Editar número de orden"
              >
                {o.id}
              </button>
              <span className="oname">
                {o.customerName}
                <small>
                  {o.whatsapp ? o.whatsapp + " · " : ""}
                  {o.email ? o.email + " · " : ""}
                  {fmtDate(o.createdAt)}
                </small>
                {o.eventId ? (
                  <span className="wsel-static">★ {shortWinLabel(o.windowLabel)}</span>
                ) : (
                  <select
                    className="wsel"
                    value={o.windowId}
                    onChange={(e) => changeWindow(o, e.target.value)}
                    disabled={busyId === o.id}
                    aria-label={`Día de entrega de ${o.id}`}
                    title="Cambiar día de entrega"
                  >
                    {winOptionsFor(o).map((w) => (
                      <option key={w.id} value={w.id}>{shortWinLabel(w.label)}</option>
                    ))}
                  </select>
                )}
              </span>
              <span className="oitems">
                {itemsSummary(o)}
                {o.notes ? ` — 📝 ${o.notes}` : ""}
              </span>
              <span className="ototal tnum">{crc(o.total)}</span>
              <span className="oact" style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
                <span className={`pill ${o.completed ? "done" : o.status === "pagado" ? "paid" : "pend"}`}>
                  {o.completed ? "Completado" : o.status === "pagado" ? "Pagado" : "Pendiente"}
                </span>
                {o.status !== "pagado" && !!waNumber(o.whatsapp) && (
                  <a
                    className="obtn remind"
                    href={reminderLink(o)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Recordar el pago por WhatsApp a ${o.whatsapp}`}
                  >
                    Recordar pago
                  </a>
                )}
                <button className={`obtn ${o.status === "pagado" ? "paid" : ""}`} onClick={() => togglePaid(o)} disabled={busyId === o.id}>
                  {busyId === o.id ? "…" : o.status === "pagado" ? "Deshacer pago" : "Marcar pagado"}
                </button>
                <button className="obtn" onClick={() => toggleCompleted(o)} disabled={busyId === o.id}>
                  {o.completed ? "Reabrir" : "Completar"}
                </button>
                <button className="obtn danger" onClick={() => removeOrder(o)} disabled={busyId === o.id} title="Eliminar pedido" aria-label="Eliminar pedido">
                  ✕
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      <p className="wa-note" style={{ textAlign: "left", marginTop: 12 }}>
        Ves las entregas del <b>viernes</b> y <b>lunes</b> de esta semana; el resto queda en <b>Histórico</b>. Al
        marcar <b>pagado</b> se descuenta 1 cupo del contador del cliente. Tocá el <b>N°</b> para ajustar la
        numeración, o el <b>día de entrega</b> para mover un pedido. Se actualiza solo cada 15 s.
      </p>
    </>
  );
}
