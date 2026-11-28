import type { Lead, LeadState } from "./types";

// Legal transitions (spec §4.3). NO vertical-specific logic lives here.
const TABLE: Record<LeadState, LeadState[]> = {
  NEW: ["RESPONDED"],
  RESPONDED: ["NURTURING", "BOOKED"],
  NURTURING: ["BOOKED", "LOST"],
  BOOKED: ["WON", "DORMANT"],
  WON: ["DORMANT"],
  LOST: [],
  DORMANT: ["RESPONDED"],
};

export function canTransition(from: LeadState, to: LeadState): boolean {
  if (to === "LOST") return true; // owner override, allowed from any state
  return TABLE[from].includes(to);
}

export function transition(lead: Lead, to: LeadState): Lead {
  if (!canTransition(lead.state, to)) {
    throw new Error(`Illegal lead transition: ${lead.state} -> ${to}`);
  }
  return { ...lead, state: to, updated_at: new Date().toISOString() };
}
