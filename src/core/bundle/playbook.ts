import { load as parseYaml } from "js-yaml";

// Playbook DSL (spec §5.1). A playbook is a triggered, stepped sequence.
// The interpreter is PURE and defines NO new primitives per vertical — a bundle
// composes the fixed action set. Make-or-break piece #2 of the "few touches" promise.

export type PlaybookActionName = "message" | "voice_call" | "wait" | "schedule" | "tag";

export interface PlaybookStep {
  wait?: string;              // e.g. "2h", "24h", "720h"
  action?: PlaybookActionName;
  channel?: string;
  goal?: string;
  gate?: "inherit" | "force_gate" | "no_gate";
  skip_if?: string;
}

export interface Playbook {
  playbook: string;
  trigger: { on: string; to?: string; where?: string };
  steps: PlaybookStep[];
  stop_when?: string;
}

export interface StepContext {
  now: number;
  lastStepIndex: number; // index of the last completed step (-1 if none)
  elapsedSince: number;  // seconds since the last completed step
}

export function parsePlaybook(yaml: string): Playbook {
  const p = parseYaml(yaml) as Playbook;
  if (!p || typeof p.playbook !== "string" || !Array.isArray(p.steps)) {
    throw new Error("Invalid playbook: missing 'playbook' name or 'steps'.");
  }
  return p;
}

const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
function parseDuration(d: string): number {
  const m = String(d).match(/^(\d+)([smhd])$/);
  return m ? Number(m[1]) * UNIT_SECONDS[m[2]] : 0;
}

// Safe condition evaluator — NO eval. Supports: `state in [A, B]`,
// `field == 'X'`, and `&&`. Reads from a small context (lead state, optional reason).
function evalCond(expr: string | undefined, ctx: { state?: string; reason?: string }): boolean {
  if (!expr) return false;
  return expr.split("&&").every((part) => evalAtom(part.trim(), ctx));
}
function evalAtom(atom: string, ctx: { state?: string; reason?: string }): boolean {
  const inMatch = atom.match(/^state\s+in\s+\[(.+)\]$/i);
  if (inMatch) {
    const vals = inMatch[1].split(",").map((s) => s.trim().replace(/['"]/g, ""));
    return ctx.state != null && vals.includes(ctx.state);
  }
  const eqMatch = atom.match(/^(\w+)\s*==\s*['"]?([^'"]+)['"]?$/);
  if (eqMatch) {
    const [, field, val] = eqMatch;
    return (ctx as Record<string, string | undefined>)[field] === val;
  }
  return false;
}

/**
 * The pure interpreter. Given where a lead is in a playbook (`lastStepIndex`)
 * and elapsed time, returns the next DUE action, or done.
 *
 * Semantics of `skip_if` (documented v1 decision): when a step's `skip_if` is
 * true, the playbook run is considered COMPLETE (done) — in these follow-up
 * playbooks a skip condition means the lead already progressed (e.g. RESPONDED),
 * so no further escalation is warranted. `stop_when` likewise ends the run.
 */
export function nextStep(
  pb: Playbook,
  lead: { state: string; reason?: string },
  ctx: StepContext,
): { action: PlaybookStep | null; index: number; done: boolean } {
  if (evalCond(pb.stop_when, lead)) {
    return { action: null, index: ctx.lastStepIndex, done: true };
  }
  let remaining = ctx.elapsedSince;
  for (let i = ctx.lastStepIndex + 1; i < pb.steps.length; i++) {
    const step = pb.steps[i];
    if (step.skip_if && evalCond(step.skip_if, lead)) {
      return { action: null, index: i, done: true };
    }
    if (step.wait != null) {
      const w = parseDuration(step.wait);
      if (remaining < w) return { action: null, index: i - 1, done: false }; // not due yet
      remaining -= w;
      continue;
    }
    if (step.action) {
      return { action: step, index: i, done: false };
    }
  }
  return { action: null, index: pb.steps.length - 1, done: true }; // playbook exhausted
}
