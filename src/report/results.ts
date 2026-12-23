/** The shapes of the result files. DATABASE.md section 6 describes them. */
/** "known" is a test that fails as expected, because of a bug in docs/known-bugs.md. */
export type Status = 'passed' | 'failed' | 'flaky' | 'skipped' | 'known';

export interface TestResult {
  title: string;
  area: string;
  browser: string;
  status: Status;
  durationMs: number;
  requirements: string[];
  /** Only for failed tests: did an expectation fail, or did something else go wrong? */
  failure?: 'assertion' | 'other';
}
export interface RunResults {
  runId: string;
  claimsdeskVersion: string;
  commit: string;
  startedAt: string;
  durationMs: number;
  results: TestResult[];
}
export interface BugResult {
  id: string;
  description: string;
  requirement: string;
  status: 'caught' | 'missed' | 'invalid';
  caughtBy: string[];
  /** Why it is invalid. */
  reason?: string;
}
export interface BugResults {
  claimsdeskVersion: string;
  commit: string;
  startedAt: string;
  bugs: BugResult[];
}

/** Every area the full run must have. The report says "Not run" for one without results. */
export const areas = {
  '@api': 'API rules',
  '@permissions': 'Permissions',
  '@contract': 'Contract',
  '@ui': 'Browser journeys',
  '@a11y': 'Accessibility',
} as const;
