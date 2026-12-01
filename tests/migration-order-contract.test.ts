import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const migrationDirectory = join(import.meta.dir, "../migrations");
const migrationNames = readdirSync(migrationDirectory)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();

function compareLikeWrangler(left: string, right: string): number {
  const leftPrefix = Number.parseInt(left.split("_")[0] ?? "", 10);
  const rightPrefix = Number.parseInt(right.split("_")[0] ?? "", 10);

  if (
    Number.isFinite(leftPrefix) &&
    Number.isFinite(rightPrefix) &&
    leftPrefix !== rightPrefix
  ) {
    return leftPrefix - rightPrefix;
  }
  if (Number.isFinite(leftPrefix) && !Number.isFinite(rightPrefix)) return -1;
  if (!Number.isFinite(leftPrefix) && Number.isFinite(rightPrefix)) return 1;
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

test("migration filenames keep a padded numeric prefix for deterministic ordering", () => {
  expect(migrationNames.length).toBeGreaterThan(0);
  for (const name of migrationNames) {
    expect(name).toMatch(/^\d{4,}_.*\.sql$/);
  }
});

test("SQLite lexical migration order matches the pinned Wrangler numeric order", () => {
  const wranglerOrder = [...migrationNames].sort(compareLikeWrangler);
  expect(migrationNames).toEqual(wranglerOrder);
});
