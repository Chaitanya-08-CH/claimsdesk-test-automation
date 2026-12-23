import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { root } from '../app/claimsdesk.ts';
import { loadBugs, loadRun, readReasons, readRequirementList } from './files.ts';
import { buildSummary } from './summary.ts';

/** Makes site/ from the result files: the summary, the Playwright report and the bug patches. */
process.chdir(root);
const { repository } = JSON.parse(readFileSync('package.json', 'utf8')) as { repository: string };
const html = buildSummary({
  run: loadRun('results/results.json'),
  bugs: loadBugs('results/bugs.json'),
  requirements: readRequirementList(),
  reasons: readReasons(),
  repository,
});

rmSync('site', { recursive: true, force: true });
mkdirSync('site/patches', { recursive: true });
writeFileSync('site/index.html', html);
if (existsSync('playwright-report'))
  cpSync('playwright-report', 'site/report', { recursive: true });
for (const file of readdirSync('mutations').filter((name) => name.endsWith('.patch'))) {
  // As text, so a browser shows it instead of downloading it.
  cpSync(join('mutations', file), join('site/patches', file.replace(/\.patch$/, '.txt')));
}
console.log('Wrote site/index.html');
