// @vitest-environment node
import { generateKeyPairSync } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { checkpointKeys } from "@/server/checkpoint";

// Phase 3 (spec 4.6): the key comes from the environment, where PEM newlines are often escaped.
afterEach(() => vi.unstubAllEnvs());

test("no key configured means no checkpoints (the endpoint answers 503, never unsigned)", () => {
  vi.stubEnv("REGIE_CHECKPOINT_PRIVATE_KEY", "");
  expect(checkpointKeys()).toBeNull();
});

test("reads a PEM with escaped newlines and derives the public key from it", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pemText = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
  vi.stubEnv("REGIE_CHECKPOINT_PRIVATE_KEY", pemText.replace(/\n/g, "\n"));
  const keys = checkpointKeys()!;
  expect(keys.publicPem).toBe(publicKey.export({ type: "spki", format: "pem" }));
  expect(keys.privatePem).toBe(pemText);
});

test("a malformed key is treated as not configured", () => {
  vi.stubEnv("REGIE_CHECKPOINT_PRIVATE_KEY", "not a key");
  expect(checkpointKeys()).toBeNull();
});
