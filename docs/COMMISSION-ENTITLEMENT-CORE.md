

## Stock-out transaction referral and strict merchant eligibility — owner-approved 2026-10-26

### Stock-out reroute flow
- A product becomes eligible for stock-out referral only when available stock is zero, product identity is verified, and the exact product has at least three confirmed, fulfilled sales.
- The referral target is either a trusted merchant selected by the original merchant before stock-out, or a merchant recommended by SWENETR. Once stock-out routing starts, the original merchant cannot cancel the referral or change its route.
- A product may enter the stock-out referral flow at most three times. Count these events durably per source product, with an idempotency key so retries do not consume extra attempts.
- Every referral attempt must notify the original merchant that inventory is depleted and must be replenished. Store notification outcome/time for audit.
- After the third distinct referral event, hide/remove the product from the original merchant's active display/listing and notify the merchant. Preserve the product, order and referral records for audit; do not hard-delete evidence.
- Failed requests, duplicate retries, and technical retries must not increment the three-event limit. The precise counting event must be persisted transactionally with the referral route.

### Exact match requirement for transaction referral and Association
- Neither transaction referral nor Association may apply unless the source and candidate merchant product records match exactly on verified product identity and all required specifications.
- Differences in manufacturing year, color, model/variant, capacity, condition, region/version, other relevant general specifications, listed price, or currency disqualify the candidate. Missing or unverified fields are not a match.
- Use conservative exact comparison. Do not use fuzzy title similarity, category-only matches, approximate prices, or AI guesses to grant entitlement.
- The candidate merchant must have at least three confirmed, fulfilled sales of the exact same product at the same listed price/specification before it can receive transaction-referral or Association rewards. Canceled, returned, reversed, fraudulent, duplicate, or merely placed orders do not count.
- The original seller is excluded from receiving its own transaction-referral or Association reward. Association distribution is equal among the remaining distinct eligible merchants with exact verified match.
- Preserve an immutable snapshot of source/candidate canonical identity, manufacturing year, specification values, listed price and currency, qualifying fulfilled-sale count, and verification evidence at eligibility decision time.

### Implementation and test boundary
- `src/lib/commerce/stockout-referral-eligibility.ts` currently provides pure, testable guards for the three-sale threshold, zero-stock limit, max three referrals, owner route lock, exact specification/year/price/currency match, and Association eligibility.
- `tests/stockout-referral-eligibility.test.ts` covers these pure rules.
- These guards are not yet the complete production event workflow. Do not claim the route lock, notifications, listing removal, persisted attempt counter, or three-sale history are end-to-end enforced until server operations, transactional schema constraints, and D1 integration tests are implemented.
- No reward payout may rely solely on these helpers; the final server/database write boundary must revalidate all eligibility facts and preserve idempotency.
