# ClaimsDesk Test Automation: Architecture

## 1. Summary

One TypeScript project built on Playwright. It starts a pinned ClaimsDesk image with Docker, tests it from the outside, and writes a static report.

## 2. Tech stack

| Area | Choice | Why |
|---|---|---|
| Language | TypeScript in strict mode | Typed helpers and page objects |
| Runner | Playwright Test | API and browser tests, traces and parallel runs in one tool |
| Accessibility | axe-core for Playwright | Standard rule set |
| Contract | Ajv | Checks responses against OpenAPI schemas |
| API types | openapi-typescript | Same source as ClaimsDesk's own frontend |
| Performance | k6 | Small script with pass or fail limits |
| Application | Docker Compose | Same setup locally and in CI |
| Quality | ESLint with the Playwright rules, Prettier | Catches missing awaits and fixed waits |

Exact versions are pinned when the project is set up.

## 3. Structure and data flow

```mermaid
flowchart LR
  T[Tests] --> F[Fixtures]
  F --> A[API client]
  F --> P[Page objects]
  A --> C[ClaimsDesk]
  P --> C
  C --> D[(PostgreSQL)]
  T --> R[Result files]
  R --> S[Summary page]
```

- **Tests** describe behaviour and hold the assertions.
- **Fixtures** provide signed-in clients, pages and data.
- **Page objects** hold locators and actions, not assertions about business rules.
- **The API client** is typed and shared by API tests and data setup.

## 4. Folder structure

```text
tests/
  api/  permissions/  contract/  ui/  a11y/
src/
  api/          typed client
  data/         builders
  fixtures/     roles, clients, pages
  pages/        page objects
  report/       summary generator
mutations/      planted bugs: one patch and one description each
performance/    k6 script
compose.yaml    pinned ClaimsDesk and PostgreSQL
```

## 5. Database interaction

None. Tests use the ClaimsDesk API only, so they survive schema changes. See DATABASE.md.

## 6. Authentication

A setup step signs in each role once and saves its session in an ignored folder. Tests about signing in or losing a session create their own. The demo password comes from the environment.

## 7. Test layers

| Layer | Runs | Purpose |
|---|---|---|
| API, permissions, contract | Every pull request | Most rules, fast |
| Browser journeys, accessibility | Every pull request, Chromium | What only a browser can show |
| Smoke in Firefox and WebKit | Every pull request | Basic browser support |
| Performance, bug check | Nightly and on request | Slower proof |

A rule is tested at the lowest layer that can prove it. Browser tests don't repeat every API case.

## 8. The bug check

1. Fetch the ClaimsDesk source at the pinned version into a temporary folder.
2. Run the suite on the unchanged app. It must pass, otherwise the check stops.
3. For each planted bug: apply the patch, build the image, run the listed tests, record the result, clean up.
4. A bug counts as caught only if a listed test fails on its assertion. A crash or timeout at startup is Invalid.

Patched images are never published. Example bugs: the limit check uses "less than" instead of "at or below"; self-approval check removed; pending payments left out of the coverage total; a deactivated user keeps access.

## 9. Configuration

| Variable | Required | Purpose |
|---|---|---|
| `BASE_URL` | No | Default is the local address |
| `ALLOWED_HOSTS` | No | Default `localhost,127.0.0.1` |
| `DEMO_PASSWORD` | Yes | Demo users; any value for local runs |
| `CLAIMSDESK_VERSION` | No | Defaults to the version pinned in the repository |

## 10. Error handling

Setup failures stop the run with one message instead of hundreds of failed tests. One retry in CI, none locally. A test that passes on retry is listed as flaky.

## 11. Security boundaries

- The allow list stops the suite from writing to an unexpected site.
- Saved sessions, traces and reports are ignored by Git.
- Cookies and tokens are removed from attached API calls. Playwright traces can still contain session cookies, so traces are published only for local, throwaway environments.
- Pull requests from forks run without secrets and can't publish the report.

## 12. Testing the test code

Unit tests cover the summary generator, builders and coverage script. The bug check covers the suite itself.

## 13. Running and publishing

GitHub Actions splits the pull request run into parallel parts and merges the results. A run on `main` publishes the summary and Playwright report to GitHub Pages.

## 14. Later, not now

Visual comparison, more browsers for the full run, and result history over time.
