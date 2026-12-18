import type { NextConfig } from "next";

// A static site (out/) for GitHub Pages. BASE_PATH is "/<repo>" when served from username.github.io/<repo>,
// and empty on a custom domain; the deploy workflow sets it.
const nextConfig: NextConfig = {
  output: "export",
  basePath: process.env.BASE_PATH || undefined,
};

export default nextConfig;
