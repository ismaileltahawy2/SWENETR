/**
 * Shared Vitest runner for the FNF workspaces.
 * The package test script invokes this file with the package directory as cwd.
 * Plain config object avoids resolving Vitest from the repository root.
 */
export default {
  root: process.cwd(),
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
};
