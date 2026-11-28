import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { tick, type TickDeps } from "@/core/scheduler/heartbeat";
import { makeLedger } from "@/core/ledger/ledger";
import { makeLeadStore } from "@/core/lead/store";
import { loadBundle } from "@/core/bundle/loader";
import { parsePlaybook } from "@/core/bundle/playbook";
import type { Tenant } from "@/core/tenant/types";
import type { Lead } from "@/core/lead/types";
import type { ModelClient } from "@/core/brain/types";
import { expect, test, vi } from "vitest";

const bundle = loadBundle(resolve(__dirname, "../../../bundles/barber.yaml"));
const newLeadPlaybook = parsePlaybook(
  readFileSync(resolve(__dirname, "../../../bundles/playbooks/new_lead_response.yaml"), "utf8"),
);

// Mock brain: always proposes a confident "respond".
const model: ModelClient = {
  async complete() {
    return JSON.stringify({
      intent: "respond",
      draft: { channel: "whatsapp", text: "Hoi Jan, morgen kan zeker!" },
      confidence: 0.9,
      rationale: "Nieuwe inbound, direct beantwoorden.",
    });
  },
};

function makeLead(): Lead {
  const now = new Date().toISOString();
  return {
    id: "lead-1",
    tenant_id: "t1",
    contact_external_id: "31640001122",
    state: "NEW",
    channel_first_seen: "whatsapp",
    created_at: now,
    updated_at: now,
  };
}

function baseDeps(trustRespond: 0 | 1 | 2 | 3, dispatchFn = vi.fn(async () => {})): { deps: TickDeps; dispatchFn: typeof dispatchFn } {
  const { db } = makeLedger();
  const store = makeLeadStore();
  return {
    dispatchFn,
    deps: {
      db,
      store,
      bundle,
      playbooks: { new_lead_response: newLeadPlaybook },
      trustState: { levels: { respond: trustRespond } },
      model,
      dispatchFn,
      now: Date.now(),
      leadProgress: () => ({ playbook: "new_lead_response", lastStepIndex: -1, elapsedSince: 0 }),
    },
  };
}

const active: Tenant = {
  id: "t1", name: "Karizma", region: "TR", vertical_bundle_id: "barber", status: "active",
  created_at: new Date().toISOString(),
};
const paused: Tenant = { ...active, status: "paused" };

test("a paused tenant produces zero actions", async () => {
  const { deps, dispatchFn } = baseDeps(2);
  await deps.store.insert(makeLead());
  await tick(paused, deps);

  expect(dispatchFn).not.toHaveBeenCalled();
  expect(await import("@/core/ledger/ledger").then((m) => m.ledger.getForTenant(deps.db, "t1"))).toHaveLength(0);
});

test("active tenant, untrusted action → gate_request, no dispatch", async () => {
  const { deps, dispatchFn } = baseDeps(0); // respond not yet autonomous
  await deps.store.insert(makeLead());
  await tick(active, deps);

  const { ledger } = await import("@/core/ledger/ledger");
  const entries = await ledger.getForTenant(deps.db, "t1");
  expect(entries.map((e) => e.action_type)).toEqual(["decide", "gate_request"]);
  expect(dispatchFn).not.toHaveBeenCalled();
});

test("active tenant, trusted + confident action → dispatch, no gate_request", async () => {
  const { deps, dispatchFn } = baseDeps(2); // respond autonomous, confidence 0.9 ≥ 0.7
  await deps.store.insert(makeLead());
  await tick(active, deps);

  const { ledger } = await import("@/core/ledger/ledger");
  const entries = await ledger.getForTenant(deps.db, "t1");
  expect(entries.map((e) => e.action_type)).toEqual(["decide"]);
  expect(dispatchFn).toHaveBeenCalledTimes(1);
  const intent = (dispatchFn.mock.calls[0] as unknown as [{ target: string; payload: { text?: string } }])[0];
  expect(intent.target).toBe("31640001122");
  expect(intent.payload.text).toContain("morgen");
});
