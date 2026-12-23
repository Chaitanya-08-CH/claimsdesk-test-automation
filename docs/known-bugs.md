# Bugs found in ClaimsDesk

This suite found these three in ClaimsDesk 1.0.0 while it was being written. **All are fixed in 1.0.1**, and `tests/contract/fixed-bugs.spec.ts` keeps them fixed. No bug is open.

When a test finds a new one, describe it here and mark its test with `test.fail` and a link. Once ClaimsDesk fixes it, that test starts to pass, the run fails, and the mark must go.

## 1. Two kinds of error answer have no `type`

- **Found:** 2026-12-23. **Fixed:** 1.0.1. **Severity:** low.
- **Expected:** every error has `type`, `title`, `status`, `code` and `traceId`, as the OpenAPI file says.
- **Actual:** answers with status 428 (no `If-Match`) and 429 (too many requests) have no `type`.
- **Effect:** a client that relies on the published description can break on these two answers. The ClaimsDesk pages don't use `type`.
- **Repeat it:** `POST /api/v1/claims/{id}/start` without an `If-Match` header.

## 2. The history description says that an amount is never empty

- **Found:** 2026-12-23. **Fixed:** 1.0.1. **Severity:** low.
- **Expected:** in the OpenAPI file, `TimelineEntry.amount` may be `null`, like `payee` beside it.
- **Actual:** the file says it is always text. The API returns `null` for every event that isn't about a payment.
- **Effect:** generated types are wrong, so a type check can't warn a developer who forgets the empty case.
- **Repeat it:** `GET /api/v1/claims/{id}/events` on any claim.

## 3. A new record's time has one digit more than when it is read again

- **Found:** 2026-12-23. **Fixed:** 1.0.1. **Severity:** very low.
- **Expected:** the answer that creates a payment or note equals the one that reads it.
- **Actual:** the first has times with 7 decimals and the second with 6, because PostgreSQL keeps 6.
- **Effect:** a client that compares the two answers sees a difference of less than a microsecond.
- **Repeat it:** send the same payment twice with one `Idempotency-Key` and compare `requestedAt`. It shows about 9 times in 10, when the seventh decimal isn't zero.
