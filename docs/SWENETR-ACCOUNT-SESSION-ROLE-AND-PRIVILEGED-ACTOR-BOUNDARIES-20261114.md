# Account, Session, Role and Privileged-Actor Boundary Audit

Date: 2026-11-14
Classification: static inspection of the commerce server-function surface and checked-in schema; documentation only.

## 1. Account identity and registration

The `users` table is the account identity root. Its role is constrained to `customer`, `merchant` or `supplier`; email is unique; password hash and salt are stored; sessions reference users with `ON DELETE CASCADE`.

`registerAccount` accepts a caller-selected role from that three-value enum. It normalizes email to lowercase, performs an existence precheck, applies an IP registration rate limit, verifies an optional active referral code, hashes the password, then batches:
- user insertion;
- initial 30-day session insertion;
- if referred, verified referral-tree edge insertion plus a rollback sentinel that forces the batch to fail if the edge was not recorded.

The session cookie is set only after the batch returns. Account, initial session and registration ancestry therefore share one transaction boundary when referral is supplied.

The unique email constraint is the database authority; the prior existence query is only a friendly precheck and cannot alone prevent concurrent duplicate registration. The inspected handler has no local conflict recovery around the batch. Do not infer a production defect from this race window.

## 2. Login, session validation and logout

`loginAccount` applies IP-wide and per-IP/account rate limits, performs password derivation even for unknown emails to reduce timing-based account enumeration, verifies the hash, creates a 30-day session row, and sets an HttpOnly, Secure, SameSite=Lax cookie.

`currentUser` resolves the cookie token by joining `sessions` to `users`, and requires `expires_at > datetime('now')`. The role is read from the current users row on each resolution; role is not copied into the session record.

`logoutAccount` deletes only the current session row and expires the browser cookie. It does not revoke other sessions for that user. The inspected commerce API has no password change/reset, email verification, MFA, all-session revocation, account suspension, account deletion or account-role-change command.

## 3. Role and workspace boundaries

- Registration permits self-selection among customer, merchant and supplier. This is account classification, not evidence of supplier/merchant business verification.
- Merchant product creation, inventory restock, order management and route commands separately require a merchant role and derive merchant ownership from the authenticated actor.
- Customer order reads require customer role and account ownership.
- Supplier appears as an allowed account role and in AI supplier-workspace preparation, but the inspected commerce surface has no distinct supplier onboarding, document-verification, supplier catalog, sourcing or supplier-order command lifecycle.
- No role-change workflow was found in the inspected server-function export inventory. Existing account role is dynamically read from `users`; do not implement a role mutation without explicit policy for ownership, existing listings/orders, referral attribution and audit history.
- Migration `0070_order_customer_account_link.sql` requires any linked order customer to be a distinct user whose role is customer, and makes the customer link immutable.

## 4. Privileged actor namespaces

The inspected code uses separate protected bindings for separate responsibilities:
- `SWENETR_ADMIN_USER_ID`: canonical product identity reviewer authorization.
- `SWENETR_OWNER_USER_ID`: owner-only financial/project policy and Budget Surplus access paths.

Do not assume these bindings identify the same person or collapse them into one generic administrator role. They represent distinct capabilities. The owner policy setting itself starts disabled and its audit trail is append-only; migration 0106 requires a matching audit event for setting changes, while 0107 requires the audit event to match current state/version.

## 5. Architecture implications

1. Separate authentication/session infrastructure from account profile and role-specific workspaces.
2. Treat role as a capability input that must be revalidated server-side on every command; the session row is not the authorization source.
3. Define explicit business verification and role activation before treating self-selected merchant/supplier roles as trusted business identities.
4. Define role-change migration semantics before enabling role changes, including existing merchant-owned products, orders, memberships, referral eligibility and audit snapshots.
5. Define account suspension, deletion, credential recovery, session revocation and retention/erasure policy before implementing lifecycle endpoints. Session cascade alone does not define business-data deletion semantics.
6. Keep privileged capabilities separate and least-privilege; never infer owner authority from merchant/admin status or vice versa.
7. Do not introduce a generic `admin` role as a shortcut for the existing protected owner/reviewer bindings.

## 6. Evidence boundary

Inspected `registerAccount`, `loginAccount`, `logoutAccount`, `currentUser`, `getAccount`, the commerce server-function export inventory, `migrations/0002_commerce_core.sql`, `0070_order_customer_account_link.sql`, `0106_owner_policy_settings_audit.sql` and `0107_owner_policy_audit_state_guard.sql`.
Absence statements are scoped to this inspected commerce API surface, not a guarantee that no other repository subsystem or external identity provider exists. Static inspection only; tests not run; no runtime/schema/migration/ledger changes; production D1 applied state unknown.
