import { resolve } from "node:path";
import { runFollowups } from "@/core/followup/followup";
import { makeLedger, ledger } from "@/core/ledger/ledger";
import { makeLeadStore } from "@/core/lead/store";
import { loadBundle } from "@/core/bundle/loader";
import type { Tenant } from "@/core/tenant/types";
import type { Lead } from "@/core/lead/types";
import type { ModelClient } from "@/core/brain/types";
import { expect, test, vi } from "vitest";

const bundle = loadBundle(resolve(__dirname, "../../../bundles/skyhan.yaml"));
const tenant: Tenant = {
  id: "t1", name: "SKYHAN", region: "EU", vertical_bundle_id: "skyhan", status: "active",
  created_at: new Date().toISOString(),
};
const model: ModelClient = {
  async complete() {
    return JSON.stringify({
      intent: "respond",
      draft: { channel: "telegram", text: "Hoi! Nog vragen? Ik denk graag mee 👋" },
      confidence: 0.8,
      rationale: "Lead is stil na de eerste reactie; zachte follow-up.",
    });
  },
};

const HOUR = 3600_000;
const now = Date.now();
const config = { followupAfterMs: 24 * HOUR, expireAfterMs: 72 * HOUR };

function lead(state: Lead["state"], updatedMsAgo: number): Lead {
  return {
    id: `lead-${state}`, tenant_id: "t1", contact_external_id: "555",
    state, channel_first_seen: "telegram",
    created_at: new Date(now - updatedMsAgo).toISOString(),
    updated_at: new Date(now - updatedMsAgo).toISOString(),
  };
}

test("a RESPONDED lead silent past the delay gets a gated follow-up and moves to NURTURING", async () => {
  const { db } = makeLedger();
  const store = makeLeadStore();
  await store.insert(lead("RESPONDED", 25 * HOUR));
  const dispatchFn = vi.fn(async () => {});
  const onNudge = vi.fn(async () => {});

  const res = await runFollowups(tenant, { db, store, bundle, trustState: { levels: { respond: 0 } }, model, dispatchFn, now, config, onNudge });

  expect(res.nudged).toBe(1);
  expect(dispatchFn).not.toHaveBeenCalled(); // gated at trust 0
  expect(onNudge).toHaveBeenCalledTimes(1);
  const types = (await ledger.getForTenant(db, "t1")).map((e) => e.action_type);
  expect(types).toEqual(["decide", "gate_request", "state_change"]);
  expect(store._all()[0].state).toBe("NURTURING");
});

test("a RESPONDED lead still within the delay is left alone", async () => {
  const { db } = makeLedger();
  const store = makeLeadStore();
  await store.insert(lead("RESPONDED", 2 * HOUR));
  const res = await runFollowups(tenant, { db, store, bundle, trustState: { levels: {} }, model, dispatchFn: vi.fn(async () => {}), now, config });
  expect(res).toEqual({ nudged: 0, expired: 0 });
  expect(store._all()[0].state).toBe("RESPONDED");
});

test("a NURTURING lead silent past the expiry becomes LOST (no message)", async () => {
  const { db } = makeLedger();
  const store = makeLeadStore();
  await store.insert(lead("NURTURING", 80 * HOUR));
  const dispatchFn = vi.fn(async () => {});
  const res = await runFollowups(tenant, { db, store, bundle, trustState: { levels: {} }, model, dispatchFn, now, config });
  expect(res.expired).toBe(1);
  expect(dispatchFn).not.toHaveBeenCalled();
  expect(store._all()[0].state).toBe("LOST");
});

test("a paused tenant does nothing", async () => {
  const { db } = makeLedger();
  const store = makeLeadStore();
  await store.insert(lead("RESPONDED", 99 * HOUR));
  const res = await runFollowups({ ...tenant, status: "paused" }, { db, store, bundle, trustState: { levels: {} }, model, dispatchFn: vi.fn(async () => {}), now, config });
  expect(res).toEqual({ nudged: 0, expired: 0 });
  expect(await ledger.getForTenant(db, "t1")).toHaveLength(0);
});
