import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { isSameOriginRequest } from "../src/lib/server/same-origin.server";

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
  test("every exported API POST handler validates origin before auth, bindings, or database access", () => {
    const endpoints: Array<{ file: string; name: string; handler: string }> = [];
    for (const file of apiFiles) {
      const declarations = [
        ...file.source.matchAll(
          /^export const ([A-Za-z0-9_]+)\\s*=\\s*createServerFn\\(\\{\\s*method:\\s*["']POST["']\\s*\\}\\)/gm,
        ),
      ];
      for (const declaration of declarations) {
        const start = declaration.index ?? -1;
        const next = file.source.indexOf("\\nexport const ", start + declaration[0].length);
        const handler = file.source.slice(start, next < 0 ? file.source.length : next);
        endpoints.push({ file: file.name, name: declaration[1], handler });
      }
    }

    expect(endpoints.length).toBe(48);
    const sensitiveOperations = [
      "currentUser(",
      "requireDb(",
      "requireDatabase(",
      "bindings(",
      "requestIp(",
      "setSessionCookie(",
      "db.prepare(",
      "requireConfiguredOwner(",
      "requireAuthenticatedAgentReviewer(",
    ];

    for (const endpoint of endpoints) {
      const label = endpoint.file + ":" + endpoint.name;
      const guardIndex = endpoint.handler.indexOf("requireSameOriginRequest()");
      expect(guardIndex, label + " must include the shared origin guard").toBeGreaterThanOrEqual(0);
      expect(endpoint.handler, label).toContain(".handler(async");

      for (const operation of sensitiveOperations) {
        const operationIndex = endpoint.handler.indexOf(operation);
        if (operationIndex >= 0) {
          expect(guardIndex, label + " must validate origin before " + operation)
            .toBeLessThan(operationIndex);
        }
      }
    }
  });

  test("the shared validator uses the actual incoming request URL, not Host alone", () => {
    expect(identityContext).toContain('getRequestHeader("origin")');
    expect(identityContext).toContain("getRequest().url");
    expect(identityContext).toContain("isSameOriginRequest(origin, requestUrl)");
    expect(identityContext).not.toContain('getRequestHeader("host")');
  });

  test("accepts only the exact same HTTP origin", () => {
    expect(isSameOriginRequest("https://shop.example", "https://shop.example/_serverFn/a")).toBe(true);
    expect(isSameOriginRequest("http://localhost:5173", "http://localhost:5173/_serverFn/a")).toBe(true);
  });

  test("rejects same-host scheme changes and port changes", () => {
    expect(isSameOriginRequest("http://shop.example", "https://shop.example/_serverFn/a")).toBe(false);
    expect(isSameOriginRequest("https://shop.example", "http://shop.example/_serverFn/a")).toBe(false);
    expect(isSameOriginRequest("https://shop.example:444", "https://shop.example/_serverFn/a")).toBe(false);
  });

  test("rejects missing, opaque, malformed, credentialed, and non-origin header values", () => {
    expect(isSameOriginRequest(null, "https://shop.example/_serverFn/a")).toBe(false);
    expect(isSameOriginRequest("", "https://shop.example/_serverFn/a")).toBe(false);
    expect(isSameOriginRequest("null", "https://shop.example/_serverFn/a")).toBe(false);
    expect(isSameOriginRequest("javascript://shop.example", "https://shop.example/_serverFn/a")).toBe(false);
    expect(isSameOriginRequest("https://user@shop.example", "https://shop.example/_serverFn/a")).toBe(false);
    expect(isSameOriginRequest("https://shop.example/path", "https://shop.example/_serverFn/a")).toBe(false);
    expect(isSameOriginRequest("https://other.example", "https://shop.example/_serverFn/a")).toBe(false);
    expect(isSameOriginRequest("https://shop.example", "not-an-absolute-url")).toBe(false);
  });
});
