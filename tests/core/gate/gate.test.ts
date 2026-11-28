import { requiresHumanGate } from "@/core/gate/gate";
import type { TrustState } from "@/core/trust/types";
import { expect, test } from "vitest";

const policy = { min_confidence: { respond: 0.6 }, always_gate: ["reactivate"] as string[] };

test("gate when trust below autonomous threshold", () => {
  const trust: TrustState = { levels: { respond: 1 } };
  expect(requiresHumanGate("respond", trust, 0.9, policy)).toBe(true);
});

test("gate when confidence below min", () => {
  const trust: TrustState = { levels: { respond: 2 } };
  expect(requiresHumanGate("respond", trust, 0.5, policy)).toBe(true);
});

test("gate when action is always-gated", () => {
  const trust: TrustState = { levels: { reactivate: 3 } };
  expect(requiresHumanGate("reactivate", trust, 0.99, policy)).toBe(true);
});

test("no gate when trusted, confident, not always-gated", () => {
  const trust: TrustState = { levels: { respond: 2 } };
  expect(requiresHumanGate("respond", trust, 0.9, policy)).toBe(false);
});
