import { expect, test } from "bun:test";
import {
  isExactMerchantProductCreationReplay,
  type MerchantProductCreationReplayEvidence,
} from "../src/lib/commerce/merchant-product-creation-idempotency";

const original: MerchantProductCreationReplayEvidence = {
  owner_id: "merchant-1",
  creation_payload_hash: "A".repeat(43) + "=",
  canonical_product_id: "canonical-1",
  expected_canonical_product_id: "canonical-1",
};

test("exact creation replay is bound to the owner, immutable payload fingerprint and canonical identity", () => {
  expect(isExactMerchantProductCreationReplay(original, {
    ownerId: "merchant-1",
    payloadHash: "A".repeat(43) + "=",
  })).toBe(true);
});

test("creation replay rejects a changed original payload even when the key is unchanged", () => {
  expect(isExactMerchantProductCreationReplay(original, {
    ownerId: "merchant-1",
    payloadHash: "B".repeat(43) + "=",
  })).toBe(false);
});

test("creation replay rejects another merchant and a mismatched canonical identity binding", () => {
  expect(isExactMerchantProductCreationReplay(original, {
    ownerId: "merchant-2",
    payloadHash: "A".repeat(43) + "=",
  })).toBe(false);
  expect(isExactMerchantProductCreationReplay({
    ...original,
    expected_canonical_product_id: "canonical-other",
  }, {
    ownerId: "merchant-1",
    payloadHash: "A".repeat(43) + "=",
  })).toBe(false);
});

test("creation replay fails closed for missing or legacy receipt evidence", () => {
  expect(isExactMerchantProductCreationReplay(null, {
    ownerId: "merchant-1",
    payloadHash: "A".repeat(43) + "=",
  })).toBe(false);
  expect(isExactMerchantProductCreationReplay({
    ...original,
    creation_payload_hash: null,
  }, {
    ownerId: "merchant-1",
    payloadHash: "A".repeat(43) + "=",
  })).toBe(false);
});

test("replay evidence intentionally excludes mutable product listing and inventory fields", () => {
  // Title, description, price, stock, status and deleted_at are deliberately
  // absent from the evidence contract; they may legitimately change later.
  expect(Object.keys(original).sort()).toEqual([
    "canonical_product_id",
    "creation_payload_hash",
    "expected_canonical_product_id",
    "owner_id",
  ]);
});
