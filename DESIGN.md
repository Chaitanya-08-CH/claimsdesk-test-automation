# ClaimsDesk Test Automation: Design

This project has one page of its own: the run summary. This file covers that page and how failures read.

## 1. Direction

A test result is a short report, not a dashboard. The first line answers "is it safe to merge?" and everything below supports that answer.

Principles:

1. Verdict first, detail second.
2. Missing results are never shown as good news.
3. Every number links to its proof.
4. Text and tables before charts.

## 2. Colours and type

| Token | Value | Use |
|---|---|---|
| `bg` | #FFFFFF | Background |
| `text` | #1B1F23 | Text |
| `muted` | #59636E | Secondary text |
| `line` | #D1D9E0 | Table lines |
| `pass` | #1A7F37 | Passed, caught |
| `fail` | #B42318 | Failed, missed |
| `flaky` | #8A5A00 | Needed a retry |
| `none` | #59636E | Not run, invalid |

System sans-serif; monospace for test names and codes. Sizes: 14, 16, 20, 28 px.

## 3. Spacing and layout

One column, up to 960 px wide. Steps: 4, 8, 16, 24, 40 px. No cards or shadows. Sections are separated by space and a line.

## 4. Page order

1. Verdict sentence: "Passed: 214 tests, 0 failed, 1 flaky."
2. Run facts: ClaimsDesk version, commit, date, duration, browsers.
3. Results by area.
4. Planted bugs: description with a link to the patch, caught or missed, and by which test.
5. Requirement coverage, gaps first.
6. Flaky tests and known failures.

The numbers above are examples of format, not results.

## 5. Components

| Component | Rules |
|---|---|
| Verdict | One sentence and a text label. Shown as failed if anything failed, is missing or is invalid |
| Result table | Counts right-aligned; words, not only colour |
| Status word | Passed, Failed, Flaky, Not run, Caught, Missed, Invalid, No test, Checked elsewhere |
| Link to proof | Goes to the Playwright report, trace or patch file |

## 6. Navigation and forms

Links at the top jump to each section. There are no forms.

## 7. States

- **Loading:** none; the page is static.
- **Empty:** "Not run" with the reason, if known.
- **Error:** if a result file can't be read, the verdict is Failed and names the file.

## 8. Failure messages

A failure should be understandable without opening the code.

- Test names read as behaviour: "manager cannot approve a payment they requested".
- Steps are named in plain words.
- Assertion messages say what was expected in product terms.
- Each failure attaches a trace, a screenshot and the API calls, with cookies and tokens removed.

## 9. Interactions and responsive behaviour

No animation. Tables scroll inside their own area below 640 px, and the page itself never scrolls sideways.

## 10. Accessibility

WCAG 2.2 AA: one main heading, real table headers, visible focus, 4.5:1 contrast and no meaning by colour alone. The page is checked by the same accessibility tests.
