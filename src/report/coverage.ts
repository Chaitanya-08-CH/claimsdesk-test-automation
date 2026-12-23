import type { Requirement } from './requirements.ts';
import type { Status } from './results.ts';

export interface Covered extends Requirement {
  tests: number;
  result: 'No test' | 'Failed' | 'Passed' | 'Checked elsewhere';
  /** Why no test here covers it. */
  reason?: string;
}
interface Tagged {
  requirements: string[];
  status: Status;
}

const order: Covered['result'][] = ['No test', 'Failed', 'Checked elsewhere', 'Passed'];

/** Every ClaimsDesk requirement with its tests, gaps first. Skipped tests don't count. */
export function coverage(
  requirements: Requirement[],
  tests: Tagged[],
  reasons: Record<string, string>,
): Covered[] {
  const ran = tests.filter((test) => test.status !== 'skipped');
  return requirements
    .map((requirement): Covered => {
      const own = ran.filter((test) => test.requirements.includes(requirement.id));
      const reason = reasons[requirement.id];
      if (own.length === 0) {
        return reason
          ? { ...requirement, tests: 0, result: 'Checked elsewhere', reason }
          : { ...requirement, tests: 0, result: 'No test' };
      }
      const hasFailed = own.some((test) => test.status === 'failed');
      return { ...requirement, tests: own.length, result: hasFailed ? 'Failed' : 'Passed' };
    })
    .sort((a, b) => order.indexOf(a.result) - order.indexOf(b.result));
}

/** Tags that name a requirement ClaimsDesk doesn't have, usually after a typing mistake. */
export function unknownTags(requirements: Requirement[], tests: Tagged[]) {
  const known = new Set(requirements.map((r) => r.id));
  return [...new Set(tests.flatMap((test) => test.requirements))].filter((id) => !known.has(id));
}
