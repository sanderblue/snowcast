import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// Production: a static export (out/) that the Nest API serves, so the whole app is one service on one origin.
// Development: `next dev` proxies /api/* to the Nest dev server.
export default function config(phase: string): NextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) return { output: "export" };
  return {
    rewrites: async () => [
      { source: "/api/:path*", destination: `${process.env.API_URL ?? "http://127.0.0.1:3001"}/api/:path*` },
    ],
  };
}
