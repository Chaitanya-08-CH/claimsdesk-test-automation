import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BugResult, BugResults, RunResults } from '../report/results.ts';
import {
  buildImage,
  fetchSource,
  imageExists,
  loadPasswords,
  mainStack,
  pinned,
  pinnedImage,
  quietStack,
  root,
  run,
  start,
  stop,
  work,
  type Stack,
} from './claimsdesk.ts';
import { grepFor, judge, type PlantedBug } from './judge.ts';

/**
 * Plants each bug from mutations/ in a copy of ClaimsDesk and checks that the listed tests
 * notice it. `npm run bugs -- 05 07` checks only those two and keeps the other results.
 */
const bugsAtOnce = Number(process.env.BUGS_AT_ONCE ?? 2);
const resultsFile = join(root, 'results/bugs.json');
const folder = join(root, 'mutations');

const bugs = readdirSync(folder)
  .filter((file) => file.endsWith('.json'))
  .sort()
  .map((file) => ({
    id: file.slice(0, -'.json'.length),
    ...(JSON.parse(readFileSync(join(folder, file), 'utf8')) as Omit<PlantedBug, 'id'>),
  }));
const wanted = process.argv.slice(2);
const chosen = bugs.filter((b) => wanted.length === 0 || wanted.some((id) => b.id.startsWith(id)));
if (chosen.length === 0) throw new Error(`No planted bug starts with ${wanted.join(' or ')}.`);

/** Runs these tests and reads their results. Failed tests are an answer here, not an error. */
async function runTests(name: string, titles: string[], env: Record<string, string> = {}) {
  const file = join(work, 'results', `${name}.json`);
  rmSync(file, { force: true });
  const args = ['playwright', 'test', '--grep', grepFor(titles), '--retries=0', '--trace=off'];
  args.push('--reporter=./src/report/reporter.ts', `--output=${join(work, 'output', name)}`);
  const problem = await run('npx', args, { ...env, RESULTS_FILE: file }).catch((e: unknown) => e);
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as RunResults;
  } catch {
    throw problem instanceof Error ? problem : new Error(`The tests for ${name} left no results.`);
  }
}

async function check(bug: PlantedBug): Promise<BugResult> {
  const source = join(work, 'bugs', bug.id);
  const image = `claimsdesk:bug-${bug.id}`;
  const stack: Stack = {
    name: `claimsdesk-bug-${bug.id}`,
    port: 8200 + Number(bug.id.slice(0, 2)),
    limits: false,
  };
  try {
    await fetchSource(source);
    await run('git', ['-C', source, 'apply', join(folder, `${bug.id}.patch`)]);
    await buildImage(image, source);
    await start(stack, image);
    const url = `http://localhost:${stack.port}`;
    return judge(bug, await runTests(bug.id, bug.tests, { BASE_URL: url }));
  } catch (error) {
    const { id, description, requirement } = bug;
    const reason = error instanceof Error ? error.message : String(error);
    return { id, description, requirement, status: 'invalid', caughtBy: [], reason };
  } finally {
    await stop(stack, image).catch(() => undefined);
    await run('docker', ['image', 'rm', '--force', image]).catch(() => undefined);
    rmSync(source, { recursive: true, force: true });
  }
}

loadPasswords();
const startedAt = new Date().toISOString();
await fetchSource();
if (!(await imageExists(pinnedImage))) await buildImage(pinnedImage);
await Promise.all([start(mainStack), start(quietStack)]);

console.log('Running the listed tests on the unchanged app.');
const titles = [...new Set(chosen.flatMap((bug) => bug.tests))];
const baseline = await runTests('unchanged', titles);
const notPassed = titles.filter(
  (title) => !baseline.results.some((r) => r.title === title && r.status === 'passed'),
);
if (notPassed.length > 0) {
  throw new Error(`These tests must pass on the unchanged app first:\n${notPassed.join('\n')}`);
}

const results = readEarlier();
const queue = [...chosen];
await Promise.all(
  Array.from({ length: bugsAtOnce }, async () => {
    for (let bug = queue.shift(); bug; bug = queue.shift()) {
      const result = await check(bug);
      results.set(bug.id, result);
      console.log(
        `${result.status.padEnd(8)}${bug.id}${result.reason ? `: ${result.reason}` : ''}`,
      );
    }
  }),
);

const report: BugResults = {
  claimsdeskVersion: pinned.version,
  commit: pinned.commit,
  startedAt,
  bugs: bugs.flatMap((bug) => results.get(bug.id) ?? []),
};
mkdirSync(join(root, 'results'), { recursive: true });
writeFileSync(resultsFile, JSON.stringify(report, null, 2));
if (chosen.some((bug) => results.get(bug.id)?.status !== 'caught')) process.exitCode = 1;

/** Results from an earlier check of the same ClaimsDesk, when only some bugs are checked now. */
function readEarlier() {
  if (chosen.length === bugs.length) return new Map<string, BugResult>();
  try {
    const earlier = JSON.parse(readFileSync(resultsFile, 'utf8')) as BugResults;
    if (earlier.commit !== pinned.commit) return new Map<string, BugResult>();
    return new Map(earlier.bugs.map((bug) => [bug.id, bug]));
  } catch {
    return new Map<string, BugResult>();
  }
}
