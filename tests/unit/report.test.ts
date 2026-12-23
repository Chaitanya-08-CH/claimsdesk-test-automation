import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { coverage, unknownTags } from '../../src/report/coverage.ts';
import { loadBugs, loadRun } from '../../src/report/files.ts';
import { buildSummary, type SummaryInput } from '../../src/report/summary.ts';
import { bugOf, goodInput, result, runOf } from './samples.ts';

const folder = mkdtempSync(join(tmpdir(), 'report-'));
after(() => rmSync(folder, { recursive: true }));

const heading = (input: SummaryInput) =>
  (/<h1>(.*?)<\/h1>/s.exec(buildSummary(input))?.[1] ?? '').replace(/<[^>]+>/g, '');

test('a good run is reported as passed, with its numbers', () => {
  assert.equal(heading(goodInput()), 'Passed: 5 tests, 0 failed, 0 flaky.');
});

test('a flaky test is named and never counted as passed', () => {
  const html = buildSummary(goodInput([result({ title: 'group › shaky', status: 'flaky' })]));
  assert.match(html, /6 tests, 0 failed, 1 flaky/);
  assert.match(html, /<li><code>group › shaky<\/code><\/li>/);
});

test('a known failure is shown as known', () => {
  assert.equal(
    heading(goodInput([result({ status: 'known' })])),
    'Passed: 6 tests, 0 failed, 0 flaky, 1 known failure.',
  );
});

const bad: [string, (input: SummaryInput) => SummaryInput, RegExp][] = [
  ['a failed test', () => goodInput([result({ status: 'failed' })]), /1 failed/],
  ['no results', (i) => ({ ...i, run: { missing: true } }), /Tests: not run/],
  ['a broken file', (i) => ({ ...i, run: { problem: "x.json can't be read" } }), /x\.json can/],
  ['no bug check', (i) => ({ ...i, bugs: { missing: true } }), /Planted bugs: not run/],
  [
    'a missed bug',
    () => goodInput([], [bugOf({ status: 'missed', caughtBy: [] })]),
    /1 planted bug missed/,
  ],
  [
    'an invalid bug',
    () => goodInput([], [bugOf({ status: 'invalid', caughtBy: [] })]),
    /1 planted bug invalid/,
  ],
  [
    'an area without results',
    (i) => ({ ...i, run: { data: runOf([result()]) } }),
    /Accessibility: not run/,
  ],
  [
    'a requirement without a test',
    (i) => ({ ...i, requirements: [...i.requirements, { id: 'FR2', text: 'Another.' }] }),
    /1 requirement without a test/,
  ],
  [
    'results from two versions',
    (i) => ({ ...i, run: { data: { ...runOf([result()]), commit: 'other' } } }),
    /another version/,
  ],
];
for (const [name, change, message] of bad) {
  test(`${name} makes the verdict "Failed"`, () => {
    const input = change(goodInput());
    assert.match(heading(input), /^Failed: /);
    assert.match(buildSummary(input), message);
  });
}

test('text from tests is shown as text, not as markup', () => {
  const html = buildSummary(
    goodInput([result({ title: '<script>alert(1)</script>', status: 'flaky' })]),
  );
  assert.doesNotMatch(html, /<script>/);
});

test('gaps in the coverage come first, and a reason is not a gap', () => {
  const requirements = ['FR1', 'FR2', 'NFR1', 'FR3'].map((id) => ({ id, text: id }));
  const tests = [
    result({ requirements: ['FR1'] }),
    result({ requirements: ['FR3'], status: 'failed' }),
    result({ requirements: ['FR2'], status: 'skipped' }),
  ];
  assert.deepEqual(
    coverage(requirements, tests, { NFR1: 'Because.' }).map((c) => [c.id, c.result]),
    [
      ['FR2', 'No test'],
      ['FR3', 'Failed'],
      ['NFR1', 'Checked elsewhere'],
      ['FR1', 'Passed'],
    ],
  );
  assert.deepEqual(unknownTags(requirements, [result({ requirements: ['FR99', 'FR1'] })]), [
    'FR99',
  ]);
});

test('result files are checked before they are used', () => {
  const write = (name: string, content: unknown) => {
    const file = join(folder, name);
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
    return file;
  };
  const bugFile = (bug: object) => ({ ...runOf([]), bugs: [bug] });

  assert.ok('data' in loadRun(write('good.json', runOf([result()]))));
  assert.ok('data' in loadBugs(write('bugs.json', bugFile(bugOf()))));
  assert.deepEqual(loadRun(join(folder, 'none.json')), { missing: true });
  assert.ok('problem' in loadRun(write('broken.json', '{"runId":')));
  assert.ok('problem' in loadRun(write('other.json', { results: [] })));
  assert.ok('problem' in loadRun(write('odd.json', runOf([result({ status: 'great' as never })]))));
  const unproven = bugFile(bugOf({ caughtBy: [] }));
  assert.ok('problem' in loadBugs(write('unproven.json', unproven)), 'caught, but by nothing');
});
