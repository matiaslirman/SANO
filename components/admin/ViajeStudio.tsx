"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ViajeArt } from "@/components/ViajeArt";
import type { ArtFormat } from "@/components/MenuArt";
import { VIAJE_ARTS, artAvailable, viajeCopies, type ViajeArtKind, type ViajeFacts } from "@/lib/viajePromo";

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://sano-pied.vercel.app").replace(/\/$/, "");
const SIZE: Record<ArtFormat, string> = { post: "1080×1350", story: "1080×1920" };
const FILE = (k: ViajeArtKind, f: ArtFormat) => `viaje-sano-${k}-${f === "post" ? "feed" : "story"}.png`;

type CopyKey = "feed" | "story" | "whatsapp";

/**
 * Estudio de artes y copys de Viaje Sano (Contenido → Viaje Sano). Cuatro plantillas en feed y story, con los platos,
 * precios y fechas en vivo del editor (aunque todavía no se haya guardado). Se descargan a PNG o se comparten directo
 * desde el celular (Instagram, WhatsApp) con la hoja de compartir del sistema; los copys se copian con un toque.
 */
export function ViajeStudio({ facts }: { facts: ViajeFacts }) {
  const firstOk = VIAJE_ARTS.find((a) => artAvailable(a.id, facts))?.id ?? "nadie";
  const [kind, setKind] = useState<ViajeArtKind>(firstOk);
  const [busy, setBusy] = useState<ArtFormat | null>(null);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState<CopyKey | null>(null);
  const [url, setUrl] = useState(`${SITE}/viaje-sano`);
  const [canShare, setCanShare] = useState(false);
  const postRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLDivElement>(null);
  // PNG ya generados (para que «Compartir» no pierda el toque del usuario mientras se genera la imagen)
  const cache = useRef(new Map<string, File>());

  useEffect(() => {
    setUrl(`${window.location.origin}/viaje-sano`);
    try {
      const f = new File([new Blob(["x"], { type: "image/png" })], "x.png", { type: "image/png" });
      setCanShare(typeof navigator.share === "function" && !!navigator.canShare?.({ files: [f] }));
    } catch {
      setCanShare(false);
    }
  }, []);

  const ok = artAvailable(kind, facts);
  const copies = useMemo(() => viajeCopies(kind, facts, url), [kind, facts, url]);
  // si cambian los datos o la plantilla, los PNG guardados ya no sirven
  const sig = JSON.stringify([kind, facts.mains.map((i) => [i.id, i.name, i.price]), facts.leadDays, facts.lastPickup]);
  useEffect(() => cache.current.clear(), [sig]);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  async function render(format: ArtFormat): Promise<File | null> {
    const key = `${sig}|${format}`;
    const hit = cache.current.get(key);
    if (hit) return hit;
    const node = format === "post" ? postRef.current : storyRef.current;
    if (!node) return null;
    const { toBlob } = await import("html-to-image");
    const blob = await toBlob(node, { pixelRatio: 2, cacheBust: true });
    if (!blob) return null;
    const file = new File([blob], FILE(kind, format), { type: "image/png" });
    cache.current.set(key, file);
    return file;
  }

  async function download(format: ArtFormat) {
    setBusy(format);
    try {
      const file = await render(format);
      if (!file) throw new Error();
      const href = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = href;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 4000);
    } catch {
      setMsg("No se pudo generar el arte. Probá de nuevo.");
    } finally {
      setBusy(null);
    }
  }

  async function share(format: ArtFormat) {
    const text = format === "post" ? copies.feed : copies.story;
    setBusy(format);
    try {
      const file = await render(format);
      if (!file) throw new Error();
      await writeClipboard(text); // Instagram no toma el texto: queda copiado para pegarlo
      await navigator.share({ files: [file], text });
    } catch (e) {
      const name = (e as Error)?.name;
      if (name === "NotAllowedError") setMsg("Arte listo. Tocá «Compartir» de nuevo.");
      else if (name !== "AbortError") setMsg("No se pudo compartir. Probá con «Descargar».");
    } finally {
      setBusy(null);
    }
  }

  async function copy(which: CopyKey) {
    await writeClipboard(copies[which]);
    setCopied(which);
    setTimeout(() => setCopied((c) => (c === which ? null : c)), 1600);
  }

  const btns = (format: ArtFormat) => (
    <div className="vs-btns">
      <button type="button" className="save-btn" onClick={() => download(format)} disabled={!ok || busy !== null}>
        {busy === format ? "Generando…" : `Descargar ${format === "post" ? "feed" : "story"}`}
      </button>
      {canShare && (
        <button type="button" className="obtn" onClick={() => share(format)} disabled={!ok || busy !== null}>
          Compartir
        </button>
      )}
    </div>
  );

  return (
    <div className="editcard" id="viaje-artes">
      <h3>Artes y copys de Viaje Sano</h3>
      <div className="sub">
        Para Instagram y WhatsApp. Usan los platos, precios y fechas de arriba en vivo (aunque no hayas guardado todavía), así que
        nunca prometen algo que la página no cumple.
      </div>

      <div className="vs-kinds" role="radiogroup" aria-label="Plantilla">
        {VIAJE_ARTS.map((a) => {
          const on = kind === a.id;
          const can = artAvailable(a.id, facts);
          return (
            <button key={a.id} type="button" role="radio" aria-checked={on} className={`vj-eopt${on ? " on" : ""}`} onClick={() => setKind(a.id)}>
              <b>{a.name}</b>
              <small>{can ? a.hint : a.id === "limite" ? "Necesita un último día de retiro que no haya pasado." : "Necesita platos fuertes activos con precio."}</small>
            </button>
          );
        })}
      </div>

      {!ok ? (
        <div className="ev-hint">
          {kind === "limite"
            ? "Para esta plantilla, poné el «Último día de retiro» arriba (y que todavía se pueda pedir)."
            : "Activá al menos un plato fuerte con precio en el catálogo de arriba."}
        </div>
      ) : (
        <div className="vs-previews">
          <figure>
            <div className="vs-frame post">
              <div className="vs-scale">
                <ViajeArt kind={kind} format="post" facts={facts} />
              </div>
            </div>
            <figcaption>Feed · {SIZE.post}</figcaption>
            {btns("post")}
          </figure>
          <figure>
            <div className="vs-frame story">
              <div className="vs-scale">
                <ViajeArt kind={kind} format="story" facts={facts} />
              </div>
            </div>
            <figcaption>Story · {SIZE.story}</figcaption>
            {btns("story")}
          </figure>
        </div>
      )}
      {msg && <div className="ev-hint" role="status">{msg}</div>}

      <div className="copy-grid vs-copies">
        <div className="field">
          <label>Copy para la publicación (feed)</label>
          <textarea className="copy-ta" readOnly rows={12} value={copies.feed} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="obtn" style={{ marginTop: 8 }} onClick={() => copy("feed")}>
            {copied === "feed" ? "✓ Copiado" : "Copiar copy del feed"}
          </button>
        </div>
        <div className="field">
          <label>Copy para la historia</label>
          <textarea className="copy-ta" readOnly rows={5} value={copies.story} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="obtn" style={{ marginTop: 8 }} onClick={() => copy("story")}>
            {copied === "story" ? "✓ Copiado" : "Copiar copy de la historia"}
          </button>
          <label style={{ marginTop: 16 }}>Mensaje para WhatsApp (estados, difusión, grupos)</label>
          <textarea className="copy-ta" readOnly rows={7} value={copies.whatsapp} onFocus={(e) => e.currentTarget.select()} />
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
        El enlace de WhatsApp muestra la vista previa con el menú y los precios en vivo. «Compartir» (en el celular) copia el copy y abre
        Instagram o WhatsApp con el arte listo: pegá el texto al publicar.
      </div>

      {/* Copias a tamaño real, fuera de pantalla, para exportar a PNG */}
      {ok && (
        <div aria-hidden style={{ position: "fixed", left: -20000, top: 0, pointerEvents: "none" }}>
          <div ref={postRef} style={{ display: "inline-block" }}>
            <ViajeArt kind={kind} format="post" facts={facts} />
          </div>
          <div ref={storyRef} style={{ display: "inline-block" }}>
            <ViajeArt kind={kind} format="story" facts={facts} />
          </div>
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
