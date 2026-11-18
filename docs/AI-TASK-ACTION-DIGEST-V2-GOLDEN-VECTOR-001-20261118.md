# AI Task Action Digest V2 — Golden Vector 001

**Date:** 2026-11-18  
**Status:** Test fixture specification; not production policy evidence and not an implementation test result.

## Purpose

Freeze one deterministic V2 action-digest vector before adding the V2 runtime function. The vector is deliberately synthetic: `commerce-ai-v1` is used only as a syntactically valid release identifier, and the all-`a` manifest digest is a fixture value. This does **not** approve, activate, or assert the digest of the candidate `commerce-ai-v1` manifest.

## Input envelope

The test input is a strict V2 read task with these values:

```json
{
  "schemaVersion": 2,
  "taskId": "11111111-1111-4111-8111-111111111111",
  "parentTaskId": null,
  "principal": { "kind": "human", "id": "owner-1" },
  "tenantId": "tenant-1",
  "intent": "read_customer_orders",
  "mode": "read",
  "resourceScope": [
    { "type": "customer_order", "id": "order-1", "tenantId": "tenant-1", "expectedVersion": "v3" },
    { "type": "customer_order", "id": "order-2", "tenantId": "tenant-1" }
  ],
  "capabilityIds": [
    "orders.customer.read-summary",
    "orders.customer.read-own"
  ],
  "policyReleaseId": "commerce-ai-v1",
  "policyManifestDigest": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "correlationId": "22222222-2222-4222-8222-222222222222",
  "createdAt": "2026-11-13T10:00:00.000Z",
  "expiresAt": "2026-11-13T10:05:00.000Z"
}
```

## Canonical projection

The canonical projection uses the fixed V1 field order, with `schemaVersion: 2` and the policy pair replacing `policyVersion`. It sorts capability IDs, preserves resource-scope order, normalizes absent optional fields to `null`, and omits `correlationId`.

Exact compact UTF-8 JSON (no trailing newline):

```json
{"schemaVersion":2,"taskId":"11111111-1111-4111-8111-111111111111","parentTaskId":null,"principal":{"kind":"human","id":"owner-1"},"tenantId":"tenant-1","intent":"read_customer_orders","mode":"read","resourceScope":[{"type":"customer_order","id":"order-1","tenantId":"tenant-1","expectedVersion":"v3"},{"type":"customer_order","id":"order-2","tenantId":"tenant-1","expectedVersion":null}],"capabilityIds":["orders.customer.read-own","orders.customer.read-summary"],"policyReleaseId":"commerce-ai-v1","policyManifestDigest":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","idempotencyKey":null,"approvalRef":null,"createdAt":"2026-11-13T10:00:00.000Z","expiresAt":"2026-11-13T10:05:00.000Z"}
```

## Digest input and expected output

The digest input is the following exact UTF-8 byte sequence:

```text
SWENETR-AI-TASK-ACTION
v2
<the exact canonical JSON shown above>
```

There is one LF byte after the domain label and one LF byte after `v2`; there is no final LF after the JSON.

<badge color="success">Expected fixture value</badge>

```text
sha256:7de2d0e360e8b281265b287ef6cb5179f8ebfcdfa75b0b2642b9f5e4da0ece96
```

The expected value was calculated independently with Python's standard-library `hashlib.sha256` over UTF-8 encoding of the exact prefix plus canonical JSON. Canonical JSON length is 716 UTF-8 bytes; complete digest input length is 742 bytes.

## Required regression assertions when implementation is added

1. This input produces the exact expected digest above.
2. Reordering only `capabilityIds` in the input does not change the digest.
3. Reordering `resourceScope` changes the digest.
4. Changing either `policyReleaseId` or `policyManifestDigest` changes the digest.
5. Changing `correlationId` alone does not change the digest.
6. Absent `expectedVersion`, `idempotencyKey`, and `approvalRef` canonicalize to `null` in their defined positions.
7. V1's existing digest implementation and known behavior remain unchanged.

## Evidence boundary

This is a design-time golden vector, not a Bun test, TypeScript implementation, runtime verification, signature, or policy approval. The fixture must be copied into the eventual V2 digest test and checked against the implementation before any resolver or active authorization integration. Do not use this fixture pair as a production release binding.

## V1 compatibility anchor from the existing digest test fixture

The current `tests/ai-task-action-digest.test.ts` fixture was projected using the exact field order in the existing `deriveAiTaskActionDigest` implementation. Its canonical JSON is:

```json
{"schemaVersion":1,"taskId":"11111111-1111-4111-8111-111111111111","parentTaskId":null,"principal":{"kind":"human","id":"owner-1"},"tenantId":"tenant-1","intent":"orders.customer.read-own","mode":"read","resourceScope":[{"type":"customer_order","id":"order-1","tenantId":"tenant-1","expectedVersion":null}],"capabilityIds":["orders.customer.read-own"],"policyVersion":"policy-v1","idempotencyKey":null,"approvalRef":null,"createdAt":"2026-11-13T10:00:00.000Z","expiresAt":"2026-11-13T10:05:00.000Z"}
```

Expected V1 digest (no domain prefix):

```text
sha256:338fdf804b075f10fc0aed1f7915d5d8668a5369312189b1e6747c80d47932b8
```

This is a compatibility anchor derived from the existing test fixture and the current V1 projection; it is not yet asserted by the repository test suite and was not executed through Bun. When the V2 digest test is added, first pin this value as a V1 regression assertion without changing the V1 implementation. Canonical JSON length: 499 UTF-8 bytes.

