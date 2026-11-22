const CLAIM_MARKER = "SWENETR_TERMUX_CLAIM:";
const RESULT_MARKER = "SWENETR_TERMUX_RESULT:";
const RETRY_MARKER = "SWENETR_TERMUX_RETRY:";

/**
 * Decide whether one authorized runner may process an issue.
 *
 * A completed result is terminal. A claim without a result remains leased
 * until the repository owner posts a retry marker newer than the latest
 * claim. The runner documentation requires one active poller per repository;
 * this explicit owner action avoids automatic concurrent stale-lease takeover.
 */
export function shouldProcessTermuxRunnerIssue(comments, ownerLogin) {
  if (!Array.isArray(comments) || typeof ownerLogin !== "string" || ownerLogin.length === 0) {
    return false;
  }

  const isOwnerComment = (comment) => comment.user?.login === ownerLogin;
  if (comments.some((comment) =>
    isOwnerComment(comment) && (comment.body ?? "").startsWith(RESULT_MARKER),
  )) {
    return false;
  }

  const latestByMarker = (marker) => comments
    .filter((comment) =>
      isOwnerComment(comment) && (comment.body ?? "").startsWith(marker),
    )
    .reduce((latest, comment) => {
      if (!latest) return comment;
      const latestTime = Date.parse(latest.created_at ?? "");
      const candidateTime = Date.parse(comment.created_at ?? "");
      return Number.isFinite(candidateTime) && (!Number.isFinite(latestTime) || candidateTime > latestTime)
        ? comment
        : latest;
    }, null);

  const latestClaim = latestByMarker(CLAIM_MARKER);
  if (!latestClaim) return true;

  const latestOwnerRetry = comments
    .filter((comment) =>
      (comment.body ?? "").startsWith(RETRY_MARKER) &&
      comment.user?.login === ownerLogin,
    )
    .reduce((latest, comment) => {
      if (!latest) return comment;
      const latestTime = Date.parse(latest.created_at ?? "");
      const candidateTime = Date.parse(comment.created_at ?? "");
      return Number.isFinite(candidateTime) && (!Number.isFinite(latestTime) || candidateTime > latestTime)
        ? comment
        : latest;
    }, null);

  if (!latestOwnerRetry) return false;
  const claimTime = Date.parse(latestClaim.created_at ?? "");
  const retryTime = Date.parse(latestOwnerRetry.created_at ?? "");
  return Number.isFinite(claimTime) && Number.isFinite(retryTime) && retryTime > claimTime;
}

/** Fail closed if the named branch no longer points at the task's exact SHA. */
export function assertExactTermuxTargetSha(requestedSha, fetchedSha) {
  if (!/^[a-f0-9]{40}$/.test(requestedSha) || fetchedSha !== requestedSha) {
    throw new Error(`SHA mismatch: requested ${requestedSha}, remote branch currently resolves to ${fetchedSha}.`);
  }
  return true;
}

/** A durable owner-authored result is terminal and can safely close an open task. */
export function hasOwnerTermuxRunnerResult(comments, ownerLogin) {
  if (!Array.isArray(comments) || typeof ownerLogin !== "string" || ownerLogin.length === 0) {
    return false;
  }
  return comments.some((comment) =>
    comment.user?.login === ownerLogin &&
    (comment.body ?? "").startsWith(RESULT_MARKER),
  );
}
