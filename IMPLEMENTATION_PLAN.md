# ClaimsDesk Test Automation: Implementation Plan

This project depends on ClaimsDesk. The table shows how early each phase can start.

| Phase | Needs ClaimsDesk |
|---|---|
| 1 and 2 | Phase 2 finished (sign-in and users) |
| 3 | Phase 5 finished (payments) |
| 4 to 7 | Version 1.0.0 |

**Status, 2026-12-23:** all phases are built against ClaimsDesk 1.0.0. The differences from this plan are described in ARCHITECTURE.md: the app is built from the pinned commit, sessions stay in memory, there are 18 planted bugs instead of 12, and the slow checks run weekly instead of nightly.

## Phase 1: Foundation
- **Goal:** one command starts ClaimsDesk and runs a passing test.
- **Tasks:** 1.1 project, lint, strict types. 1.2 pinned Compose file and readiness wait. 1.3 host allow list and version check. 1.4 CI.
- **Modules:** `compose.yaml`, `src/fixtures/`
- **Needs:** a ClaimsDesk image
- **Database/API:** health endpoint
- **Tests:** health; unit test for the allow list
- **Done when:** a fresh clone runs green locally and in CI

## Phase 2: Client, roles and data
- **Goal:** the next test is easy to write.
- **Tasks:** 2.1 generated types and client. 2.2 saved sessions per role. 2.3 builders for what ClaimsDesk supports so far. 2.4 auth and user tests.
- **Modules:** `src/api/`, `src/data/`, `tests/api/`
- **Needs:** phase 1
- **Database/API:** auth and user endpoints
- **Tests:** sign-in cases, users, builders
- **Done when:** tests pass in parallel and in random order

## Phase 3: API rules
- **Goal:** business rules are covered at the fastest layer.
- **Tasks:** 3.1 claims and status changes. 3.2 payments and approvals. 3.3 permission table. 3.4 contract checks.
- **Modules:** `tests/api/`, `tests/permissions/`, `tests/contract/`
- **Needs:** phase 2
- **Database/API:** claims, payments, policies
- **Tests:** everything in API.md sections 3 to 6 except Overview
- **Done when:** the table covers every endpoint in the OpenAPI file

## Phase 4: Browser journeys and accessibility
- **Goal:** the user's view is proven.
- **Tasks:** 4.1 page objects. 4.2 four journeys. 4.3 conflicts, empty and error states. 4.4 accessibility on every screen. 4.5 smoke in Firefox and WebKit. 4.6 overview tests.
- **Modules:** `src/pages/`, `tests/ui/`, `tests/a11y/`
- **Needs:** phase 3
- **Database/API:** overview endpoint
- **Tests:** as listed
- **Done when:** the pull request run finishes in under 10 minutes

## Phase 5: Bug check
- **Goal:** evidence that the suite catches real mistakes.
- **Tasks:** 5.1 write the list of 12 bugs and expected tests first. 5.2 patches. 5.3 runner. 5.4 fix gaps in the tests, not in the list.
- **Modules:** `mutations/`
- **Needs:** phase 4
- **Database/API:** none
- **Tests:** runner handles caught, missed and invalid
- **Done when:** all 12 are valid and the real result is recorded

## Phase 6: Report
- **Goal:** a reviewer understands the result in a minute.
- **Tasks:** 6.1 requirement coverage script. 6.2 summary page. 6.3 publishing from `main`.
- **Modules:** `src/report/`
- **Needs:** phase 5
- **Database/API:** result files
- **Tests:** missing and broken files, "Not run"
- **Done when:** the published page matches the result files

## Phase 7: Performance, stability and release
- **Goal:** ready to show.
- **Tasks:** 7.1 nightly performance smoke test. 7.2 20 runs in a row. 7.3 README, screenshots, license. 7.4 final audit.
- **Modules:** `performance/`
- **Needs:** phase 6
- **Tests:** full suite on a fresh clone
- **Done when:** the final audit verdict is READY

## Recommended first task

**1.1:** create the TypeScript project with Playwright, linting and strict type checks. It needs no running ClaimsDesk.
