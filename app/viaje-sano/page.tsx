import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { ViajeSano } from "@/components/viaje/ViajeSano";
import { ViajePronto } from "@/components/viaje/ViajePronto";
import { store } from "@/lib/store";
import { isAdmin } from "@/lib/auth-server";
import { effectiveEstado, minPickupDate, seasonOver } from "@/lib/viaje";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Viaje Sano — Bandejas para llevar | Sano by 22 Bistro",
  description: "Lasañas, pechugas rellenas y arroz chaufa en bandejas de 4 porciones, listas para tu viaje. Vos elegís el día de retiro.",
  // la imagen la pone `opengraph-image.tsx` (menú y precios en vivo)
  openGraph: {
    title: "Viaje Sano — bandejas para llevar de viaje",
    description: "Platos de chef en bandejas de 4 porciones. Elegís el día de retiro y confirmás por WhatsApp.",
    type: "website",
  },
};

/**
 * Viaje Sano, según el estado que fija el dueño en Contenido:
 *  - abierto: la página completa;
 *  - pronto: aviso «Disponible pronto» con botón de WhatsApp (el dueño igual ve la página completa, para probarla);
 *  - oculto: no existe (404), salvo para el dueño.
 * Pasado el último día de pedido de la temporada (`lastPickup` − `leadDays`), «abierto» cuenta como «pronto».
 */
export default async function ViajeSanoPage() {
  const settings = await store.getViaje();
  const admin = await isAdmin();
  const now = new Date();
  const estado = effectiveEstado(settings, now);

  if (estado === "abierto" || admin) {
    return (
      <>
        <SiteHeader variant="viaje" />
        <main>
          <ViajeSano settings={settings} estado={estado} seasonClosed={seasonOver(settings, now)} minDate={minPickupDate(now, settings.leadDays)} />
        </main>
        <SiteFooter />
      </>
    );
  }
  if (estado === "pronto") {
    return (
      <>
        <SiteHeader variant="viaje" />
        <main>
          <ViajePronto fecha={settings.fecha} seasonClosed={seasonOver(settings, now)} />
        </main>
        <SiteFooter />
      </>
    );
  }
  notFound();
}
