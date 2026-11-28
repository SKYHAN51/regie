import { evaluateGraduation } from "@/core/trust/trust";
import type { GateAction } from "@/core/trust/types";
import { expect, test } from "vitest";

const approvals = (n: number) =>
  Array.from({ length: n }, () => ({ action_type: "respond" as GateAction, approved: true }));

test("proposes promotion at >=90% over >=8 samples", () => {
  const hist = [...approvals(9), { action_type: "respond" as GateAction, approved: false }]; // 90%
  expect(evaluateGraduation(hist, "respond", 1).propose).toBe(2);
});

test("no promotion below sample floor", () => {
  expect(evaluateGraduation(approvals(3), "respond", 1).propose).toBeNull();
});

test("proposes demotion on rejection spike", () => {
  const hist = [
    { action_type: "respond" as GateAction, approved: false },
    { action_type: "respond" as GateAction, approved: false },
    { action_type: "respond" as GateAction, approved: false },
    ...approvals(7),
  ];
  expect(evaluateGraduation(hist, "respond", 2).propose).toBe(1);
});

test("promotion caps at 3", () => {
  expect(evaluateGraduation(approvals(20), "respond", 3).propose).toBeNull();
});
