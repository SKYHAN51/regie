import { NextResponse } from "next/server";
import { ingestAndRespond } from "@/server/inbound";
import { authorized, telegramAuthorized } from "@/server/auth";

// Channel-agnostic ingest webhook. The tenant is identified by the
// `x-regie-tenant` header (or `?tenant=`); the raw provider payload is the body.
// normalize → observe entry → Lead upsert → brain runs for an immediate first
// response (gate_request at trust 0). Halted tenants observe but take no action.
export async function POST(req: Request, ctx: { params: Promise<{ channel: string }> }) {
  const { channel } = await ctx.params;
  // Telegram signs with its secret_token header; other channels use the API key.
  const ok = channel === "telegram" ? telegramAuthorized(req) : authorized(req);
  if (!ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const tenant_id = req.headers.get("x-regie-tenant") ?? url.searchParams.get("tenant");
  if (!tenant_id) {
    return NextResponse.json({ error: "missing tenant (x-regie-tenant header or ?tenant=)" }, { status: 400 });
  }

  const raw = await req.json();
  try {
    const { event, lead, outcome } = await ingestAndRespond(channel, raw, tenant_id);
    return NextResponse.json({ event_id: event.id, lead_id: lead.id, lead_state: lead.state, outcome });
  } catch (e) {
    // Unknown channel / normalizer failure → 422, never a silent drop.
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
