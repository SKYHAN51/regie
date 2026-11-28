import { checkpointKeys } from "@/server/checkpoint";

// Phase 3 (spec 4.6): the public key that verifies every checkpoint (also in docs/checkpoint-public-key.pem).
export async function GET() {
  const keys = checkpointKeys();
  if (!keys) return new Response("checkpoints not configured\n", { status: 503 });
  return new Response(keys.publicPem, { headers: { "content-type": "application/x-pem-file; charset=utf-8" } });
}
