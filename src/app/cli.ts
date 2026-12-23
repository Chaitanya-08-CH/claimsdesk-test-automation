import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildImage,
  fetchSource,
  imageExists,
  loadPasswords,
  mainStack,
  pinnedImage,
  quietStack,
  root,
  sourceDir,
  start,
  stop,
} from './claimsdesk.ts';
import { readRequirements } from '../report/requirements.ts';

loadPasswords();
const command = process.argv[2];
if (command === 'start') {
  await fetchSource();
  if (!(await imageExists(pinnedImage))) {
    console.log('Building ClaimsDesk. This takes a minute or two the first time.');
    await buildImage(pinnedImage);
  }
  await Promise.all([start(mainStack), start(quietStack)]);
  console.log(`ClaimsDesk is ready on ports ${mainStack.port} and ${quietStack.port}.`);
} else if (command === 'stop') {
  await Promise.all([stop(mainStack), stop(quietStack)]);
} else if (command === 'pin') {
  // Copies what the tests compare against from the commit in claimsdesk/version.json.
  await fetchSource();
  copyFileSync(join(sourceDir, 'openapi/v1.json'), join(root, 'claimsdesk/openapi.json'));
  const requirements = readRequirements(readFileSync(join(sourceDir, 'PRD.md'), 'utf8'));
  writeFileSync(join(root, 'claimsdesk/requirements.json'), JSON.stringify(requirements, null, 2));
} else {
  console.error('Use start, stop or pin.');
  process.exitCode = 1;
}
