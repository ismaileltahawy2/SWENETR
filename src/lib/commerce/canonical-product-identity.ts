/**
 * Conservative canonical product identity key. Missing or differing specifications
 * intentionally do not match; false negatives are safer than paying an incorrect merchant.
 */
export type CanonicalProductSpec = {
  brand: string;
  model: string;
  manufacturingYear?: string;
  variant?: string;
  capacitySpec?: string;
  memorySpec?: string;
  color?: string;
  condition: "new" | "used" | "refurbished" | "other";
  regionVersion?: string;
  barcode?: string;
};

function normalizeSpec(value: string | undefined): string {
  return (value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

function normalizeBarcode(value: string | undefined): string {
  // Keep leading zeros and punctuation; normalize only Unicode form and outer whitespace.
  return (value ?? "").normalize("NFKC").trim();
}

export function createCanonicalProductKey(spec: CanonicalProductSpec): string {
  return JSON.stringify([
    normalizeSpec(spec.brand),
    normalizeSpec(spec.model),
    normalizeSpec(spec.manufacturingYear),
    normalizeSpec(spec.variant),
    normalizeSpec(spec.capacitySpec),
    normalizeSpec(spec.memorySpec),
    normalizeSpec(spec.color),
    normalizeSpec(spec.condition),
    normalizeSpec(spec.regionVersion),
    normalizeBarcode(spec.barcode),
  ]);
}
