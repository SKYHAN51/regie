import { resolve } from "node:path";
import { loadBundle } from "@/core/bundle/loader";
import { expect, test } from "vitest";

test("the demo bundle parses without throwing", () => {
  const bundle = loadBundle(resolve(process.cwd(), "bundles", "demo.yaml"));
  expect(bundle.id).toBe("demo");
  expect(bundle.knowledge.faqs?.length).toBeGreaterThan(0);
  expect(bundle.playbooks).toContain("new_lead_response");
});
