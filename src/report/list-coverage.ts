import { execFileSync } from 'node:child_process';
import { root } from '../app/claimsdesk.ts';
import { coverage, unknownTags } from './coverage.ts';
import { readReasons, readRequirementList } from './files.ts';

/** Lists the ClaimsDesk requirements and their tests. Fails when one has neither test nor reason. */
interface Suite {
  suites?: Suite[];
  specs?: { tags: string[] }[];
}
const output = execFileSync('npx', ['playwright', 'test', '--list', '--reporter=json'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
const collect = (suite: Suite): string[][] => [
  ...(suite.specs ?? []).map((spec) => spec.tags),
  ...(suite.suites ?? []).flatMap(collect),
];
const tests = collect(JSON.parse(output) as Suite).map((tags) => ({
  requirements: tags.map((tag) => tag.replace('@', '')).filter((tag) => /^N?FR\d+$/.test(tag)),
  status: 'passed' as const,
}));

const requirements = readRequirementList();
const rows = coverage(requirements, tests, readReasons());
for (const { id, tests: count, result, reason } of rows) {
  const note = result === 'Passed' ? `${count} tests` : (reason ?? 'NO TEST');
  console.log(`${id.padEnd(6)}${note}`);
}
const unknown = unknownTags(requirements, tests);
if (unknown.length > 0) console.error(`Unknown requirements: ${unknown.join(', ')}`);
if (unknown.length > 0 || rows.some((row) => row.result === 'No test')) process.exitCode = 1;
