import { loadBundle } from "@/core/bundle/loader";
import { expect, test } from "vitest";

test("barber bundle loads and validates", () => {
  const b = loadBundle("bundles/barber.yaml");
  expect(b.id).toBe("barber");
  expect(b.voice.language).toBe("nl");
  expect(b.playbooks).toContain("no_show_rebook");
  expect(b.compliance_profile.region).toBe("EU");
  expect(b.value_defaults?.average_ticket).toBe(25);
});

test("loader derives gate policy from compliance_profile.default_gates", () => {
  const b = loadBundle("bundles/barber.yaml");
  expect(b.policy.always_gate).toContain("reactivate");
});

test("invalid bundle throws", () => {
  expect(() => loadBundle("bundles/__does_not_exist__.yaml")).toThrow();
});
