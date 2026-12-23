# Rules for the coding agent: ClaimsDesk Test Automation

Read PRD.md, DESIGN.md, ARCHITECTURE.md, DATABASE.md and API.md first, plus PRD.md and API.md in the ClaimsDesk project. If they conflict, stop and ask.

## Before changing code
- Look for an existing fixture, builder or page object before writing one.
- Work on one task from IMPLEMENTATION_PLAN.md at a time.

## Rules that must never break
- A test that finds a product bug stays failing or is marked as a known failure with a link to the bug. Never change the expected result to match a bug.
- Never change ClaimsDesk to make a test pass. Report it instead.
- Never report a planted bug as caught unless a listed test failed on its assertion.
- Never write a result, count or percentage by hand. Numbers come from result files.
- Never run against a host outside the allow list.

## Writing tests
- One behaviour per test. The name states the behaviour.
- Tag each test and name the requirement it covers.
- Create your own data. Don't depend on order or on another test.
- No fixed waits. Use Playwright's waiting assertions.
- Find elements by role and label. Use a test ID only when neither works, and never CSS structure.
- Assertions about business rules live in tests, not page objects.
- Test a rule at the lowest layer that proves it.
- Check that a new test can fail: break the expectation once before finishing.

## Code
- TypeScript strict mode, no `any`, no floating promises.
- API types are generated and never edited by hand.
- Shared code goes into `src/`. Don't add an abstraction for a single use.

## Flaky tests
- Find the cause. More retries and longer timeouts are not fixes.
- A quarantined test needs an issue link and a date.

## Security
- Passwords come from the environment. Saved sessions, traces and reports are never committed.
- Remove cookies and tokens from anything attached to a report.

## Dependencies, documentation and Git
- A new package needs a reason in the pull request.
- Update the permission table and documents when the pinned ClaimsDesk version changes.
- One task per branch and small commits. No unrelated changes.
- Before saying a task is done, run lint, type checks and the affected tests, and report the real output.
