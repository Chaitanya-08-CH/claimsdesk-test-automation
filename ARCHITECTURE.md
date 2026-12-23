# ClaimsDesk Test Automation: Architecture

## 1. Summary

One TypeScript project built on Playwright. It builds ClaimsDesk from a pinned commit, starts it with Docker, tests it from the outside, and writes a static report.

## 2. Tech stack

| Area | Choice | Why |
|---|---|---|
| Language | TypeScript in strict mode | Typed helpers and page objects |
| Runner | Playwright Test | API and browser tests, traces and parallel runs in one tool |
| Accessibility | axe-core for Playwright | Standard rule set |
| Contract | Ajv | Checks responses against OpenAPI schemas |
| API types | openapi-typescript | Same source as ClaimsDesk's own frontend |
| Performance | k6 | Small script with pass or fail limits |
| Application | ClaimsDesk's own Compose file | Same setup locally and in CI, and nothing to keep in step here |
| Quality | ESLint with the Playwright rules, Prettier | Catches missing awaits and fixed waits |

Exact versions are in `package-lock.json`. Node runs the TypeScript files directly, so there is no build step.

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
  quiet/        tests that need ClaimsDesk to themselves
  unit/         tests of this project's own code
src/
  api/          typed client, contract check, known bugs
  app/          starts ClaimsDesk, runs the bug check and the speed test
  data/         builders and the permission table
  fixtures/     roles, clients, pages
  pages/        page objects
  report/       result files, coverage, summary page
mutations/      planted bugs: one patch and one description each
performance/    k6 script
claimsdesk/     pinned version, its OpenAPI file and requirements
docs/           bugs found in ClaimsDesk
```

### Two copies of ClaimsDesk

| Copy | Port | Rate limits | Tests |
|---|---|---|---|
| Main | 8100 | Lifted | Almost all, at the same time |
| Quiet | 8101 | Normal | One at a time: overview figures, last admin, list pages, rate limits |

Overview figures count every claim, so another test's claim would change them. The quiet copy restarts before each run to clear its sign-in counters.

ClaimsDesk is built from source because its image isn't published yet. The setup compares the commit in the running image with the pinned one and stops when they differ.

## 5. Database interaction

None. Tests use the ClaimsDesk API only, so they survive schema changes. See DATABASE.md.

## 6. Authentication

Each worker signs in every role once through the API and keeps the sessions in memory, so no session file is ever written. Browser windows start with one of these sessions. Tests about signing in or losing a session create their own. The demo password comes from the environment.

## 7. Test layers

| Layer | Runs | Purpose |
|---|---|---|
| API, permissions, contract | Every pull request | Most rules, fast |
| Browser journeys, accessibility | Every pull request, Chromium | What only a browser can show |
| Smoke in Firefox and WebKit | Every pull request | Basic browser support |
| Performance, bug check | Every Monday and on request | Slower proof |

A rule is tested at the lowest layer that can prove it. Browser tests don't repeat every API case.

## 8. The bug check

1. Run every listed test on the unchanged app. They must pass, otherwise the check stops.
2. For each planted bug, two at a time: fetch the source into a temporary folder, apply the patch, build the image and start it on its own port.
3. Run the listed tests against it, record the result and clean up.
4. A bug counts as caught only if a listed test fails on its assertion. A crash, a timeout or a listed test that didn't run is Invalid.

Patched images are never published. Example bugs: the limit check uses "less than" instead of "at or below"; self-approval check removed; pending payments left out of the coverage total; a deactivated user keeps access.

## 9. Configuration

| Variable | Required | Purpose |
|---|---|---|
| `BASE_URL` | No | One address for all tests. Default: the two local apps |
| `ALLOWED_HOSTS` | No | Default `localhost,127.0.0.1` |
| `DEMO_PASSWORD`, `DB_OWNER_PASSWORD`, `DB_APP_PASSWORD` | No | Made up on the first start and kept in `.env` |
| `CLAIMSDESK_SOURCE` | No | A local clone to fetch ClaimsDesk from |
| `ALL_BROWSERS` | No | `1` adds the smoke tests in Firefox and WebKit |
| `DOCKER_BUILD_FLAGS` | No | Extra options for `docker build` |

## 10. Error handling

Setup failures stop the run with one message instead of hundreds of failed tests. One retry in CI, none locally. A test that passes on retry is listed as flaky.

## 11. Security boundaries

- The allow list stops the suite from writing to an unexpected site.
- Saved sessions, traces and reports are ignored by Git.
- Cookies and tokens are removed from attached API calls. Playwright traces can still contain session cookies, so traces are published only for local, throwaway environments.
- Pull requests from forks run without secrets and can't publish the report.

## 12. Testing the test code

Unit tests cover the summary generator, the coverage rules, the contract checker, the allow list, the verdict of the bug check and the completeness of the permission table. Every other test uses the builders. The bug check covers the suite itself.

## 13. Running and publishing

One job runs the whole suite. It takes about a minute, so splitting it would cost more than it saves. The Monday run and runs on request add the bug check and the speed test, and build the summary page from the results. The page is always kept as a download and goes to GitHub Pages when the repository is public.

## 14. Later, not now

Visual comparison, more browsers for the full run, and result history over time.
