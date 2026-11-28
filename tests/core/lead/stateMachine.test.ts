import { canTransition } from "@/core/lead/stateMachine";
import type { LeadState } from "@/core/lead/types";
import { expect, test } from "vitest";

const LEGAL: [LeadState, LeadState][] = [
  ["NEW", "RESPONDED"],
  ["RESPONDED", "NURTURING"],
  ["RESPONDED", "BOOKED"],
  ["NURTURING", "BOOKED"],
  ["NURTURING", "LOST"],
  ["BOOKED", "WON"],
  ["BOOKED", "DORMANT"],
  ["WON", "DORMANT"],
  ["DORMANT", "RESPONDED"],
];

test("legal transitions allowed", () => {
  for (const [f, t] of LEGAL) expect(canTransition(f, t)).toBe(true);
});

test("owner override to LOST allowed from any state", () => {
  const states: LeadState[] = ["NEW", "RESPONDED", "NURTURING", "BOOKED", "WON", "DORMANT"];
  for (const s of states) expect(canTransition(s, "LOST")).toBe(true);
});

test("illegal transition rejected", () => {
  expect(canTransition("NEW", "WON")).toBe(false);
  expect(canTransition("LOST", "RESPONDED")).toBe(false);
});
