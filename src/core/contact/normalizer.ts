import type { ContactEvent } from "./types";

// A normalizer maps a channel's raw provider payload into the canonical
// ContactEvent. Adding a channel = one normalizer file + one register call;
// NO downstream file changes (spec §4.2 invariant).
export type NormalizerFn = (raw: unknown, tenant_id: string) => ContactEvent;

const registry = new Map<string, NormalizerFn>();

export function registerNormalizer(channel: string, fn: NormalizerFn): void {
  registry.set(channel, fn);
}

export function normalize(channel: string, raw: unknown, tenant_id: string): ContactEvent {
  const fn = registry.get(channel);
  if (!fn) throw new Error(`No normalizer registered for channel: ${channel}`);
  return fn(raw, tenant_id);
}
