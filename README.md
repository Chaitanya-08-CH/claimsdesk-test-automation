# ClaimsDesk Test Automation

An automated test suite for [ClaimsDesk](https://github.com/Chaitanya-08-CH/claimsdesk), an insurance claims app with real business rules: payment limits, manager approval, coverage that two people can't spend at the same moment, and a history nobody can edit.

Many suites pass because they check too little. This one is tested itself: 18 bugs are put into copies of ClaimsDesk on purpose, one at a time, and the suite has to notice each one.

![The summary page: the verdict, the results by area and the planted bugs](docs/summary.png)

## What it checks

| Layer | What it proves |
|---|---|
| API rules | Limits to the cent, coverage under simultaneous requests, every status change in every status, edit conflicts, repeated requests |
| Permissions | Every endpoint as each of five kinds of user, generated from [one table](src/data/permissions.ts). A refused call must also change nothing |
| Contract | Every answer in every test matches the OpenAPI file. Unknown fields fail, so a data leak is noticed |
| Browser journeys | What only a browser can show: complete journeys, lost connections, conflicts, loading, empty and error states |
| Accessibility | Every screen against WCAG 2.2 AA with axe, a 360 pixel wide screen, and the keyboard |
| Speed | 95% of list requests under 300 ms with 10,000 claims |

It has already paid for itself: it found [three real defects](docs/known-bugs.md) in ClaimsDesk 1.0.0 that ClaimsDesk's own tests had missed. They are small, and their tests stay marked as known failures until they are fixed.

## Run it

You need Docker, Git and Node 22.18 or newer, and read access to the ClaimsDesk repository.

```bash
npm ci
npx playwright install chromium
npm run app:start      # builds the pinned ClaimsDesk and starts it
npm test
```

| Command | What it does |
|---|---|
| `npm run test:smoke` | The most important rules only |
| `ALL_BROWSERS=1 npm test` | Adds smoke tests in Firefox and WebKit, after `npx playwright install firefox webkit` |
| `npx playwright show-report` | Opens the last report. A failed test shows its API calls and a screenshot |
| `npm run bugs` | The bug check. `npm run bugs -- 05 07` checks only those two |
| `npm run perf` | The speed test, on its own copy with 10,000 more claims |
| `npm run coverage` | Lists the ClaimsDesk requirements with the number of tests for each |
| `npm run report` | Builds the summary page in `site/` from the last test run and bug check |
| `npm run test:unit` | Tests this project's own code |
| `scripts/many-runs.sh 20` | Runs everything 20 times and stops at the first run that isn't clean |
| `npm run app:stop` | Stops ClaimsDesk and deletes its data |

The tests write data, so they refuse any address that isn't on an allow list. By default that list holds only this computer.

## How a test looks

```ts
test('a payment that waits for approval already uses coverage', async ({ build }) => {
  const claim = await build.inReview();
  const limit = cents(claim.detail.policy.coverageLimit);
  await build.pay(claim, dollars(limit));

  const reply = await build.pay(claim, '0.01');

  expect(reply).toMatchObject({ status: 409, code: 'coverage_exceeded' });
});
```

Each test makes its own data in a line or two, through the API and as the right person. That is why tests can run in any order and at the same time.

## How the bug check works

Each bug in [mutations/](mutations) is a small patch, a description and the tests that should notice it. The list of bugs was [committed](https://github.com/Chaitanya-08-CH/claimsdesk-test-automation/commits/main/mutations) before the first test was written. For each bug the runner patches a fresh copy of ClaimsDesk, builds it, starts it and runs those tests.

A bug counts as caught only when a listed test fails on an expectation. A crash, a timeout or a patch that no longer applies is reported as invalid, and the check fails.

## On GitHub

Every push and pull request runs the linter, the unit tests and the full suite. Every Monday, and on request, the bug check and the speed test run too, and the summary page is built.

The jobs that need ClaimsDesk start only when the repository variable `CLAIMSDESK_READABLE` is `true`. While ClaimsDesk is private, they also need a read-only deploy key for it in the secret `CLAIMSDESK_KEY`.

## Documents

[Requirements](PRD.md) · [Architecture](ARCHITECTURE.md) · [Use of the ClaimsDesk API](API.md) · [Data and result files](DATABASE.md) · [Design of the summary page](DESIGN.md) · [Plan](IMPLEMENTATION_PLAN.md) · [Known bugs](docs/known-bugs.md)

ClaimsDesk and all its data are invented. MIT license.
