import { resolve } from "node:path";
import { loadBundle } from "@/core/bundle/loader";
import { expect, test } from "vitest";

// The moat's proof (spec §5.2, plan Task 8.2). A brand-new vertical is onboarded
// by DATA ALONE: the same loader, the same policy derivation, the same three
// playbooks — no new code path. The git-level guarantee (`git diff src/core` == 0
// after adding a bundle) is checked in CI/onboarding; this test proves the
// data-only bundle is fully functional through the unchanged core.
test("a new vertical (nagelstudio) loads and derives policy with zero core changes", () => {
  const b = loadBundle(resolve(__dirname, "../../../bundles/nagelstudio.yaml"));

  expect(b.id).toBe("nagelstudio");
  expect(b.knowledge.services.map((s) => s.name)).toContain("Gellak");
  // policy is DERIVED from the bundle's compliance profile — no per-vertical code.
  expect(b.policy.always_gate).toEqual(["reactivate", "propose_booking"]);
  // same playbook primitives a barber uses, no new ones invented.
  expect(b.playbooks).toEqual(["no_show_rebook", "dormant_reactivation", "new_lead_response"]);
});
