import { NextResponse } from "next/server";
import { store } from "@/lib/store";
import { isAdmin } from "@/lib/auth-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Renumeración en cascada (solo el panel). Body: `{ anchorId, number, dryRun? }`.
 * Con `dryRun: true` devuelve qué cambiaría sin tocar nada; sin él, lo aplica.
 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  let body: { anchorId?: unknown; number?: unknown; dryRun?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
  }
  const anchorId = typeof body.anchorId === "string" ? body.anchorId : "";
  const number = typeof body.number === "number" ? body.number : NaN;
  if (!anchorId || !Number.isFinite(number)) return NextResponse.json({ error: "Faltan el pedido o el número." }, { status: 400 });
  const plan = await store.renumberCascade(anchorId, number, body.dryRun === true);
  if (!plan.ok) return NextResponse.json({ error: plan.error }, { status: 400 });
  const moved = (list: typeof plan.sano) => list.filter((m) => m.from !== m.to).length;
  return NextResponse.json({
    applied: body.dryRun !== true,
    changed: plan.changed,
    sano: { count: plan.sano.length, moved: moved(plan.sano), first: plan.first, last: plan.last, next: `SANO-${plan.sanoSeq + 1}` },
    bsc: { count: plan.bsc.length, moved: moved(plan.bsc), next: `BSC-${plan.bscSeq + 1}` },
    anchor: plan.sano.find((m) => m.from === anchorId),
  });
}
