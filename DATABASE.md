# ClaimsDesk Test Automation: Data

## 1. Technology

This project has **no database**, and adding one would be waste. This file defines the test data and result files instead. The ClaimsDesk schema belongs to the ClaimsDesk project.

## 2. Two kinds of test data

| Kind | Source | Rule |
|---|---|---|
| Reference data | ClaimsDesk demo seed: users, policies, policyholders | Read only. Tests never change it |
| Working data | Created by each test through the API: claims, notes, payments, extra users | Each test makes its own |

## 3. Relationships

```mermaid
erDiagram
  SEEDED_POLICY ||--o{ TEST_CLAIM : covers
  TEST_CLAIM ||--o{ TEST_NOTE : has
  TEST_CLAIM ||--o{ TEST_PAYMENT : has
  TEST_RUN ||--o{ TEST_RESULT : contains
  TEST_RUN ||--o{ BUG_RESULT : contains
  TEST_RESULT }o--o{ REQUIREMENT : covers
```

## 4. Builders

| Builder | Result |
|---|---|
| New claim | A claim on a seeded policy with coverage high enough for the test |
| Claim in review | The above, assigned and started |
| Claim with pending payment | The above, with a payment over the adjuster's limit |
| Settled claim, denied claim | Finished claims |
| Temporary user | A user with a chosen role and limit, deactivated afterwards |

Builders call the API as the correct role. They return the created objects and never guess IDs.

## 5. Isolation

- Descriptions start with a unique run and test ID, so searches find only a test's own data.
- Coverage applies per claim, so tests may share a seeded policy.
- Overview figures cover all claims. Those tests run in a separate, single-worker group on a second copy of ClaimsDesk and compare before and after values.
- Claims can't be deleted by design. A clean state comes from recreating the container's database.
- Payments still waiting at the end of a test are rejected, so the approval list doesn't grow.

## 6. Result files

### results.json
| Field | Type | Rules |
|---|---|---|
| runId | string | unique |
| claimsdeskVersion, commit | string | required |
| startedAt | string | ISO 8601 |
| durationMs | number | 0 or more |
| results | array | one entry per test and browser |

Each result: `title`, `area`, `browser`, `status` (`passed`, `failed`, `flaky`, `skipped` or `known`), `durationMs`, `requirements` (list), and for a failed test `failure` (`assertion` or `other`). `known` is a test that fails as expected because of a bug in docs/known-bugs.md.

### bugs.json
| Field | Type | Rules |
|---|---|---|
| id | string | matches the patch file name |
| description | string | required |
| requirement | string | ClaimsDesk requirement it breaks |
| status | string | `caught`, `missed` or `invalid` |
| caughtBy | array | test titles, not empty when caught |
| reason | string | why it is invalid |

The file also holds `claimsdeskVersion`, `commit` and `startedAt`. The summary fails when the two files are about different commits.

Both files are checked against a schema before the summary is written.

## 7. Indexes, row-level security, migrations

Not applicable. If a result format changes, the generator and its tests change in the same commit.

## 8. Sensitive data

Only synthetic names and `example.com` addresses. Saved sessions and traces stay out of Git.

## 9. Retention and recovery

CI keeps traces for 7 days and reports for 30. Everything can be recreated by running the suite again at the same version.
