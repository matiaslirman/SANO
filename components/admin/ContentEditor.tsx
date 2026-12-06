"use client";

import { useState, useRef, useMemo } from "react";
import type { Settings, MarketCategory, ComboTier, EventSettings, MonthlyIncome, HeroPillMode } from "@/lib/types";
import { crc } from "@/lib/format";
import { MenuArt, type ArtFormat } from "@/components/MenuArt";
import { normalizeDish, sameDish } from "@/lib/dishes";

function Saved({ show }: { show: boolean }) {
  if (!show) return null;
  return <span className="saved-msg">✓ Guardado</span>;
}

export function ContentEditor({
  initialSettings,
  initialMarket,
  initialEvent,
  defaultDateA,
  defaultDateB,
  dishHistory,
  children,
}: {
  initialSettings: Settings;
  initialMarket: MarketCategory[];
  initialEvent: EventSettings;
  defaultDateA: string;
  defaultDateB: string;
  dishHistory: string[];
  /** Secciones extra (p. ej. Viaje Sano) que se muestran después del Evento privado. */
  children?: React.ReactNode;
}) {
  // ── Menú ──
  const [menu, setMenu] = useState<string[]>(initialSettings.menu);
  const [weekLabel, setWeekLabel] = useState(initialSettings.weekLabel);
  const [savedMenu, setSavedMenu] = useState(false);
  const [busyMenu, setBusyMenu] = useState(false);

  // ── Artes del menú (Instagram) ──
  const [dateA, setDateA] = useState(defaultDateA);
  const [dateB, setDateB] = useState(defaultDateB);
  const [busyArt, setBusyArt] = useState<ArtFormat | null>(null);
  const postRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLDivElement>(null);
  // Platos limpios para el arte (sin vacíos), en vivo según lo que se está editando arriba.
  const artDishes = menu.map((m) => m.trim()).filter(Boolean);

  async function downloadArt(format: ArtFormat) {
    const node = format === "post" ? postRef.current : storyRef.current;
    if (!node) return;
    setBusyArt(format);
    try {
      // html-to-image es solo de navegador: se importa en el click para no cargarlo de más.
      const { toPng } = await import("html-to-image");
      const dataUrl = await toPng(node, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `sano-menu-${format === "post" ? "feed" : "story"}.png`;
      a.click();
    } catch {
      alert("No se pudo generar el arte. Probá de nuevo.");
    } finally {
      setBusyArt(null);
    }
  }

  // ── Historial de platos (para volver a incluirlos sin armar todo de cero) ──
  // Platos de semanas anteriores (datos reales, sin eventos). Se ocultan los que ya están en el menú en vivo.
  const suggestions = dishHistory.filter(
    (h) => !menu.some((m) => m.trim() && sameDish(normalizeDish(m), normalizeDish(h)))
  );
  function addDishFromHistory(name: string) {
    setMenu((m) => [...m, name]);
    setMenuExtra((x) => [...x, ""]);
  }

  // ── Copys para Instagram (para copiar y pegar) ──
  const [copied, setCopied] = useState<"feed" | "story" | null>(null);
  const dateLine = dateA && dateB ? `${dateA} / ${dateB}` : dateA || dateB;
  const feedCopy = useMemo(() => {
    const list = menu.map((m) => m.trim()).filter(Boolean).map((d, i) => `${i + 1}. ${d}`).join("\n");
    const lines = [
      "🍽️ MENÚ DE LA CHEF · Platos listos",
      dateLine ? `📅 Pedí ahora · entrega ${dateLine}` : "📅 Pedí ahora",
      "",
      "Esta semana:",
      list,
      "",
      "Platos de chef listos para retirar 🔥 Elegí los tuyos y coordinás todo por WhatsApp en un minuto 📲",
      "👉 Pedí en el link de la bio",
      "Cocina de 22 Bistro · Ciudad Colón 🇨🇷",
      "",
      "#SanoBy22Bistro #22Bistro #CiudadColón #PlatosListos #ComidaDeChef #MealPrep #ComidaSana #CostaRica",
    ];
    return lines.join("\n");
  }, [menu, dateLine]);
  const storyCopy = useMemo(() => {
    const lines = ["🍽️ Menú de la semana · Platos listos"];
    if (dateLine) lines.push(`📅 Entrega ${dateLine}`);
    lines.push("", "Elegí tus platos y pedí por WhatsApp 📲", "👉 Deslizá para pedir");
    return lines.join("\n");
  }, [dateLine]);

  async function copyText(text: string, which: "feed" | "story") {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      document.body.removeChild(ta);
    }
    setCopied(which);
    setTimeout(() => setCopied((c) => (c === which ? null : c)), 1600);
  }

  // ── Contador del hero ──
  const [heroMode, setHeroMode] = useState<HeroPillMode>(initialSettings.heroPillMode ?? "auto");
  const [heroHours, setHeroHours] = useState<number>(initialSettings.heroPillHours ?? 2);
  const [savedHero, setSavedHero] = useState(false);
  const [busyHero, setBusyHero] = useState(false);

  // ── Proteína Extra ──
  const [extraPrice, setExtraPrice] = useState<number>(initialSettings.proteinExtraPrice || 0);
  // precio propio por plato, en paralelo a `menu` ("" = usa el general, "0" = ese plato no lo ofrece)
  const [menuExtra, setMenuExtra] = useState<string[]>(
    initialSettings.menu.map((d) => {
      const v = initialSettings.proteinExtraByDish?.[d];
      return typeof v === "number" ? String(v) : "";
    })
  );
  const [savedExtra, setSavedExtra] = useState(false);
  const [busyExtra, setBusyExtra] = useState(false);

  // ── Cupos ──
  const [cupos, setCupos] = useState(initialSettings.cuposTotales);
  const [savedCupos, setSavedCupos] = useState(false);
  const [busyCupos, setBusyCupos] = useState(false);

  // ── Precios ──
  const [basePrice, setBasePrice] = useState(initialSettings.basePrice);
  const [combos, setCombos] = useState<ComboTier[]>(initialSettings.combos);
  const [savedPrice, setSavedPrice] = useState(false);
  const [busyPrice, setBusyPrice] = useState(false);

  // ── Market ──
  const [market, setMarket] = useState<MarketCategory[]>(initialMarket);
  const [savedMarket, setSavedMarket] = useState(false);
  const [busyMarket, setBusyMarket] = useState(false);

  // ── Evento privado ──
  const [ev, setEv] = useState<EventSettings>(initialEvent);
  const [savedEvent, setSavedEvent] = useState(false);
  const [busyEvent, setBusyEvent] = useState(false);

  // ── Ingreso histórico ──
  const [hist, setHist] = useState<MonthlyIncome[]>(initialSettings.history || []);
  const [savedHist, setSavedHist] = useState(false);
  const [busyHist, setBusyHist] = useState(false);
  const histTotal = hist.reduce((s, h) => s + (h.amount || 0), 0);
  const setEvField = <K extends keyof EventSettings>(k: K, v: EventSettings[K]) =>
    setEv((e) => ({ ...e, [k]: v }));

  async function patchSettings(body: Partial<Settings>) {
    const r = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error("No se pudo guardar");
    return (await r.json()).settings as Settings;
  }
  const flash = (set: (b: boolean) => void) => {
    set(true);
    setTimeout(() => set(false), 1800);
  };

  async function saveMenu() {
    setBusyMenu(true);
    try {
      const byDish: Record<string, number> = {};
      menu.forEach((m, i) => {
        const name = m.trim();
        const raw = (menuExtra[i] ?? "").trim();
        if (name && raw !== "" && Number.isFinite(Number(raw)) && Number(raw) >= 0) byDish[name] = Math.floor(Number(raw));
      });
      await patchSettings({
        menu: menu.map((m) => m.trim()).filter(Boolean),
        weekLabel,
        proteinExtraByDish: byDish,
      });
      flash(setSavedMenu);
    } finally {
      setBusyMenu(false);
    }
  }
  async function saveHero() {
    setBusyHero(true);
    try {
      await patchSettings({ heroPillMode: heroMode, heroPillHours: Math.min(72, Math.max(1, Math.floor(heroHours || 2))) });
      flash(setSavedHero);
    } finally {
      setBusyHero(false);
    }
  }
  async function saveExtra() {
    setBusyExtra(true);
    try {
      await patchSettings({ proteinExtraPrice: Math.max(0, Math.floor(extraPrice || 0)) });
      flash(setSavedExtra);
    } finally {
      setBusyExtra(false);
    }
  }
  async function saveHist() {
    setBusyHist(true);
    try {
      const clean = hist
        .map((h) => ({
          month: h.month.trim(),
          label: (h.label || h.month).trim(),
          amount: Math.max(0, Math.floor(h.amount || 0)),
        }))
        .filter((h) => /^\d{4}-\d{2}$/.test(h.month))
        .sort((a, b) => a.month.localeCompare(b.month));
      const s = await patchSettings({ history: clean });
      setHist(s.history || clean);
      flash(setSavedHist);
    } finally {
      setBusyHist(false);
    }
  }
  async function saveCupos() {
    setBusyCupos(true);
    try {
      await patchSettings({ cuposTotales: cupos });
      flash(setSavedCupos);
    } finally {
      setBusyCupos(false);
    }
  }
  async function savePrice() {
    setBusyPrice(true);
    try {
      await patchSettings({ basePrice, combos: [...combos].sort((a, b) => a.min - b.min) });
      flash(setSavedPrice);
    } finally {
      setBusyPrice(false);
    }
  }
  async function saveMarket() {
    setBusyMarket(true);
    try {
      const r = await fetch("/api/market", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ market }),
      });
      if (!r.ok) throw new Error("No se pudo guardar");
      flash(setSavedMarket);
    } finally {
      setBusyMarket(false);
    }
  }
  async function saveEvent() {
    setBusyEvent(true);
    try {
      const r = await fetch("/api/evento", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          active: ev.active,
          title: ev.title.trim(),
          subtitle: ev.subtitle.trim(),
          code: ev.code.trim(),
          deliveryLabel: ev.deliveryLabel.trim(),
          cuposTotales: ev.cuposTotales,
          menu: ev.menu.map((m) => m.trim()).filter(Boolean),
        }),
      });
      if (!r.ok) throw new Error("No se pudo guardar");
      const saved = (await r.json()).event as EventSettings;
      setEv(saved);
      flash(setSavedEvent);
    } finally {
      setBusyEvent(false);
    }
  }

  return (
    <>
      {/* MENÚ */}
      <div className="editcard">
        <h3>Menú de la semana</h3>
        <div className="sub">
          Editá los platos de la semana. <b>Al guardar se abre una nueva semana de entregas</b> (viernes + lunes):
          los pedidos nuevos entran a ese ciclo y las entregas anteriores pasan al Histórico de Pedidos.
        </div>
        <div className="field" style={{ marginTop: 0, marginBottom: 14 }}>
          <label>Etiqueta de la semana</label>
          <input value={weekLabel} onChange={(e) => setWeekLabel(e.target.value)} placeholder="Ej: Semana del 15 al 21 sep" />
        </div>
        <div className="edit-list">
          {menu.map((dish, i) => (
            <div className="er" key={i}>
              <span className="n">{i + 1}</span>
              <input
                value={dish}
                onChange={(e) => setMenu((m) => m.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <input
                className="er-extra"
                type="number"
                min={0}
                inputMode="numeric"
                value={menuExtra[i] ?? ""}
                onChange={(e) => setMenuExtra((x) => x.map((v, j) => (j === i ? e.target.value : v)))}
                placeholder={extraPrice > 0 ? `₡${extraPrice}` : "Extra ₡"}
                title="Precio de Proteína Extra para este plato. Vacío = precio general; 0 = este plato no la ofrece."
                aria-label={`Precio de Proteína Extra para ${dish || "este plato"}`}
              />
              <button
                className="obtn"
                onClick={() => {
                  setMenu((m) => m.filter((_, j) => j !== i));
                  setMenuExtra((x) => x.filter((_, j) => j !== i));
                }}
              >
                Quitar
              </button>
            </div>
          ))}
        </div>
        <div className="sub" style={{ marginTop: 10, marginBottom: 0 }}>
          La columna de la derecha es el precio de <b>Proteína Extra</b> de cada plato (opcional): vacío usa el
          precio general, <b>0</b> desactiva el extra en ese plato.
        </div>
        <button className="obtn" style={{ marginTop: 12 }} onClick={() => { setMenu((m) => [...m, ""]); setMenuExtra((x) => [...x, ""]); }}>
          + Agregar plato
        </button>

        {suggestions.length > 0 && (
          <div className="hist">
            <div className="klabel">Volver a incluir del historial · tocá para agregar</div>
            <div className="chips">
              {suggestions.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="chip"
                  onClick={() => addDishFromHistory(name)}
                  title={`Agregar al menú: ${name}`}
                >
                  <span className="chip-plus" aria-hidden="true">+</span> {name}
                </button>
              ))}
            </div>
            <div className="sub" style={{ marginTop: 8, marginBottom: 0 }}>
              Platos de semanas anteriores (los más pedidos primero). No inventa nada: salen de pedidos reales.
            </div>
          </div>
        )}

        <div>
          <button className="save-btn" onClick={saveMenu} disabled={busyMenu}>
            {busyMenu ? "Guardando…" : "Guardar menú y abrir la semana"}
          </button>
          <Saved show={savedMenu} />
        </div>
      </div>

      {/* ARTES DEL MENÚ (Instagram) */}
      <div className="editcard">
        <h3>Artes del menú (Instagram)</h3>
        <div className="sub">
          Generá las dos imágenes del menú para postear: <b>feed</b> (1080×1350) y <b>story</b> (1080×1920).
          Usan los <b>platos de arriba</b> (lo que edités se refleja al toque) y el rango de fechas de abajo.
        </div>
        <div className="cupos-edit">
          <div className="field">
            <label>Fecha de inicio</label>
            <input value={dateA} onChange={(e) => setDateA(e.target.value)} placeholder="26 OCT" />
          </div>
          <div className="field">
            <label>Fecha de fin</label>
            <input value={dateB} onChange={(e) => setDateB(e.target.value)} placeholder="2 NOVIEMBRE" />
          </div>
        </div>

        {/* Vista previa (feed, a escala) */}
        <div style={{ marginTop: 6, marginBottom: 12 }}>
          <div
            style={{
              width: 320,
              height: 400,
              overflow: "hidden",
              borderRadius: 12,
              boxShadow: "0 8px 22px rgba(0,0,0,.2)",
            }}
          >
            <div style={{ width: 1080, height: 1350, transform: "scale(0.2963)", transformOrigin: "top left" }}>
              <MenuArt format="post" dishes={artDishes} dateA={dateA} dateB={dateB} />
            </div>
          </div>
          <div className="sub" style={{ marginTop: 6, marginBottom: 0 }}>
            Vista previa del feed. La story usa los mismos datos, más alta.
          </div>
        </div>

        <div>
          <button className="save-btn" onClick={() => downloadArt("post")} disabled={busyArt !== null}>
            {busyArt === "post" ? "Generando…" : "Descargar feed (1080×1350)"}
          </button>
          <button
            className="obtn"
            style={{ marginLeft: 10 }}
            onClick={() => downloadArt("story")}
            disabled={busyArt !== null}
          >
            {busyArt === "story" ? "Generando…" : "Descargar story (1080×1920)"}
          </button>
        </div>

        {/* Copys listos para copiar y pegar */}
        <div className="copy-grid">
          <div className="field">
            <label>Copy para la publicación (feed)</label>
            <textarea className="copy-ta" readOnly rows={12} value={feedCopy} onFocus={(e) => e.currentTarget.select()} />
            <button className="obtn" style={{ marginTop: 8 }} onClick={() => copyText(feedCopy, "feed")}>
              {copied === "feed" ? "✓ Copiado" : "Copiar copy del feed"}
            </button>
          </div>
          <div className="field">
            <label>Copy para la historia</label>
            <textarea className="copy-ta" readOnly rows={6} value={storyCopy} onFocus={(e) => e.currentTarget.select()} />
            <button className="obtn" style={{ marginTop: 8 }} onClick={() => copyText(storyCopy, "story")}>
              {copied === "story" ? "✓ Copiado" : "Copiar copy de la historia"}
            </button>
          </div>
        </div>
        <div className="sub" style={{ marginTop: 10, marginBottom: 0 }}>
          Los copys salen del menú y las fechas de arriba. Editá los platos o el rango y se actualizan solos.
        </div>

        {/* Copias a tamaño real, fuera de pantalla, para exportar a PNG */}
        <div aria-hidden style={{ position: "fixed", left: -20000, top: 0, pointerEvents: "none" }}>
          <div ref={postRef} style={{ display: "inline-block" }}>
            <MenuArt format="post" dishes={artDishes} dateA={dateA} dateB={dateB} />
          </div>
          <div ref={storyRef} style={{ display: "inline-block" }}>
            <MenuArt format="story" dishes={artDishes} dateA={dateA} dateB={dateB} />
          </div>
        </div>
      </div>

      {/* CONTADOR DEL HERO */}
      <div className="editcard">
        <h3>Contador del hero</h3>
        <div className="sub">
          El contador (<b>“Cierra en…”</b> + cupos) de la portada. Cuando está escondido, el cliente ve una línea
          chica con el plazo: <i>“Pedidos abiertos hasta el domingo a medianoche”</i>. Lo recomendado es mostrarlo solo cerca
          del cierre, para que la urgencia sea real.
        </div>
        <div className="cupos-edit">
          <div className="field">
            <label>Cuándo mostrarlo</label>
            <select value={heroMode} onChange={(e) => setHeroMode(e.target.value as HeroPillMode)}>
              <option value="auto">Solo cuando falten pocas horas para el cierre (recomendado)</option>
              <option value="siempre">Siempre</option>
              <option value="nunca">Nunca</option>
            </select>
          </div>
          {heroMode === "auto" && (
            <div className="field">
              <label>Horas antes del cierre</label>
              <input
                type="number"
                min={1}
                max={72}
                inputMode="numeric"
                value={heroHours}
                onChange={(e) => setHeroHours(parseInt(e.target.value) || 0)}
              />
            </div>
          )}
        </div>
        <div>
          <button className="save-btn" onClick={saveHero} disabled={busyHero}>
            {busyHero ? "Guardando…" : "Guardar contador"}
          </button>
          <Saved show={savedHero} />
        </div>
      </div>

      {/* PROTEÍNA EXTRA */}
      <div className="editcard">
        <h3>Proteína Extra</h3>
        <div className="sub">
          Permite al cliente agrandar la porción de proteína de un plato por un precio adicional. Este es el{" "}
          <b>precio general por plato</b>; en el menú podés poner uno distinto para cada plato. No cuenta para los
          combos. <b>{extraPrice > 0 ? "Activada." : "Desactivada (precio en 0): los clientes no la ven."}</b>
        </div>
        <div className="cupos-edit">
          <div className="field">
            <label>Precio extra por plato (₡)</label>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={extraPrice}
              onChange={(e) => setExtraPrice(parseInt(e.target.value) || 0)}
            />
          </div>
        </div>
        <div>
          <button className="save-btn" onClick={saveExtra} disabled={busyExtra}>
            {busyExtra ? "Guardando…" : "Guardar Proteína Extra"}
          </button>
          <Saved show={savedExtra} />
        </div>
      </div>

      {/* EVENTO PRIVADO */}
      <div className="editcard">
        <h3>Evento privado</h3>
        <div className="sub">
          Una ventana aparte del sitio para un grupo (ej. un viaje): mismo flujo y precios, con su propia
          lista de platos y una fecha fija. Se entra con un <b>código</b> desde el enlace{" "}
          <b>“Evento privado”</b> al pie de la página. Reusá esta ficha para futuros eventos.
        </div>

        <label className="ev-toggle">
          <input
            type="checkbox"
            checked={ev.active}
            onChange={(e) => setEvField("active", e.target.checked)}
          />
          <span>
            <b>Evento activo</b> — {ev.active ? "el grupo puede entrar con el código." : "apagado: nadie puede entrar."}
          </span>
        </label>

        <div className="ev-grid">
          <div className="field">
            <label>Título del evento</label>
            <input value={ev.title} onChange={(e) => setEvField("title", e.target.value)} placeholder="Ej: Paquetes Viaje a la Playa" />
          </div>
          <div className="field">
            <label>Código de acceso</label>
            <input value={ev.code} onChange={(e) => setEvField("code", e.target.value)} placeholder="Ej: PLAYA2026" />
          </div>
          <div className="field">
            <label>Cupos totales</label>
            <input type="number" min={0} value={ev.cuposTotales} onChange={(e) => setEvField("cuposTotales", parseInt(e.target.value) || 0)} />
          </div>
          <div className="field">
            <label>Fecha / etiqueta de retiro</label>
            <input value={ev.deliveryLabel} onChange={(e) => setEvField("deliveryLabel", e.target.value)} placeholder="Ej: Retiro jueves 2 oct · 8 a.m.–12 md" />
          </div>
        </div>
        <div className="field" style={{ marginTop: 0, marginBottom: 14 }}>
          <label>Bajada (texto corto del encabezado)</label>
          <input value={ev.subtitle} onChange={(e) => setEvField("subtitle", e.target.value)} placeholder="Ej: Menú especial del grupo del viaje." />
        </div>

        <label style={{ fontSize: 12.5, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>
          Platos del evento
        </label>
        <div className="edit-list" style={{ marginTop: 8 }}>
          {ev.menu.map((dish, i) => (
            <div className="er" key={i}>
              <span className="n">{i + 1}</span>
              <input
                value={dish}
                onChange={(e) => setEv((s) => ({ ...s, menu: s.menu.map((x, j) => (j === i ? e.target.value : x)) }))}
              />
              <button className="obtn" onClick={() => setEv((s) => ({ ...s, menu: s.menu.filter((_, j) => j !== i) }))}>
                Quitar
              </button>
            </div>
          ))}
        </div>
        <button className="obtn" style={{ marginTop: 12 }} onClick={() => setEv((s) => ({ ...s, menu: [...s.menu, ""] }))}>
          + Agregar plato
        </button>

        <div className="ev-hint">
          Enlace para compartir: <b>tu-sitio.com/evento</b> · Código actual: <b>{ev.code || "—"}</b> ·{" "}
          {ev.active ? "activo ✓" : "apagado"}
        </div>

        <div>
          <button className="save-btn" onClick={saveEvent} disabled={busyEvent}>
            {busyEvent ? "Guardando…" : "Guardar evento"}
          </button>
          <Saved show={savedEvent} />
        </div>
      </div>

      {children}

      {/* CUPOS */}
      <div className="editcard">
        <h3>Cupos de la ventana</h3>
        <div className="sub">Cantidad total de cupos por entrega. Los confirmados (pagados) se descuentan solos.</div>
        <div className="cupos-edit">
          <div className="field">
            <label>Cupos totales</label>
            <input type="number" min={0} value={cupos} onChange={(e) => setCupos(parseInt(e.target.value) || 0)} />
          </div>
          <button className="save-btn" style={{ marginTop: 0 }} onClick={saveCupos} disabled={busyCupos}>
            {busyCupos ? "Guardando…" : "Actualizar cupos"}
          </button>
          <Saved show={savedCupos} />
        </div>
      </div>

      {/* PRECIOS */}
      <div className="editcard">
        <h3>Precios y combos</h3>
        <div className="sub">Precio base por plato y combos por volumen (aplican sobre el total de platos).</div>
        <div className="field" style={{ marginTop: 0, marginBottom: 14 }}>
          <label>Precio base por plato (₡)</label>
          <input type="number" min={0} value={basePrice} onChange={(e) => setBasePrice(parseInt(e.target.value) || 0)} style={{ maxWidth: 160 }} />
        </div>
        <div className="edit-list">
          {combos.map((c, i) => (
            <div className="er" key={i}>
              <input
                type="number"
                min={1}
                value={c.min}
                onChange={(e) => setCombos((cs) => cs.map((x, j) => (j === i ? { ...x, min: parseInt(e.target.value) || 0 } : x)))}
                style={{ maxWidth: 90 }}
                aria-label="platos"
              />
              <span style={{ color: "var(--muted)", fontSize: 13 }}>platos →</span>
              <input
                type="number"
                min={0}
                value={c.price}
                onChange={(e) => setCombos((cs) => cs.map((x, j) => (j === i ? { ...x, price: parseInt(e.target.value) || 0 } : x)))}
                aria-label="precio"
              />
              <button className="obtn" onClick={() => setCombos((cs) => cs.filter((_, j) => j !== i))}>Quitar</button>
            </div>
          ))}
        </div>
        <button className="obtn" style={{ marginTop: 12 }} onClick={() => setCombos((cs) => [...cs, { min: 0, price: 0 }])}>
          + Agregar combo
        </button>
        <div>
          <button className="save-btn" onClick={savePrice} disabled={busyPrice}>
            {busyPrice ? "Guardando…" : "Guardar precios"}
          </button>
          <Saved show={savedPrice} />
        </div>
      </div>

      {/* MARKET */}
      <div className="editcard">
        <h3>Sano Market</h3>
        <div className="sub">
          Categorías con precio fijo. Los productos van uno por línea. Marcá “destacado” para que aparezca en el
          upsell del checkout.
        </div>
        {market.map((cat, ci) => (
          <div key={cat.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 14, marginTop: 14 }}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div className="field" style={{ marginTop: 0, flex: 1, minWidth: 180 }}>
                <label>Categoría</label>
                <input value={cat.name} onChange={(e) => setMarket((m) => m.map((c, j) => (j === ci ? { ...c, name: e.target.value } : c)))} />
              </div>
              <div className="field" style={{ marginTop: 0 }}>
                <label>Precio (₡)</label>
                <input type="number" min={0} value={cat.price} onChange={(e) => setMarket((m) => m.map((c, j) => (j === ci ? { ...c, price: parseInt(e.target.value) || 0 } : c)))} style={{ width: 110 }} />
              </div>
              <div className="field" style={{ marginTop: 0 }}>
                <label>Presentación</label>
                <input value={cat.unit} onChange={(e) => setMarket((m) => m.map((c, j) => (j === ci ? { ...c, unit: e.target.value } : c)))} style={{ width: 110 }} />
              </div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0", fontSize: 13, color: "var(--muted)" }}>
              <input
                type="checkbox"
                checked={!!cat.suggested}
                onChange={(e) => setMarket((m) => m.map((c, j) => (j === ci ? { ...c, suggested: e.target.checked } : c)))}
              />
              Destacado en el upsell
            </label>
            <div className="field" style={{ marginTop: 0 }}>
              <label>Productos (uno por línea)</label>
              <textarea
                value={cat.items.join("\n")}
                onChange={(e) => setMarket((m) => m.map((c, j) => (j === ci ? { ...c, items: e.target.value.split("\n") } : c)))}
                style={{ minHeight: 90 }}
              />
            </div>
            <button className="obtn" onClick={() => setMarket((m) => m.filter((_, j) => j !== ci))}>
              Quitar categoría
            </button>
          </div>
        ))}
        <button
          className="obtn"
          style={{ marginTop: 14 }}
          onClick={() =>
            setMarket((m) => [...m, { id: `cat-${Date.now()}`, name: "Nueva categoría", price: 0, unit: "unidad", suggested: false, items: [] }])
          }
        >
          + Agregar categoría
        </button>
        <div>
          <button className="save-btn" onClick={saveMarket} disabled={busyMarket}>
            {busyMarket ? "Guardando…" : "Guardar Sano Market"}
          </button>
          <Saved show={savedMarket} />
        </div>
      </div>

      {/* INGRESO HISTÓRICO */}
      <div className="editcard">
        <h3>Ingreso histórico</h3>
        <div className="sub">
          Consolidado mensual del negocio (meses anteriores a la plataforma o ventas fuera del sitio). En{" "}
          <b>Analítica</b> cada mes muestra el <b>mayor</b> entre este monto y lo que registra la plataforma con
          los pedidos pagados, así que <b>el mes en curso se actualiza solo</b> y no hace falta tocarlo acá.
        </div>

        <div className="edit-list">
          {hist.map((h, i) => (
            <div className="er" key={`${h.month}-${i}`}>
              <input
                value={h.label}
                onChange={(e) => setHist((s) => s.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                placeholder="Septiembre 2026"
                aria-label="Mes"
              />
              <input
                value={h.month}
                onChange={(e) => setHist((s) => s.map((x, j) => (j === i ? { ...x, month: e.target.value } : x)))}
                placeholder="2026-09"
                style={{ maxWidth: 110 }}
                aria-label="Clave del mes (AAAA-MM)"
              />
              <input
                type="number"
                min={0}
                value={h.amount}
                onChange={(e) =>
                  setHist((s) => s.map((x, j) => (j === i ? { ...x, amount: parseInt(e.target.value) || 0 } : x)))
                }
                style={{ maxWidth: 140 }}
                aria-label="Ingreso del mes"
              />
              <button className="obtn" onClick={() => setHist((s) => s.filter((_, j) => j !== i))}>
                Quitar
              </button>
            </div>
          ))}
        </div>

        <button
          className="obtn"
          style={{ marginTop: 12 }}
          onClick={() => setHist((s) => [...s, { month: "", label: "", amount: 0 }])}
        >
          + Agregar mes
        </button>

        <div className="ev-hint">
          Total global: <b>{crc(histTotal)}</b> · {hist.length} meses. La clave <b>AAAA-MM</b> ordena la tabla;
          los meses sin esa forma se descartan al guardar.
        </div>

        <div>
          <button className="save-btn" onClick={saveHist} disabled={busyHist}>
            {busyHist ? "Guardando…" : "Guardar histórico"}
          </button>
          <Saved show={savedHist} />
        </div>
      </div>
    </>
  );
}
