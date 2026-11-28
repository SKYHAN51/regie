import { resolveDemoTenant } from "@/server/demo-tenant";
import type { Tenant } from "@/core/tenant/types";
import { afterEach, beforeEach, expect, test } from "vitest";

const DEMO_ID = "a1c9f5e2-6b3d-4a2f-9d71-0f6b6a1e6001";

function tenant(over: Partial<Tenant> = {}): Tenant {
  return {
    id: DEMO_ID,
    name: "Regie Public Demo",
    region: "EU",
    vertical_bundle_id: "demo",
    status: "active",
    created_at: "2026-08-27T00:00:00.000Z",
    ...over,
  };
}

const prev = process.env.REGIE_DEMO_TENANT_ID;
beforeEach(() => {
  process.env.REGIE_DEMO_TENANT_ID = DEMO_ID;
});
afterEach(() => {
  if (prev === undefined) delete process.env.REGIE_DEMO_TENANT_ID;
  else process.env.REGIE_DEMO_TENANT_ID = prev;
});

test("accepts the demo tenant", async () => {
  const res = await resolveDemoTenant(async () => tenant());
  expect(res).toEqual({ ok: true, tenant: tenant() });
});

test("looks the tenant up by REGIE_DEMO_TENANT_ID", async () => {
  let asked: string | null = null;
  await resolveDemoTenant(async (id) => {
    asked = id;
    return tenant();
  });
  expect(asked).toBe(DEMO_ID);
});

test("refuses a missing tenant row", async () => {
  expect(await resolveDemoTenant(async () => null)).toEqual({ ok: false, reason: "not_configured" });
});

// Defense in depth: a misconfigured env var must never turn these public,
// unauthenticated routes into a write path onto a real customer's tenant.
test("refuses a tenant that is not running the demo bundle", async () => {
  const res = await resolveDemoTenant(async () => tenant({ vertical_bundle_id: "skyhan" }));
  expect(res).toEqual({ ok: false, reason: "not_configured" });
});

// Art. 14 kill switch — the same halt the production path honours.
test("reports a paused demo tenant as halted", async () => {
  const res = await resolveDemoTenant(async () => tenant({ status: "paused" }));
  expect(res).toEqual({ ok: false, reason: "paused" });
});

test("a paused non-demo tenant is still reported as not configured", async () => {
  const res = await resolveDemoTenant(async () => tenant({ vertical_bundle_id: "skyhan", status: "paused" }));
  expect(res).toEqual({ ok: false, reason: "not_configured" });
});

test("throws when REGIE_DEMO_TENANT_ID is unset", async () => {
  delete process.env.REGIE_DEMO_TENANT_ID;
  await expect(resolveDemoTenant(async () => tenant())).rejects.toThrow(/REGIE_DEMO_TENANT_ID/);
});
