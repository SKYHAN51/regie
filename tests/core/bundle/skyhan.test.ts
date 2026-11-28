import { resolve } from "node:path";
import { loadBundle } from "@/core/bundle/loader";
import { expect, test } from "vitest";

// Customer #0 (the founder) — his own inbound as the first live tenant.
test("skyhan founder bundle loads, uses telegram, gates proactive actions", () => {
  const b = loadBundle(resolve(__dirname, "../../../bundles/skyhan.yaml"));

  expect(b.id).toBe("skyhan");
  expect(b.channels.map((c) => c.type)).toContain("telegram");
  // priceless consultancy services are valid (price omitted).
  expect(b.knowledge.services.every((s) => s.price === undefined)).toBe(true);
  // proactive actions start gated regardless of trust.
  expect(b.policy.always_gate).toContain("reactivate");
  expect(b.playbooks).toEqual(["new_lead_response", "dormant_reactivation"]);
});
