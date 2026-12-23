import { coverage } from './coverage.ts';
import type { Loaded } from './files.ts';
import type { Requirement } from './requirements.ts';
import {
  areas,
  type BugResults,
  type RunResults,
  type Status,
  type TestResult,
} from './results.ts';

export interface SummaryInput {
  run: Loaded<RunResults>;
  bugs: Loaded<BugResults>;
  requirements: Requirement[];
  reasons: Record<string, string>;
  repository: string;
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

type Tone = 'pass' | 'fail' | 'flaky' | 'none';
const word = (text: string, tone: Tone) => `<strong class="${tone}">${text}</strong>`;

/** The whole page. Anything missing, broken or invalid makes the verdict "Failed". */
export function buildSummary(input: SummaryInput): string {
  const run = 'data' in input.run ? input.run.data : null;
  const bugs = 'data' in input.bugs ? input.bugs.data : null;
  const results = run?.results ?? [];
  const covered = coverage(input.requirements, results, input.reasons);
  const verdict = judgeRun(input, covered.filter((c) => c.result === 'No test').length);

  return page(verdict.passed, [
    `<h1>${verdict.passed ? word('Passed', 'pass') : word('Failed', 'fail')}: ${escape(verdict.counts)}</h1>`,
    verdict.problems.length > 0
      ? `<ul>${verdict.problems.map((p) => `<li>${escape(p)}</li>`).join('')}</ul>`
      : '',
    facts(run, results),
    `<nav aria-label="Sections"><a href="#areas">Results by area</a> <a href="#bugs">Planted bugs</a>
      <a href="#requirements">Requirements</a> <a href="#attention">Flaky and known failures</a>
      <a href="report/index.html">Full Playwright report</a></nav>`,
    section('areas', 'Results by area', areaTable(results)),
    section('bugs', 'Planted bugs', bugTable(bugs)),
    section(
      'requirements',
      'ClaimsDesk requirements',
      table(
        ['Requirement', 'What it says', 'Tests', 'Result'],
        covered.map((c) => [
          c.id,
          escape(c.text) + (c.reason ? `<br><span class="muted">${escape(c.reason)}</span>` : ''),
          c.tests,
          word(
            c.result,
            c.result === 'Passed' ? 'pass' : c.result === 'Checked elsewhere' ? 'none' : 'fail',
          ),
        ]),
      ),
    ),
    section('attention', 'Flaky and known failures', attention(results, input.repository)),
  ]);
}

function judgeRun({ run, bugs }: SummaryInput, gaps: number) {
  const problems: string[] = [];
  const describe = (loaded: Loaded<unknown>, name: string) => {
    if ('problem' in loaded) problems.push(`${loaded.problem}.`);
    if ('missing' in loaded) problems.push(`${name}: not run.`);
  };
  describe(run, 'Tests');
  describe(bugs, 'Planted bugs');
  const results = 'data' in run ? run.data.results : [];
  if ('data' in run) {
    for (const [tag, name] of Object.entries(areas)) {
      if (!results.some((r) => r.area === tag && r.status !== 'skipped'))
        problems.push(`${name}: not run.`);
    }
    if ('data' in bugs && bugs.data.commit !== run.data.commit)
      problems.push('The bug check used another version of ClaimsDesk than the tests.');
  }
  if ('data' in bugs) {
    if (bugs.data.bugs.length === 0) problems.push('Planted bugs: not run.');
    const count = (status: string) => bugs.data.bugs.filter((b) => b.status === status).length;
    if (count('missed')) problems.push(`${plural(count('missed'), 'planted bug')} missed.`);
    if (count('invalid')) problems.push(`${plural(count('invalid'), 'planted bug')} invalid.`);
  }
  if (gaps > 0) problems.push(`${plural(gaps, 'requirement')} without a test.`);

  const count = (status: Status) => results.filter((r) => r.status === status).length;
  const known = count('known');
  const counts =
    `${plural(results.length, 'test')}, ${count('failed')} failed, ${count('flaky')} flaky` +
    (known ? `, ${plural(known, 'known failure')}` : '') +
    (count('skipped') ? `, ${count('skipped')} skipped` : '') +
    '.';
  return { passed: problems.length === 0 && count('failed') === 0, counts, problems };
}

function facts(run: RunResults | null, results: TestResult[]) {
  if (!run) return '';
  const seconds = Math.round(run.durationMs / 1000);
  const rows = {
    ClaimsDesk: `${run.claimsdeskVersion}, commit ${run.commit.slice(0, 12)}`,
    Date: `${run.startedAt.slice(0, 16).replace('T', ' ')} UTC`,
    Duration: `${Math.floor(seconds / 60)} min ${seconds % 60} s`,
    Browsers: [...new Set(results.map((r) => r.browser))].join(', '),
  };
  return `<dl>${Object.entries(rows)
    .map(([name, value]) => `<div><dt>${name}</dt><dd>${escape(value)}</dd></div>`)
    .join('')}</dl>`;
}

function areaTable(results: TestResult[]) {
  return table(
    ['Area', 'Tests', 'Passed', 'Failed', 'Flaky', 'Known', 'Result'],
    Object.entries(areas).map(([tag, name]) => {
      const own = results.filter((r) => r.area === tag && r.status !== 'skipped');
      const count = (status: Status) => own.filter((r) => r.status === status).length;
      return [
        name,
        own.length,
        count('passed'),
        count('failed'),
        count('flaky'),
        count('known'),
        own.length === 0
          ? word('Not run', 'none')
          : count('failed') > 0
            ? word('Failed', 'fail')
            : count('flaky') > 0
              ? word('Flaky', 'flaky')
              : word('Passed', 'pass'),
      ];
    }),
  );
}

const bugWords = {
  caught: word('Caught', 'pass'),
  missed: word('Missed', 'fail'),
  invalid: word('Invalid', 'fail'),
};

function bugTable(bugs: BugResults | null) {
  if (!bugs || bugs.bugs.length === 0) return `<p>${word('Not run', 'none')}</p>`;
  const caught = bugs.bugs.filter((b) => b.status === 'caught').length;
  return (
    `<p>Each bug was put into a copy of ClaimsDesk on purpose. The tests noticed ${caught} of ${bugs.bugs.length}.</p>` +
    table(
      ['Bug', 'Breaks', 'Result', 'Noticed by'],
      bugs.bugs.map((b) => [
        `<a href="patches/${escape(b.id)}.txt">${escape(b.description)}</a>`,
        escape(b.requirement),
        bugWords[b.status],
        b.caughtBy.map((title) => `<code>${escape(title)}</code>`).join('<br>') ||
          escape(b.reason?.split('\n')[0] ?? 'No listed test'),
      ]),
    )
  );
}

function attention(results: TestResult[], repository: string) {
  const list = (status: Status) => {
    const items = results.filter((r) => r.status === status);
    return items.length === 0
      ? '<p>None.</p>'
      : `<ul>${items.map((r) => `<li><code>${escape(r.title)}</code>${r.browser === 'chromium' ? '' : ` in ${escape(r.browser)}`}</li>`).join('')}</ul>`;
  };
  return (
    `<h3>Flaky: passed only on a second try</h3>${list('flaky')}` +
    `<h3>Known: ClaimsDesk has the bug, and the test shows it</h3>${list('known')}` +
    `<p><a href="${escape(repository)}/blob/main/docs/known-bugs.md">Description of the known bugs</a></p>`
  );
}

const section = (id: string, title: string, content: string) =>
  `<section id="${id}" aria-labelledby="${id}-title"><h2 id="${id}-title">${title}</h2>${content}</section>`;

/** Cells hold finished HTML. Numbers are aligned to the right. */
function table(headers: string[], rows: (string | number)[][]) {
  const isNumber = headers.map(
    (_, i) => rows.length > 0 && rows.every((r) => typeof r[i] === 'number'),
  );
  const align = (i: number) => (isNumber[i] ? ' class="number"' : '');
  return `<div class="scroll" tabindex="0" role="region" aria-label="${headers[0]} table"><table>
<thead><tr>${headers.map((h, i) => `<th scope="col"${align(i)}>${h}</th>`).join('')}</tr></thead>
<tbody>${rows
    .map(
      ([first, ...rest]) =>
        `<tr><th scope="row">${first}</th>${rest.map((cell, i) => `<td${align(i + 1)}>${cell}</td>`).join('')}</tr>`,
    )
    .join('\n')}</tbody></table></div>`;
}

const page = (passed: boolean, parts: string[]) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${passed ? 'Passed' : 'Failed'}: ClaimsDesk test run</title>
<style>
body { max-width: 960px; margin: 40px auto; padding: 0 16px; background: #fff; color: #1b1f23;
  font: 16px/1.5 system-ui, sans-serif; }
h1 { margin: 0 0 16px; font-size: 28px; line-height: 1.25; }
h2 { margin: 0 0 16px; font-size: 20px; }
h3 { margin: 16px 0 8px; font-size: 16px; }
section { margin-top: 40px; padding-top: 24px; border-top: 1px solid #d1d9e0; }
dl { display: flex; flex-wrap: wrap; gap: 8px 40px; margin: 0 0 24px; }
dt, .muted { color: #59636e; font-size: 14px; }
dd { margin: 0; }
nav a { display: inline-block; margin-right: 16px; padding: 4px 0; }
a { color: inherit; text-underline-offset: 2px; }
a:focus-visible, .scroll:focus-visible { outline: 2px solid #1b1f23; outline-offset: 2px; }
.scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 8px 16px 8px 0; border-bottom: 1px solid #d1d9e0; text-align: left; vertical-align: top; }
thead th { color: #59636e; font-size: 14px; }
tbody th { font-weight: normal; }
.number { text-align: right; font-variant-numeric: tabular-nums; }
code { font: 14px/1.5 ui-monospace, monospace; overflow-wrap: anywhere; }
.pass { color: #1a7f37; }
.fail { color: #b42318; }
.flaky { color: #8a5a00; }
.none { color: #59636e; }
td strong { white-space: nowrap; }
@media (max-width: 640px) { table { min-width: 600px; } }
</style>
</head>
<body>
<main>
${parts.filter(Boolean).join('\n')}
</main>
</body>
</html>
`;
