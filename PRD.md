# ClaimsDesk Test Automation: Product Requirements

Status: draft for approval. This file is the source of truth for the coding agent.

## 1. Problem

Many test suites pass without proving much. They are slow, fail at random, and nobody knows whether they would catch a real bug. A hiring manager can't tell a strong suite from a weak one by counting tests.

## 2. Value proposition

This is a test suite for ClaimsDesk, an insurance claims app with real business rules. It tests the API, browser journeys, permissions and accessibility, and then **proves it works**: known bugs are put into the app on purpose, and the suite must catch each one.

## 3. Target users

| User | Need |
|---|---|
| Developer on ClaimsDesk | Fast, trustworthy feedback with a clear reason for each failure |
| QA engineer | A structure that makes the next test easy to add |
| Hiring manager or reviewer | Evidence of skill in a few minutes |

## 4. Core journeys

1. **Run locally.** Clone, start ClaimsDesk with one command, run the suite, open the report.
2. **Check a change.** A pull request runs the suite and shows results.
3. **Investigate.** A failed test gives its steps, trace, screenshot and the API calls involved.
4. **Prove the suite.** The bug check builds ClaimsDesk with one planted bug at a time and reports caught or missed.

## 5. User stories

- US1: As a developer, I can run only the smoke tests in under 2 minutes.
- US2: As a QA engineer, I can create the data a test needs in one line.
- US3: As a QA engineer, I can run any test alone or in parallel and get the same result.
- US4: As a developer, I can open a trace for any failure in CI.
- US5: As a reviewer, I can see which requirement each test covers.
- US6: As a reviewer, I can see which planted bugs were caught.

## 6. Functional requirements

- FR1: **API tests** cover each ClaimsDesk endpoint: success, validation, not signed in, and business rule refusals.
- FR2: **Permission tests** are generated from one table of role, endpoint and expected result.
- FR3: **Contract tests** check API responses against the published OpenAPI file.
- FR4: **Browser tests** cover the four ClaimsDesk journeys, edit conflicts, and loading, empty and error states.
- FR5: **Accessibility checks** run on every screen. Any serious or critical issue fails the run.
- FR6: **Performance smoke test** checks the claims list against the ClaimsDesk target. It runs every week, not on pull requests.
- FR7: Tests carry tags: `@smoke`, `@api`, `@ui`, `@permissions`, `@contract`, `@a11y`.
- FR8: Each test names the ClaimsDesk requirement it covers, such as `FR7`. A script lists requirements with no test.
- FR9: **Bug check:** at least 12 planted bugs, each a small patch with a description and the tests expected to catch it.
- FR10: A summary page shows results by area, requirement coverage, planted bugs caught and tests that needed a retry.

## 7. Non-functional requirements

- NFR1: Pull request run: under 10 minutes. Smoke: under 2 minutes.
- NFR2: No test depends on another test or on order.
- NFR3: No fixed waits.
- NFR4: A retry is reported as flaky, never hidden as a pass.
- NFR5: Targets only an address on an allow list, which holds only local addresses by default.

## 8. Pages

One generated summary page, linking to the standard Playwright report. There is no application.

## 9. Roles and permissions

The suite signs in as each ClaimsDesk role: adjuster, second adjuster, manager and admin. In GitHub, only `main` can publish the report.

## 10. Data requirements

Synthetic test data created through the ClaimsDesk API. See DATABASE.md.

## 11. Integrations

ClaimsDesk (application under test), GitHub Actions (runs), GitHub Pages (published report).

## 12. Loading, empty and error states

| Situation | Behaviour |
|---|---|
| ClaimsDesk not ready | Wait up to 60 seconds, then stop with one clear message |
| No results for an area | Summary says "Not run", never "Passed" |
| Planted bug doesn't apply or build | Reported as "Invalid", which fails the check |
| ClaimsDesk version differs from the pinned one | Stop and name both versions |

## 13. MVP scope

Sections 6 to 12, with full runs in Chromium and smoke runs in Firefox and WebKit.

## 14. Out of scope

Native mobile, visual comparison, large load tests, penetration testing, testing third-party sites, a test management product.

## 15. Success criteria

- At least 12 valid planted bugs, all caught. A missed bug stays visible in the report until a test is added.
- 20 full runs in a row on an unchanged ClaimsDesk with no failures and no retries.
- Every functional requirement in the ClaimsDesk PRD has at least one test, or a written reason.
- No serious or critical accessibility issues, or each is reported to ClaimsDesk.

## 16. Assumptions

- A1: ClaimsDesk 1.0.0 is finished before the full suite is finished.
- A2: The same person builds both projects, so planted bugs are chosen from realistic mistakes and recorded before the tests are tuned.

## 17. Decisions

The recommended choices were approved on 2026-12-23. D3 waits until the repository is public, because GitHub Pages needs that on a free plan.

| # | Decision | Recommended |
|---|---|---|
| D1 | Test ClaimsDesk, or a public demo site? | ClaimsDesk: real rules, full control and a linked story |
| D2 | Separate repository? | Yes, it can be read and pinned on its own |
| D3 | Publish reports on GitHub Pages? | Yes, since all data is synthetic |
| D4 | Include the performance smoke test? | Yes, every week, not on pull requests |
| D5 | License | MIT |
