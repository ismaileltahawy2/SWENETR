import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const apiDirectory = join(import.meta.dir, "../src/lib/api");
const apiFiles = readdirSync(apiDirectory)
  .filter((name) => name.endsWith(".functions.ts"))
  .sort()
  .map((name) => ({
    name,
    source: readFileSync(join(apiDirectory, name), "utf8"),
  }));
const identityContext = readFileSync(
  join(import.meta.dir, "../src/lib/server/identity-context.server.ts"),
  "utf8",
);

describe("server-function same-origin boundary", () => {
  test("every exported API POST handler validates the request origin before processing", () => {
    const endpoints: Array<{ file: string; name: string; handler: string }> = [];
    for (const file of apiFiles) {
      const declarations = [...file.source.matchAll(/^export const ([A-Za-z0-9_]+)\s*=\s*createServerFn\(\{\s*method:\s*["']POST["']\s*\}\)/gm)];
      for (const declaration of declarations) {
        const start = declaration.index ?? -1;
        const next = file.source.indexOf("\nexport const ", start + declaration[0].length);
        const handler = file.source.slice(start, next < 0 ? file.source.length : next);
        endpoints.push({ file: file.name, name: declaration[1], handler });
      }
    }
    expect(endpoints.length).toBeGreaterThan(0);
    for (const endpoint of endpoints) {
      expect(endpoint.handler, endpoint.file + ":" + endpoint.name)
        .toContain("requireSameOriginRequest()");
      expect(endpoint.handler, endpoint.file + ":" + endpoint.name)
        .toContain(".handler(async");
    }
  });

  test("the shared validator rejects absent, unsupported, and mismatched origins", () => {
    expect(identityContext).toContain('getRequestHeader("origin")');
    expect(identityContext).toContain('getRequestHeader("host")');
    expect(identityContext).toContain("if (!origin || !host)");
    expect(identityContext).toContain('parsed.protocol !== "https:"');
    expect(identityContext).toContain('parsed.protocol !== "http:"');
    expect(identityContext).toContain("originHost !== host.toLowerCase()");
  });
});
