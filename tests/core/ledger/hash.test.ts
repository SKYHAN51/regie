import { entryHash, GENESIS_HASH } from "@/core/ledger/hash";
import { expect, test } from "vitest";

test("hash is deterministic and chains on prevHash", () => {
  const e = { seq: 1, action_type: "observe", output: { a: 1 } };
  const h1 = entryHash(e, GENESIS_HASH);
  const h2 = entryHash(e, GENESIS_HASH);
  expect(h1).toBe(h2);
  expect(h1).toMatch(/^[0-9a-f]{64}$/);
  expect(entryHash(e, "different")).not.toBe(h1);
});
