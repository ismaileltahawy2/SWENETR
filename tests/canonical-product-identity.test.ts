import { expect, test } from "bun:test";
import { createCanonicalProductKey } from "../src/lib/commerce/canonical-product-identity";

const base = {
  brand: "  Acme  ",
  model: "Phone  X",
  manufacturingYear: "2025",
  variant: "128 GB",
  capacitySpec: "128 GB",
  memorySpec: "8 GB",
  color: "Black",
  condition: "new" as const,
  regionVersion: "Global",
  barcode: "0012345678905",
};

test("canonical identity normalizes Unicode compatibility forms, case and whitespace", () => {
  expect(createCanonicalProductKey(base)).toBe(createCanonicalProductKey({
    ...base,
    brand: "acme",
    model: "PHONE X",
    variant: "128   GB",
    capacitySpec: "128 GB",
    memorySpec: "8 GB",
    color: " black ",
    regionVersion: "GLOBAL",
  }));
});

test("different or missing exact specifications do not collide", () => {
  const key = createCanonicalProductKey(base);
  expect(createCanonicalProductKey({ ...base, model: "Phone X Pro" })).not.toBe(key);
  expect(createCanonicalProductKey({ ...base, memorySpec: "12 GB" })).not.toBe(key);
  expect(createCanonicalProductKey({ ...base, regionVersion: "EU" })).not.toBe(key);
  expect(createCanonicalProductKey({ ...base, barcode: "" })).not.toBe(key);
});

test("manufacturing year is part of canonical product identity", () => {\n  expect(createCanonicalProductKey(base)).not.toBe(\n    createCanonicalProductKey({ ...base, manufacturingYear: "2024" }),\n  );\n  expect(createCanonicalProductKey(base)).not.toBe(\n    createCanonicalProductKey({ ...base, manufacturingYear: "" }),\n  );\n});\n\ntest("barcode leading zeros remain significant", () => {
  expect(createCanonicalProductKey(base)).not.toBe(
    createCanonicalProductKey({ ...base, barcode: "12345678905" }),
  );
});
