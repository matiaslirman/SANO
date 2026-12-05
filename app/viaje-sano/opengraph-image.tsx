import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { store } from "@/lib/store";
import { crc } from "@/lib/format";
import type { ViajeItem } from "@/lib/types";
import { VIAJE_CAT, VIAJE_CATS, activeItems, effectiveEstado, isRealDate, longDate } from "@/lib/viaje";

/**
 * Vista previa de /viaje-sano al compartir el enlace (WhatsApp, Instagram, Facebook): 1200×630 con la plantilla de
 * marca (bordó, sello, lámina crema). Los platos y precios salen del catálogo en vivo, así que nunca queda desactualizada.
 * Tipografía: Oswald (OFL) en `assets/og`, la misma del sitio; incluida en el deploy desde `next.config.mjs`.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "Viaje Sano: platos de chef en bandejas de 4 porciones para llevar de viaje";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BORDO = "#921A1B";
const CREMA = "#FFF1B4";
const PAPEL = "#FBF5E9";
const TINTA = "#3D0A0A";
const MAX_ROWS = 7;

const asset = (...p: string[]) => readFile(join(process.cwd(), ...p));

/** Hasta `max` platos, tomando de a uno por categoría (lasañas, pechugas, chaufa…) para que se vea la variedad;
 *  después los ordena como en el menú. */
function pickVaried<T extends { cat: ViajeItem["cat"] }>(list: T[], max: number): T[] {
  const buckets = VIAJE_CATS.map((c) => list.filter((i) => i.cat === c.id)).filter((b) => b.length);
  const out: T[] = [];
  for (let k = 0; out.length < max && buckets.some((b) => b.length > k); k++) {
    for (const b of buckets) if (b[k] && out.length < max) out.push(b[k]);
  }
  return list.filter((i) => out.includes(i));
}

export default async function Image() {
  const [settings, w700, w600, x700, x600, seal] = await Promise.all([
    store.getViaje(),
    asset("assets/og/oswald-latin-700-normal.woff"),
    asset("assets/og/oswald-latin-600-normal.woff"),
    asset("assets/og/oswald-latin-ext-700-normal.woff"), // trae el signo ₡
    asset("assets/og/oswald-latin-ext-600-normal.woff"),
    asset("public/brand/logo-seal.svg"),
  ]);

  const open = effectiveEstado(settings) === "abierto";
  const mains = activeItems(settings.items).filter((i) => VIAJE_CAT[i.cat].tray);
  const rows = pickVaried(mains, MAX_ROWS);
  const more = mains.length - rows.length;
  const from = mains.length ? Math.min(...mains.map((i) => i.price)) : 0;
  const hasExtras = activeItems(settings.items).some((i) => !VIAJE_CAT[i.cat].tray);
  const until = open && isRealDate(settings.lastPickup) ? `Retiros hasta el ${longDate(settings.lastPickup)}` : "Vos elegís el día de retiro";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          padding: 36,
          gap: 32,
          fontFamily: "Oswald, OswaldExt", // OswaldExt trae el ₡ (subconjunto latin-ext)
          background: "radial-gradient(120% 120% at 20% 0%, #a52122 0%, #921a1b 40%, #6e1213 80%, #560e0f 100%)",
        }}
      >
        {/* columna izquierda: marca y promesa */}
        <div style={{ display: "flex", flexDirection: "column", width: 470, paddingTop: 10 }}>
          <div style={{ display: "flex", fontSize: 92, fontWeight: 700, color: CREMA, lineHeight: 0.95, textTransform: "uppercase" }}>Viaje Sano</div>
          <div style={{ display: "flex", fontSize: 44, fontWeight: 700, color: "#fff", lineHeight: 1.05, marginTop: 8, textTransform: "uppercase" }}>
            Bandejas para llevar
          </div>
          <div style={{ display: "flex", fontSize: 32, fontWeight: 600, color: CREMA, marginTop: 22, lineHeight: 1.2 }}>1 bandeja = 4 porciones</div>
          {from ? <div style={{ display: "flex", fontSize: 32, fontWeight: 600, color: CREMA, lineHeight: 1.2 }}>Desde {crc(from)} la bandeja</div> : null}
          <div style={{ display: "flex", fontSize: 26, fontWeight: 600, color: "#FBEFD0", marginTop: 8 }}>{until}</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 20, marginTop: "auto" }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse solo acepta <img> */}
            <img src={`data:image/svg+xml;base64,${seal.toString("base64")}`} width={150} height={150} alt="" />
            <div style={{ display: "flex", flexDirection: "column", fontSize: 24, fontWeight: 600, color: "#FBEFD0", lineHeight: 1.25, paddingBottom: 12 }}>
              <span>22 Bistro · Ciudad Colón</span>
              <span style={{ color: CREMA }}>Pedí por WhatsApp</span>
            </div>
          </div>
        </div>

        {/* lámina crema: el menú real */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            background: PAPEL,
            borderRadius: 28,
            padding: "22px 34px 20px",
            boxShadow: "0 20px 50px rgba(40,6,7,.35)",
          }}
        >
          {open && rows.length ? (
            <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              {rows.map((i, n) => (
                <div
                  key={i.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    flex: 1,
                    gap: 14,
                    borderBottom: n < rows.length - 1 ? "2px solid #e7d49c" : "none",
                    color: BORDO,
                    fontWeight: 600,
                    fontSize: 26,
                    textTransform: "uppercase",
                  }}
                >
                  <span style={{ display: "flex", width: 34 }}>{n + 1}.</span>
                  <span style={{ display: "flex", flex: 1, lineHeight: 1.05 }}>{i.name}</span>
                  <span style={{ display: "flex", color: TINTA }}>{crc(i.price)}</span>
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, fontSize: 22, fontWeight: 600, color: TINTA, textTransform: "uppercase" }}>
                <span>{more > 0 ? `+ ${more} ${more === 1 ? "plato más" : "platos más"}` : "Cada bandeja: 4 porciones"}</span>
                <span>{hasExtras ? "+ proteínas, salsas y extras" : ""}</span>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, color: BORDO, textTransform: "uppercase" }}>
              <div style={{ display: "flex", fontSize: 76, fontWeight: 700, lineHeight: 1 }}>Disponible pronto</div>
              <div style={{ display: "flex", fontSize: 32, fontWeight: 600, color: TINTA, marginTop: 14 }}>Dejanos tu aviso por WhatsApp</div>
            </div>
          )}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Oswald", data: w700, weight: 700, style: "normal" },
        { name: "Oswald", data: w600, weight: 600, style: "normal" },
        { name: "OswaldExt", data: x700, weight: 700, style: "normal" },
        { name: "OswaldExt", data: x600, weight: 600, style: "normal" },
      ],
    }
  );
}
