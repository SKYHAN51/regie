import { NextResponse } from "next/server";
import { runFollowupsForTenant } from "@/server/followup";
import { env } from "@/config/env";
import { authorized } from "@/server/auth";

// Scheduler tick (called by n8n on a schedule). Runs the follow-up sweep for the
// tenant. Protected by REGIE_API_SECRET: the x-regie-key header (?key= still accepted here only, deprecated).
export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const tenant = url.searchParams.get("tenant") ?? env("NEXT_PUBLIC_REGIE_TENANT");
  if (!tenant) {
    return NextResponse.json({ error: "?tenant= required" }, { status: 400 });
  }
  try {
    const result = await runFollowupsForTenant(tenant);
    // Echo the effective timings so the live config is verifiable from outside.
    const config = {
      followupMinutes: Number(env("FOLLOWUP_DELAY_MINUTES")) || 1440,
      expireMinutes: Number(env("EXPIRE_DELAY_MINUTES")) || 4320,
    };
    return NextResponse.json({ ok: true, ...result, config });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
