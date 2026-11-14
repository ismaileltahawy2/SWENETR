import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const sourceRoot = join(import.meta.dir, "../src");
const aiRoot = join(sourceRoot, "lib", "ai");

function collectSourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(path);
    return /\.(?:ts|tsx|js|jsx)$/.test(entry.name) ? [path] : [];
  });
}

function importedSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const pattern = /\b(?:from\s*|import\s*(?:\(\s*)?)["']([^"']+)["']/g;
  for (const match of source.matchAll(pattern)) specifiers.push(match[1]);
  return specifiers;
}

function resolvesToAiModule(importer: string, specifier: string): boolean {
  const target = specifier.startsWith("@/")
    ? resolve(sourceRoot, specifier.slice(2))
    : specifier.startsWith(".")
      ? resolve(dirname(importer), specifier)
      : null;
  if (!target) return /(?:^|\/)lib\/ai(?:\/|$)/.test(specifier);
  const relativeToAiRoot = relative(aiRoot, target);
  return relativeToAiRoot === "" ||
    (!relativeToAiRoot.startsWith(`..${sep}`) && relativeToAiRoot !== "..");
}

const routeAndComponentFiles = [
  ...collectSourceFiles(join(sourceRoot, "routes")),
  ...collectSourceFiles(join(sourceRoot, "components")),
];
const commerceFiles = collectSourceFiles(join(sourceRoot, "lib", "commerce"));

test("route and component code imports only the documented pure AI capability registry", () => {
  const violations: string[] = [];
  for (const file of routeAndComponentFiles) {
    const relativePath = relative(sourceRoot, file).split(sep).join("/");
    const source = readFileSync(file, "utf8");
    for (const specifier of importedSpecifiers(source)) {
      if (!resolvesToAiModule(file, specifier)) continue;
      const isDocumentedCapabilityPresentation =
        relativePath === "routes/ai.tsx" &&
        specifier === "@/lib/ai/capability-registry";
      if (!isDocumentedCapabilityPresentation) {
        violations.push(`${relativePath} -> ${specifier}`);
      }
    }
  }
  expect(violations).toEqual([]);
});

test("commerce domain modules never depend on AI orchestration or task ledgers", () => {
  const violations: string[] = [];
  for (const file of commerceFiles) {
    const relativePath = relative(sourceRoot, file).split(sep).join("/");
    const source = readFileSync(file, "utf8");
    for (const specifier of importedSpecifiers(source)) {
      if (resolvesToAiModule(file, specifier)) {
        violations.push(`${relativePath} -> ${specifier}`);
      }
    }
  }
  expect(violations).toEqual([]);
});
