import { defineConfig } from "vitest/config";

/**
 * Shared Vitest runner for the FNF workspaces.
 * The package test script invokes this file with the package directory as cwd.
 */
export default defineConfig({
  root: process.cwd(),
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
