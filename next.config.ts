import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Bundles are read from disk at runtime (loadBundle). Ensure the folder is
  // traced into the serverless function output on Vercel.
  outputFileTracingIncludes: {
    "/api/ingest/**": ["./bundles/**"],
    "/api/tick/**": ["./bundles/**"],
  },
};

export default nextConfig;
