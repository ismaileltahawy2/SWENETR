import { readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const migrationDirectory = resolve("migrations");
const files = readdirSync(migrationDirectory).filter((name) => name.endsWith(".sql")).sort();
const prefixOwners = new Map();

for (const name of files) {
  const match = /^(\d{4})_([a-z0-9][a-z0-9_-]*)\.sql$/i.exec(name);
  if (!match) {
    throw new Error(`Invalid migration filename: ${name}`);
  }
  const path = join(migrationDirectory, name);
  if (!statSync(path).isFile()) {
    throw new Error(`Migration entry is not a regular file: ${name}`);
  }
  const prefix = match[1];
  const previous = prefixOwners.get(prefix);
  if (previous) {
    throw new Error(`Duplicate migration sequence ${prefix}: ${previous} and ${name}`);
  }
  prefixOwners.set(prefix, name);
}

if (files.length === 0) {
  throw new Error("No SQL migrations were found");
}

for (let index = 0; index < files.length; index += 1) {
  const expected = String(index + 1).padStart(4, "0");
  const actual = files[index].slice(0, 4);
  if (actual !== expected) {
    throw new Error(`Migration sequence gap: expected ${expected}, found ${actual} (${files[index]})`);
  }
}

process.stdout.write(`Migration sequence check passed (${files.length} unique migrations).\n`);
