import { createPrivateKey, createPublicKey } from "node:crypto";
import { env } from "@/config/env";

// Phase 3 (spec 4.6): the checkpoint key pair. Only the private key is configured
// (REGIE_CHECKPOINT_PRIVATE_KEY, PEM, newlines possibly escaped as \n); the public key is
// derived from it and is also committed in docs/checkpoint-public-key.pem.
export function checkpointKeys(): { privatePem: string; publicPem: string } | null {
  const raw = env("REGIE_CHECKPOINT_PRIVATE_KEY");
  if (!raw) return null;
  const privatePem = raw.includes("\\n") ? raw.replace(/\\n/g, "\n") : raw;
  try {
    const publicPem = createPublicKey(createPrivateKey(privatePem)).export({ type: "spki", format: "pem" }) as string;
    return { privatePem, publicPem };
  } catch {
    return null;
  }
}
