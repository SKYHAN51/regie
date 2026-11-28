// @vitest-environment node
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { loadBundle } from "@/core/bundle/loader";
import { buildPrompt } from "@/core/brain/prompt";

// 2026-12-02: the model copies the punctuation of its prompt, and the bots should not write em-dashes.
const dir = resolve(process.cwd(), "bundles");
for (const file of readdirSync(dir).filter((f) => f.endsWith(".yaml"))) {
  test(`the system prompt from ${file} contains no em-dash`, () => {
    const { system } = buildPrompt({ bundle: loadBundle(resolve(dir, file)) } as never);
    expect(system).not.toContain("—");
  });
}
