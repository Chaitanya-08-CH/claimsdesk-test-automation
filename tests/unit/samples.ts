import type { SummaryInput } from '../../src/report/summary.ts';
import {
  areas,
  type BugResult,
  type RunResults,
  type TestResult,
} from '../../src/report/results.ts';

export const result = (change: Partial<TestResult> = {}): TestResult => ({
  title: 'group › test',
  area: '@api',
  browser: 'chromium',
  status: 'passed',
  durationMs: 10,
  requirements: ['FR1'],
  ...change,
});

export const runOf = (results: TestResult[]): RunResults => ({
  runId: 'run-1',
  claimsdeskVersion: '1.0.0',
  commit: '0123456789abcdef',
  startedAt: '2026-01-02T03:04:05.000Z',
  durationMs: 65_000,
  results,
});

export const bugOf = (change: Partial<BugResult> = {}): BugResult => ({
  id: '01-x',
  description: 'A planted bug',
  requirement: 'FR1',
  status: 'caught',
  caughtBy: ['group › test'],
  ...change,
});

/** A run in which everything went well. */
export function goodInput(extra: TestResult[] = [], bugs = [bugOf()]): SummaryInput {
  const one = Object.keys(areas).map((area) => result({ area }));
  const { commit, claimsdeskVersion, startedAt } = runOf([]);
  return {
    run: { data: runOf([...one, ...extra]) },
    bugs: { data: { commit, claimsdeskVersion, startedAt, bugs } },
    requirements: [{ id: 'FR1', text: 'The first rule.' }],
    reasons: {},
    repository: 'https://example.com/repo',
  };
}
