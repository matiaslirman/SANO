"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ViajeSlide } from "@/components/ViajeSlides";
import type { ArtFormat } from "@/components/MenuArt";
import { CAROUSEL, SLIDE_NAMES, STORIES, artsAvailable, viajeCopies, type ViajeFacts, type ViajeSlideId } from "@/lib/viajePromo";

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://sano-pied.vercel.app").replace(/\/$/, "");
const SETS: Record<ArtFormat, { ids: ViajeSlideId[]; name: string; size: string; file: string }> = {
  post: { ids: CAROUSEL, name: "Carrusel del feed", size: "1080×1350", file: "carrusel" },
  story: { ids: STORIES, name: "Historias", size: "1080×1920", file: "historia" },
};
const fileName = (format: ArtFormat, i: number, id: ViajeSlideId) => `viaje-sano-${SETS[format].file}-${i + 1}-${id}.png`;

type CopyKey = "feed" | "story" | "whatsapp";

/**
 * Estudio de artes y copys de Viaje Sano (Contenido → Viaje Sano): un **carrusel** para el feed (portada llamativa +
 * cómo funciona) y una **secuencia de historias**, con los platos, precios y fechas en vivo del editor (aunque todavía no
 * se haya guardado). Se descargan todas juntas o de a una, o se comparten directo desde el celular con la hoja de
 * compartir del sistema (en iPhone: «Guardar imágenes» y después publicarlas como carrusel).
 */
