import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase } from '@playwright/test/reporter';
import { pinned } from '../app/claimsdesk.ts';
import { areas, type RunResults, type Status, type TestResult } from './results.ts';

const statuses = {
  expected: 'passed',
  unexpected: 'failed',
  flaky: 'flaky',
  skipped: 'skipped',
} as const satisfies Record<ReturnType<TestCase['outcome']>, Status>;

/** Writes results/results.json, which the summary page is made from. */
export default class ResultsReporter implements Reporter {
  private suite: Suite | null = null;

  onBegin(_config: FullConfig, suite: Suite) {
    this.suite = suite;
  }

  onEnd(result: FullResult) {
    const run: RunResults = {
      runId: randomUUID(),
      claimsdeskVersion: pinned.version,
      commit: pinned.commit,
      startedAt: result.startTime.toISOString(),
      durationMs: Math.round(result.duration),
      results: (this.suite?.allTests() ?? []).map(toResult),
    };
    const file = resolve(process.env.RESULTS_FILE ?? 'results/results.json');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(run, null, 2));
  }
}

function toResult(test: TestCase): TestResult {
  const outcome = statuses[test.outcome()];
  const status = outcome === 'passed' && test.expectedStatus === 'failed' ? 'known' : outcome;
  const last = test.results.at(-1);
  const project = test.parent.project();
  return {
    // The first three parts are the run, the project and the file.
    title: test.titlePath().slice(3).join(' › '),
    area: test.tags.find((tag) => tag in areas) ?? 'none',
    browser: project?.metadata.browser as string,
    status,
    durationMs: last?.duration ?? 0,
    requirements: test.tags.filter((tag) => /^@N?FR\d+$/.test(tag)).map((tag) => tag.slice(1)),
    ...(status === 'failed' && {
      // Running out of time while waiting to click says nothing about the behaviour.
      failure:
        last?.status === 'failed' &&
        last.errors.some((e) => /expect\(|expect\./.test(e.message ?? ''))
          ? 'assertion'
          : 'other',
    }),
  };
}
