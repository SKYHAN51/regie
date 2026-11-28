import { requireEnv } from "@/config/env";
import { getTenant } from "@/server/db";
import type { Tenant } from "@/core/tenant/types";

// The bundle every legitimate demo tenant runs (bundles/demo.yaml, seeded by
// supabase/migrations/0007_demo_tenant.sql).
export const DEMO_BUNDLE_ID = "demo";

export type DemoTenantResult =
  | { ok: true; tenant: Tenant }
  | { ok: false; reason: "not_configured" | "paused" };

// Resolve + validate the tenant behind the two PUBLIC, unauthenticated demo
// routes. Both of them write to the ledger, so `REGIE_DEMO_TENANT_ID` is never
// trusted on its own:
//
//  1. Defense in depth — the row must actually run the `demo` bundle. If the
//     env var is ever misconfigured (pasted wrong, copied from a real tenant's
//     env) this assertion stops the public write path before it touches a real
//     customer's ledger.
//  2. Art. 14 kill switch — the same `status === "paused"` halt the production
//     path honours in `ingestAndRespond`. The one publicly reachable tenant is
//     the one that most needs a working halt switch. Unlike the production path
//     (which still records the inbound `observe` before halting), a paused demo
//     stops BEFORE any write: pausing it is the lever that cuts off unbounded
//     public writes entirely.
//
// `fetchTenant` defaults to the real Supabase-backed lookup (matching the
// `noopWebDispatch(intent, db = ledgerDB())` injection idiom in this folder) so
// this is both the production wiring and directly unit-testable.
export async function resolveDemoTenant(
  fetchTenant: (tenant_id: string) => Promise<Tenant | null> = getTenant,
): Promise<DemoTenantResult> {
  const tenant_id = requireEnv("REGIE_DEMO_TENANT_ID");
  const tenant = await fetchTenant(tenant_id);
  if (!tenant || tenant.vertical_bundle_id !== DEMO_BUNDLE_ID) {
    return { ok: false, reason: "not_configured" };
  }
  if (tenant.status === "paused") return { ok: false, reason: "paused" };
  return { ok: true, tenant };
}
