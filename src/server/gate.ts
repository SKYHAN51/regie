import { env } from "@/config/env";
import { DEFAULT_GATE_TTL_MS } from "@/core/gate/resolve";
import type { TenantStatus } from "@/core/tenant/types";
import { getTenant } from "@/server/db";

// Phase 3 (spec 4.3, 4.4): what every route that resolves a gate passes to the core.

/** GATE_TTL_HOURS, default 72 (the same as EXPIRE_DELAY_MINUTES). */
export function gateTtlMs(): number {
  const h = Number(env("GATE_TTL_HOURS"));
  return Number.isFinite(h) && h > 0 ? h * 3_600_000 : DEFAULT_GATE_TTL_MS;
}

/** The stored tenant status, so a halt set in the database also stops approvals. */
export async function tenantStatus(tenant_id: string): Promise<TenantStatus | null> {
  return (await getTenant(tenant_id))?.status ?? null;
}