export function ViajeStudio({ facts }: { facts: ViajeFacts }) {
  const [format, setFormat] = useState<ArtFormat>("post");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState<CopyKey | null>(null);
  const [url, setUrl] = useState(`${SITE}/viaje-sano`);
  const [canShare, setCanShare] = useState(false);
  const refs = useRef(new Map<string, HTMLDivElement>());
  // PNG ya generados (para que «Compartir» no pierda el toque del usuario mientras se generan las imágenes)
  const cache = useRef(new Map<string, File>());

  useEffect(() => {
    setUrl(`${window.location.origin}/viaje-sano`);
    try {
      const f = new File([new Blob(["x"], { type: "image/png" })], "x.png", { type: "image/png" });
      setCanShare(typeof navigator.share === "function" && !!navigator.canShare?.({ files: [f, f] }));
    } catch {
      setCanShare(false);
    }
  }, []);

  const ok = artsAvailable(facts);
  const set = SETS[format];
  const copies = useMemo(() => viajeCopies(facts, url), [facts, url]);
  // si cambian los datos, los PNG guardados ya no sirven
  const sig = JSON.stringify([facts.mains.map((i) => [i.id, i.name, i.price]), facts.leadDays, facts.lastPickup, facts.daysLeft]);
  useEffect(() => cache.current.clear(), [sig]);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 4500);
    return () => clearTimeout(t);
  }, [msg]);

  async function render(fmt: ArtFormat, i: number): Promise<File> {
    const id = SETS[fmt].ids[i];
    const key = `${sig}|${fmt}|${i}`;
    const hit = cache.current.get(key);
    if (hit) return hit;
    const node = refs.current.get(`${fmt}-${i}`);
    if (!node) throw new Error("sin nodo");
    const { toBlob } = await import("html-to-image");
    const blob = await toBlob(node, { pixelRatio: 2, cacheBust: true });
    if (!blob) throw new Error("sin imagen");
    const file = new File([blob], fileName(fmt, i, id), { type: "image/png" });
    cache.current.set(key, file);
    return file;
  }

  function save(file: File) {
    const href = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = href;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 4000);
  }

  async function download(indexes: number[]) {
    setBusy(indexes.length > 1 ? "all" : `one-${indexes[0]}`);
    try {
      for (const i of indexes) {
        save(await render(format, i));
        // los navegadores bloquean descargas seguidas sin respiro
        if (indexes.length > 1) await new Promise((r) => setTimeout(r, 350));
      }
    } catch {
      setMsg("No se pudo generar el arte. Probá de nuevo.");
    } finally {
      setBusy(null);
    }
  }

  async function shareAll() {
    // Instagram no toma el texto: queda copiado para pegarlo (en historias, el enlace para el sticker)
    const text = format === "post" ? copies.feed : url;
    setBusy("share");
    try {
      const files: File[] = [];
      for (let i = 0; i < set.ids.length; i++) files.push(await render(format, i));
      await writeClipboard(text);
      await navigator.share({ files });
    } catch (e) {
      const name = (e as Error)?.name;
      if (name === "NotAllowedError") setMsg("Artes listos. Tocá «Compartir» de nuevo.");
      else if (name !== "AbortError") setMsg("No se pudo compartir. Probá con «Descargar todo».");
    } finally {
      setBusy(null);
    }
  }

  async function copy(which: CopyKey) {
    await writeClipboard(copies[which]);
    setCopied(which);
    setTimeout(() => setCopied((c) => (c === which ? null : c)), 1600);
  }

  return (
    <div className="editcard" id="viaje-artes">
      <h3>Artes y copys de Viaje Sano</h3>
      <div className="sub">
        Un carrusel para el feed y una secuencia de historias: la primera frena el scroll y las demás explican cómo funciona. Usan los
        platos, precios y fechas de arriba en vivo (aunque no hayas guardado todavía), así que nunca prometen algo que la página no cumple.
      </div>

      <div className="vs-kinds" role="radiogroup" aria-label="Formato">
        {(Object.keys(SETS) as ArtFormat[]).map((k) => {
          const on = format === k;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} className={`vj-eopt${on ? " on" : ""}`} onClick={() => setFormat(k)}>
              <b>{SETS[k].name}</b>
              <small>
                {SETS[k].ids.length} {k === "post" ? "slides" : "historias"} · {SETS[k].size}
              </small>
            </button>
          );
        })}
      </div>

      {!ok ? (
        <div className="ev-hint">Activá al menos un plato fuerte con precio en el catálogo de arriba.</div>
      ) : (
        <>
          <div className={`vs-strip ${format}`}>
            {set.ids.map((id, i) => (
              <figure key={id}>
                <div className={`vs-frame ${format}`}>
                  <div className="vs-scale">
                    <ViajeSlide id={id} format={format} facts={facts} index={i} count={set.ids.length} />
                  </div>
                </div>
                <figcaption>
                  {i + 1}. {SLIDE_NAMES[id]}
                  <button type="button" className="vs-one" onClick={() => download([i])} disabled={busy !== null}>
                    {busy === `one-${i}` ? "…" : "Descargar"}
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
          <div className="vs-btns">
            <button type="button" className="save-btn" onClick={() => download(set.ids.map((_, i) => i))} disabled={busy !== null}>
              {busy === "all" ? "Generando…" : `Descargar las ${set.ids.length}`}
            </button>
            {canShare && (
              <button type="button" className="obtn" onClick={shareAll} disabled={busy !== null}>
                {busy === "share" ? "Generando…" : "Compartir todas"}
              </button>
            )}
          </div>
          <div className="sub" style={{ marginTop: 8, marginBottom: 0 }}>
            {format === "post"
              ? `Subilas en este orden como una sola publicación (carrusel) y pegá el texto de abajo.${canShare ? " «Compartir» ya lo deja copiado." : ""}`
              : `Subilas en este orden. En la última, poné el sticker de enlace donde dice «Tocá el enlace».${canShare ? " «Compartir» deja el enlace copiado." : ""}`}
          </div>
        </>
      )}
      {msg && <div className="ev-hint" role="status">{msg}</div>}

      <div className="copy-grid vs-copies">
        <div className="field">
          <label>Texto de la publicación (carrusel)</label>
          <textarea className="copy-ta" readOnly rows={14} value={copies.feed} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="obtn" style={{ marginTop: 8 }} onClick={() => copy("feed")}>
            {copied === "feed" ? "✓ Copiado" : "Copiar texto del carrusel"}
          </button>
        </div>
        <div className="field">
          <label>Sticker de enlace (última historia)</label>
          <textarea className="copy-ta" readOnly rows={3} value={copies.story} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="obtn" style={{ marginTop: 8 }} onClick={() => copy("story")}>
            {copied === "story" ? "✓ Copiado" : "Copiar enlace"}
          </button>
          <label style={{ marginTop: 16 }}>Mensaje para WhatsApp (estados, difusión, grupos)</label>
          <textarea className="copy-ta" readOnly rows={9} value={copies.whatsapp} onFocus={(e) => e.currentTarget.select()} />
          <div className="vs-btns">
            <button type="button" className="obtn" onClick={() => copy("whatsapp")}>
              {copied === "whatsapp" ? "✓ Copiado" : "Copiar mensaje"}
            </button>
            <a className="obtn" href={`https://wa.me/?text=${encodeURIComponent(copies.whatsapp)}`} target="_blank" rel="noopener noreferrer">
              Abrir en WhatsApp
            </a>
          </div>
        </div>
      </div>
      <div className="sub" style={{ marginTop: 10, marginBottom: 0 }}>
        El enlace de WhatsApp muestra la vista previa con el menú y los precios en vivo.
      </div>

      {/* Copias a tamaño real, fuera de pantalla, para exportar a PNG */}
      {ok && (
        <div aria-hidden style={{ position: "fixed", left: -20000, top: 0, pointerEvents: "none" }}>
          {(Object.keys(SETS) as ArtFormat[]).map((fmt) =>
            SETS[fmt].ids.map((id, i) => (
              <div
                key={`${fmt}-${id}`}
                ref={(el) => {
                  if (el) refs.current.set(`${fmt}-${i}`, el);
                  else refs.current.delete(`${fmt}-${i}`);
                }}
                style={{ display: "inline-block" }}
              >
                <ViajeSlide id={id} format={fmt} facts={facts} index={i} count={SETS[fmt].ids.length} />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch {}
    document.body.removeChild(ta);
  }
}
