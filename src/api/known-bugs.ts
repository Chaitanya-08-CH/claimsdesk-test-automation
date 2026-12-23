/**
 * Differences from the published description that ClaimsDesk 1.0.0 is known to have.
 * docs/known-bugs.md describes them, and tests/contract/known-bugs.spec.ts fails on each.
 * Without this list, hundreds of tests about other things would fail for the same reason.
 */
const knownBugs: {
  bug: number;
  matches: (path: string, status: number, problem: string) => boolean;
}[] = [
  {
    bug: 1,
    matches: (_, status, problem) =>
      (status === 428 || status === 429) &&
      problem.startsWith("body must have required property 'type'"),
  },
  {
    bug: 2,
    matches: (path, status, problem) =>
      status === 200 && path.endsWith('/events') && /^\/\d+\/amount must be string/.test(problem),
  },
];

export const isKnown = (path: string, status: number, problem: string) =>
  knownBugs.some((known) => known.matches(path, status, problem));
