import { defineConfig } from "vitest/config";

// So tests can import the page's own modules, which use "@/".
export default defineConfig({ resolve: { tsconfigPaths: true } });
