import { parsePlaybook, nextStep } from "@/core/bundle/playbook";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const pb = parsePlaybook(readFileSync("bundles/playbooks/no_show_rebook.yaml", "utf8"));

test("first due action is the whatsapp rebook after the 2h wait", () => {
  const r = nextStep(pb, { state: "DORMANT" } as never, { now: 0, lastStepIndex: -1, elapsedSince: 3 * 3600 });
  expect(r.action?.action).toBe("message");
  expect(r.action?.channel).toBe("whatsapp");
});

test("wait not yet satisfied returns no action", () => {
  const r = nextStep(pb, { state: "DORMANT" } as never, { now: 0, lastStepIndex: -1, elapsedSince: 30 * 60 });
  expect(r.action).toBeNull();
  expect(r.done).toBe(false);
});

test("stop_when short-circuits when booked", () => {
  const r = nextStep(pb, { state: "BOOKED" } as never, { now: 0, lastStepIndex: 0, elapsedSince: 999999 });
  expect(r.done).toBe(true);
});

test("skip_if prevents voice escalation when already responded", () => {
  // after the message (index 1), the wait-before-voice carries skip_if
  const r = nextStep(pb, { state: "RESPONDED" } as never, { now: 0, lastStepIndex: 1, elapsedSince: 25 * 3600 });
  expect(r.action?.action).not.toBe("voice_call");
  expect(r.done).toBe(true);
});
