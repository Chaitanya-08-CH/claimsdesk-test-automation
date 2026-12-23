# ClaimsDesk Test Automation: API

## 1. Scope

This project exposes no API. It uses the ClaimsDesk API, whose source of truth is API.md in the ClaimsDesk project. This file says how the suite uses it.

## 2. Client conventions

- Base path `/api/v1`. Types are generated from the OpenAPI file of the pinned version.
- One client per role. It signs in, fetches the antiforgery token and sends it on writes.
- The client returns status, headers and body. It doesn't throw on 4xx, because tests check refusals.
- `If-Match` and `Idempotency-Key` are explicit arguments, so tests can leave them out or reuse them.

## 3. Coverage by endpoint group

| Group | Must include |
|---|---|
| Auth | Wrong password, lockout, ended session, deactivated user, missing antiforgery token |
| Policies | Search, no result, contact details not returned |
| Claims | Date rules, filters, paging limits, unknown filter value |
| Status changes | Every allowed and refused pair, 412 and 428 |
| Payments | At the limit, one cent over, coverage reached and passed, repeated key, changed body, simultaneous requests |
| Approvals | Approve, reject without reason, already decided |
| Overview | Figures change by the expected amount |
| Users | Create, change limit, last admin |

Self-approval can't be reached through normal use, because managers can't request payments. The test makes a request as a temporary adjuster, changes that user's role to manager as admin, and then tries to approve it.

A session that expires after 30 idle minutes can't be tested from outside without waiting. ClaimsDesk's own tests cover it with a fake clock. Here, a browser test moves the page's clock to check the warning.

## 4. Permission table

One data file lists every endpoint with the expected result for signed out, adjuster (owner), adjuster (not owner), manager and admin. Tests are generated from it. A unit test fails when the OpenAPI file contains an endpoint that the table lacks.

## 5. Contract checks

- Every API test response is checked against the schema for its status code.
- Unknown fields fail the check, so an accidental data leak is noticed.
- Errors must match the Problem Details format and use a documented code.
- Differences that are known bugs are listed in `src/api/known-bugs.ts` and described in docs/known-bugs.md. A separate test fails on each.

## 6. Lists

Tests cover the first page, last page, a page past the end, `pageSize` 100 and 101, and stable order.

## 7. Failure handling

- Request timeout: 10 seconds. The client never retries, so real faults stay visible.
- Readiness: poll `/health/ready` for up to 60 seconds before the run.

## 8. Rate limits

ClaimsDesk allows 10 sign-ins per minute per address. The main copy has this limit lifted, so any test can create and sign in its own users. The quiet copy keeps it, and its last test uses it up.

## 9. External services

| Service | Use | Permission |
|---|---|---|
| GitHub Actions | Runs the suite | Read repository contents |
| GitHub Pages | Publishes the report from `main` | Pages write and ID token, in the publish job only |
| ClaimsDesk repository | Source of the app under test | Read |

There are no webhooks.

## 10. Environment variables and privacy

Variables are listed in ARCHITECTURE.md section 9. Reports contain synthetic data only.
