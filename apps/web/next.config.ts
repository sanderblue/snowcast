import type { NextConfig } from "next";

// A static site (out/) for GitHub Pages. BASE_PATH is "/<repo>" when served from username.github.io/<repo>,
// and empty on a custom domain; the deploy workflow sets it.
const nextConfig: NextConfig = {
  output: "export",
  basePath: process.env.BASE_PATH || undefined,
  env: { BASE_PATH: process.env.BASE_PATH ?? "" },
  // Unreleased pages are named page.draft.tsx: `next dev` serves them, a build leaves them out. Rename to page.tsx to release.
  pageExtensions: [...(process.env.NODE_ENV === "development" ? ["draft.tsx"] : []), "tsx", "ts"],
  // The dev badge sits on top of the controls at the bottom of the 3D page.
  devIndicators: false,
};

export default nextConfig;
