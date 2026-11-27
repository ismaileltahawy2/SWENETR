import { expect, test } from "bun:test";
import { assertExactTermuxTargetSha, hasOwnerTermuxRunnerResult, shouldProcessTermuxRunnerIssue } from "../scripts/termux-runner-claim.mjs";

const owner = "ismaileltahawy2";
const claim = {
  body: "SWENETR_TERMUX_CLAIM: runner-a",
  created_at: "2026-11-22T10:00:00.000Z",
  user: { login: owner },
};
const ownerRetry = {
  body: "SWENETR_TERMUX_RETRY: Termux process stopped before publishing a result",
  created_at: "2026-11-22T10:10:00.000Z",
  user: { login: owner },
};

test("an unclaimed runner issue is eligible for its first execution", () => {
  expect(shouldProcessTermuxRunnerIssue([], owner)).toBe(true);
});

test("a claim without a result is not reclaimed automatically", () => {
  expect(shouldProcessTermuxRunnerIssue([claim], owner)).toBe(false);
});

test("a newer retry marker authored by the repository owner recovers an interrupted claim", () => {
  expect(shouldProcessTermuxRunnerIssue([claim, ownerRetry], owner)).toBe(true);
});

test("a retry marker from a non-owner cannot recover a claimed task", () => {
  const untrustedRetry = { ...ownerRetry, user: { login: "untrusted-user" } };
  expect(shouldProcessTermuxRunnerIssue([claim, untrustedRetry], owner)).toBe(false);
});

test("a retry marker older than the latest claim cannot trigger a second execution", () => {
  const newerClaim = { ...claim, body: "SWENETR_TERMUX_CLAIM: runner-b", created_at: "2026-11-22T10:20:00.000Z" };
  expect(shouldProcessTermuxRunnerIssue([claim, ownerRetry, newerClaim], owner)).toBe(false);
});

test("a completed result remains terminal even when a later retry marker exists", () => {
  const result = {
    body: "SWENETR_TERMUX_RESULT: runner-a",
    created_at: "2026-11-22T10:30:00.000Z",
    user: { login: owner },
  };
  const laterRetry = { ...ownerRetry, created_at: "2026-11-22T10:40:00.000Z" };
  expect(shouldProcessTermuxRunnerIssue([claim, result, laterRetry], owner)).toBe(false);
});

test("a recovery claim consumes the prior retry marker", () => {
  const recoveryClaim = { ...claim, body: "SWENETR_TERMUX_CLAIM: runner-b", created_at: "2026-11-22T10:11:00.000Z" };
  expect(shouldProcessTermuxRunnerIssue([claim, ownerRetry, recoveryClaim], owner)).toBe(false);
});

test("the exact requested remote SHA is accepted", () => {
  const sha = "a".repeat(40);
  expect(assertExactTermuxTargetSha(sha, sha)).toBe(true);
});

test("a changed remote branch SHA fails closed during recovery", () => {
  const requested = "a".repeat(40);
  const movedRemote = "b".repeat(40);
  expect(() => assertExactTermuxTargetSha(requested, movedRemote)).toThrow("SHA mismatch");
});

test("a forged claim comment from a non-owner does not block the first authorized poll", () => {
  const forgedClaim = { ...claim, user: { login: "untrusted-user" } };
  expect(shouldProcessTermuxRunnerIssue([forgedClaim], owner)).toBe(true);
});

test("a forged result comment from a non-owner cannot suppress a pending job", () => {
  const forgedResult = {
    body: "SWENETR_TERMUX_RESULT: attacker",
    created_at: "2026-11-22T10:30:00.000Z",
    user: { login: "untrusted-user" },
  };
  expect(shouldProcessTermuxRunnerIssue([forgedResult], owner)).toBe(true);
});

test("a durable owner-authored result is recognized for idempotent issue closure", () => {
  const result = {
    body: "SWENETR_TERMUX_RESULT: runner-a\\nExit code: 0",
    created_at: "2026-11-22T10:30:00.000Z",
    user: { login: owner },
  };
  expect(hasOwnerTermuxRunnerResult([result], owner)).toBe(true);
});

test("a forged result from a non-owner cannot trigger task closure", () => {
  const forgedResult = {
    body: "SWENETR_TERMUX_RESULT: attacker",
    created_at: "2026-11-22T10:30:00.000Z",
    user: { login: "untrusted-user" },
  };
  expect(hasOwnerTermuxRunnerResult([forgedResult], owner)).toBe(false);
});

test("an interrupted close after result publication remains terminal and is eligible for close recovery", () => {
  const result = {
    body: "SWENETR_TERMUX_RESULT: runner-a\\nExit code: 1",
    created_at: "2026-11-22T10:30:00.000Z",
    user: { login: owner },
  };
  expect(hasOwnerTermuxRunnerResult([claim, result], owner)).toBe(true);
  expect(shouldProcessTermuxRunnerIssue([claim, result], owner)).toBe(false);
});
