import { readFileSync } from "node:fs";
import { load as parseYaml } from "js-yaml";
import { z } from "zod";
import type { VerticalBundle } from "./types";

// Validates the YAML shape (spec §5). The gate `policy` field is NOT authored in
// YAML — the loader derives it from compliance_profile so bundles stay clean.
const BundleYamlSchema = z.object({
  id: z.string(),
  name: z.string(),
  locale: z.string(),
  knowledge: z.object({
    services: z.array(z.object({ name: z.string(), price: z.number().optional(), duration_min: z.number().optional() })),
    hours: z.string().optional(),
    faqs: z.array(z.object({ q: z.string(), a: z.string() })).optional(),
    policies: z.array(z.string()).optional(),
  }),
  voice: z.object({
    tone: z.string(),
    language: z.string(),
    sample_messages: z.array(z.string()),
  }),
  channels: z.array(z.object({ type: z.string(), number_ref: z.string().optional(), forward_ref: z.string().optional() })),
  compliance_profile: z.object({
    region: z.enum(["EU", "TR"]),
    consent_required: z.boolean(),
    retention_days: z.number(),
    default_gates: z.array(z.string()),
  }),
  playbooks: z.array(z.string()),
  value_defaults: z.object({ average_ticket: z.number().optional() }).optional(),
});

export function loadBundle(path: string): VerticalBundle {
  const yaml = parseYaml(readFileSync(path, "utf8"));
  const v = BundleYamlSchema.parse(yaml);
  return {
    ...v,
    // Derive the gate policy: sensitive actions from default_gates start gated;
    // min_confidence left empty so the gate falls back to its 0.7 default.
    policy: { min_confidence: {}, always_gate: v.compliance_profile.default_gates },
  };
}
