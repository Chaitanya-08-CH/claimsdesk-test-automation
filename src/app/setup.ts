import { setTimeout as sleep } from 'node:timers/promises';
import {
  compose,
  mainStack,
  pinned,
  pinnedImage,
  quietStack,
  runningCommit,
} from './claimsdesk.ts';
import { checkHost } from './hosts.ts';
import { mainUrl, quietUrl } from './urls.ts';

/** Runs once before all tests. Any problem here stops the run with one message. */
export default async function setup() {
  for (const url of [mainUrl, quietUrl]) checkHost(url);
  if (!process.env.BASE_URL) {
    for (const stack of [mainStack, quietStack]) {
      const commit = await runningCommit(stack);
      if (commit === null)
        throw new Error('ClaimsDesk is not running. Start it: npm run app:start');
      if (commit !== pinned.commit) {
        throw new Error(
          `These tests are for ClaimsDesk ${pinned.commit}, but ${commit} is running. ` +
            'Run npm run app:stop, then npm run app:start.',
        );
      }
    }
    // Clears the sign-in counters that an earlier run used up.
    await compose(quietStack, pinnedImage, 'restart', '--timeout', '1', 'app');
  }
  await Promise.all([mainUrl, quietUrl].map(waitUntilReady));
}

async function waitUntilReady(url: string) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const response = await fetch(`${url}/health/ready`).catch(() => null);
    if (response?.ok) return;
    await sleep(250);
  }
  throw new Error(`ClaimsDesk at ${url} was not ready within 60 seconds.`);
}
