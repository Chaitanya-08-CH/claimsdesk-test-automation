import type { BugResult, RunResults } from '../report/results.ts';

export interface PlantedBug {
  id: string;
  description: string;
  requirement: string;
  /** The tests that should notice it, chosen before the first bug check. */
  tests: string[];
}

/**
 * A bug is caught only when a listed test failed because an expectation about the product did
 * not hold. A crash, a time limit or a test that never ran proves nothing.
 */
export function judge({ tests, ...bug }: PlantedBug, run: RunResults): BugResult {
  const listed = run.results.filter((r) => tests.includes(r.title));
  const result = (status: BugResult['status'], caughtBy: string[] = [], reason?: string) => ({
    ...bug,
    status,
    caughtBy,
    ...(reason && { reason }),
  });
  const absent = tests.filter((title) => !listed.some((r) => r.title === title));
  if (absent.length > 0)
    return result('invalid', [], `These tests did not run: ${absent.join('; ')}`);

  const caughtBy = listed.filter((r) => r.failure === 'assertion').map((r) => r.title);
  if (caughtBy.length > 0) return result('caught', caughtBy);
  const broken = listed.filter((r) => r.status !== 'passed');
  if (broken.length > 0) {
    return result(
      'invalid',
      [],
      `Failed, but not on an expectation: ${broken.map((r) => r.title).join('; ')}`,
    );
  }
  return result('missed');
}

/** For Playwright's --grep, which sees the parts of a title with their tags in between. */
export const grepFor = (titles: string[]) =>
  titles
    .map((title) =>
      title
        .split(' › ')
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('(?: @\\S+)* '),
    )
    .join('|');
