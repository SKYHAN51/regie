import { canonical } from "@/core/ledger/canonical";
import { expect, test } from "vitest";

test("canonical sorts keys deterministically", () => {
  expect(canonical({ b: 1, a: 2 })).toBe(canonical({ a: 2, b: 1 }));
  expect(canonical({ a: 2, b: 1 })).toBe('{"a":2,"b":1}');
});

test("canonical is stable for nested objects and arrays", () => {
  expect(canonical({ x: [{ q: 1, p: 2 }] })).toBe('{"x":[{"p":2,"q":1}]}');
});
