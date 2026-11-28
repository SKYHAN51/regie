import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { canonicalV2 } from "./canonical";
import { verifyEntries } from "./ledger";
import type { LedgerEntry } from "./types";

// Phase 3 (spec 4.6): anchoring. The head of a tenant's chain, signed with Ed25519. Anyone may save a
// checkpoint; a later rewrite of the chain, even one that re-hashes everything consistently, then
// contradicts it. The key lives outside the database, so database access alone cannot forge one.

export interface Checkpoint {
  tenant_id: string;
  seq: number;
  head_hash: string;
  ts: string;
  sig: string; // base64 Ed25519 over the canonical form of the other four fields
}

const body = (cp: Omit<Checkpoint, "sig">) =>
  Buffer.from(canonicalV2({ tenant_id: cp.tenant_id, seq: cp.seq, head_hash: cp.head_hash, ts: cp.ts }));

export function signCheckpoint(
  head: { tenant_id: string; seq: number; head_hash: string },
  privateKeyPem: string,
  now: number = Date.now(),
): Checkpoint {
  const unsigned = { ...head, ts: new Date(now).toISOString() };
  const sig = sign(null, body(unsigned), createPrivateKey(privateKeyPem)).toString("base64");
  return { ...unsigned, sig };
}

export function verifyCheckpointSignature(cp: Checkpoint, publicKeyPem: string): boolean {
  try {
    return verify(null, body(cp), createPublicKey(publicKeyPem), Buffer.from(cp.sig, "base64"));
  } catch {
    return false;
  }
}

export type CheckpointReason = "signature" | "truncated" | "rewritten" | "chain";

/** The signature, the entry at the checkpoint's seq, and the chain itself, in that order. */
export function verifyAgainstCheckpoint(
  entries: LedgerEntry[],
  cp: Checkpoint,
  publicKeyPem: string,
  opts: { legacyUntilSeq?: number } = {},
): { ok: true } | { ok: false; reason: CheckpointReason } {
  if (!verifyCheckpointSignature(cp, publicKeyPem)) return { ok: false, reason: "signature" };
  const at = entries.find((e) => e.seq === cp.seq);
  if (!at) return { ok: false, reason: "truncated" };
  if (at.hash !== cp.head_hash) return { ok: false, reason: "rewritten" };
  if (!verifyEntries(entries, opts).ok) return { ok: false, reason: "chain" };
  return { ok: true };
}
