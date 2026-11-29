/**
 * Shared Vitest defaults for the FNF and FNF React workspaces.
 * Keep the config file itself inside each package so Vitest resolves src/
 * relative to that package, while avoiding duplicated runner settings.
 */
export function packageVitestConfig() {
  return {
    test: {
      globals: true as const,
      environment: "node" as const,
      include: ["src/**/*.test.ts"],
    },
  };
}
