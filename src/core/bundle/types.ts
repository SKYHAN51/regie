import type { GatePolicy } from "../gate/gate";

// Vertical bundle (spec §5) — declarative DATA, not code. Onboarding a sector =
// authoring one bundle. The loader (loader.ts) parses+validates YAML into this.
export interface BundleService {
  name: string;
  price?: number;
  duration_min?: number;
}

export interface ComplianceProfile {
  region: "EU" | "TR";
  consent_required: boolean;
  retention_days: number;
  default_gates: string[];
}

export interface VerticalBundle {
  id: string;
  name: string;
  locale: string;
  knowledge: {
    services: BundleService[];
    hours?: string;
    faqs?: { q: string; a: string }[];
    policies?: string[];
  };
  voice: {
    tone: string;
    language: string;
    sample_messages: string[];
  };
  channels: { type: string; number_ref?: string; forward_ref?: string }[];
  compliance_profile: ComplianceProfile;
  playbooks: string[];
  value_defaults?: { average_ticket?: number };
  // Gate policy for the human-gate engine (derived from compliance_profile +
  // optional overrides by the loader). Same shape gate.ts consumes.
  policy: GatePolicy;
}
