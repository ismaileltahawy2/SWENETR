# HR4 — Read-only human-review experience

**Status:** HR4a–HR4c implemented. Allowlist, authorization, missing/blocked evidence and active-lease denial tests passed CircleCI `verify` at `7ffe1069a3e17756b9d39a95a694096f8066d4e8`. Final UI refinement passed at `dcdc864380c6bc8b639765f36471162876e5801e`; snapshot-pointer digest consistency passed at `a2b51c44e9f0ebad9478f94d58de3fc58241b9ea`; the UI contract test preventing task decision controls passed at `c0e57333c226549211098182cb8c659379bd5b56`; allowlisted event metadata and expired-reviewer-grant denial passed at `493ce71101e319cb3a64fff5c6f078cd5cc74db3`; revoked-reviewer-grant denial passed at `6af5a4820c80baddc930a43040d25fd8880593e4`. HR4 introduces no task decision controls, no retry/resume path, and no production deployment authorization.

## 1. Current UI baseline

`/agent-approvals` already has three distinct sections:
- external-effect approval queue and its separate approve/reject controls;
- reviewer notification inbox;
- quarantined task-review inbox, currently a metadata-only table.

The quarantined task table is read-only and must remain separate from external-effect approvals. HR3 has a secure persisted-snapshot resolver, but it is not exposed through a route.

## 2. HR4 target

Add a read-only detail view for one quarantined task, opened from its inbox row. It must let an authorized reviewer understand the task state and the persisted reconciliation evidence without exposing execution payloads or allowing state changes.

### Visible fields
- task key, task ID, mission ID, assigned agent name/key;
- capability key, resource type/ID, operation and policy version;
- task state and timestamps;
- reconciliation case status, case ID, current evidence version and SHA-256;
- aggregate classification, effect/attempt/verification counts;
- observation interval and snapshot creation time;
- concise case event timeline with event type, reason code, actor class and timestamp.

### Never expose
- task input JSON, task result/vault content or raw snapshot `evidence_json`;
- effect payloads, credentials, lease tokens, authorization tokens or secret references;
- raw provider response bodies or unnecessary external references;
- a writable control for changing case/task state.

## 3. Authorization and data boundary

- Server derives reviewer identity from the authenticated session; the browser submits only task ID.
- Detail query requires the exact active reviewer grant for tenant, capability, resource, operation and policy version.
- Reject the mission requester, inactive capability, expired/revoked grant, non-quarantined task and any task with an unreleased lease.
- Read task, mission, agent, capability, case and current snapshot metadata in one D1 batch.
- Return a strict allowlisted DTO. Do not return raw JSON columns or spread database rows into the response.
- If no case/snapshot exists, display “evidence not yet persisted”; do not synthesize or refresh evidence from the UI.
- If the case is blocked or the current snapshot is not a no-effect classification, show a clear blocked state. Do not offer resolution.
- Keep the detail view read-only even when evidence is `ready_for_review`. Human terminal resolution remains a separate service gate and explicit future product decision.

## 4. UI behavior

- Keep the task inbox visually and semantically separate from effect approvals.
- Add a “details” action to task rows; open an inline detail panel or drawer with loading, unavailable and error states.
- Show the classification and case state as plain text with accessible status semantics; do not imply that “ready for review” means approved or executed.
- No approve, reject, fail, cancel, resume, retry, redispatch, refresh-evidence or delete controls.
- Preserve Arabic RTL, keyboard navigation, visible focus, responsive table-to-card behavior and readable contrast within the existing SWENETR black/gold design system.
- Re-fetch detail on each open. Never cache reviewer authority in client state.

## 5. Ordered implementation slices

1. **HR4a — Read-only detail service:** [x] implemented in `src/lib/agents/read-agent-task-reconciliation-review-detail.server.ts` with exact reviewer authorization, task/mission tenant consistency, one joined D1 read, allowlisted metadata DTO and bounded 20-event history.
2. **HR4b — Server function:** [x] implemented as `readMyAgentTaskReviewDetail`; reviewer identity is derived from the authenticated session, task ID is schema-validated, and only the HR4a DTO is returned.
3. **HR4c — UI:** [x] implemented in `/agent-approvals` with a task-row details control, read-only evidence summary and bounded event history; external-effect approval controls remain separate. Stale client detail is cleared when the task leaves the authorized inbox.
4. **HR4d — Tests:** [x] allowlist/authorization, no-case, blocked-case and active-lease denial tests passed at `7ffe1069a3e17756b9d39a95a694096f8066d4e8`; snapshot pointer/hash consistency passed at `a2b51c44e9f0ebad9478f94d58de3fc58241b9ea`; the UI contract test confirms the task detail panel contains no task decision or execution controls at `c0e57333c226549211098182cb8c659379bd5b56`.
5. Run targeted tests and CircleCI `verify`; no production D1 migration is expected for this read-only feature.

## 6. Acceptance criteria

- Reviewer can inspect only tasks in their exact active grant scope.
- The detail DTO contains only allowlisted metadata and never raw evidence JSON or effect payload.
- The UI provides no task/case mutation controls.
- The new view does not call the HR3 resolver.
- Existing effect approval behavior remains unchanged and visually separate.
- No production route deployment or public publication occurs without explicit authorization.
