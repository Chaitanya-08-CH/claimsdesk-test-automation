import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { ApiClient } from '../api/client.ts';
import {
  buildImage,
  compose,
  fetchSource,
  imageExists,
  loadPasswords,
  pinnedImage,
  root,
  start,
  stop,
  type Stack,
} from './claimsdesk.ts';

/** Measures the claims list on its own ClaimsDesk with 10,000 extra claims, then removes it. */
const k6 = 'grafana/k6:2.4.0';
const stack: Stack = { name: 'claimsdesk-qa-perf', port: 8102, limits: false };
const url = `http://localhost:${stack.port}`;

loadPasswords();
await fetchSource();
if (!(await imageExists(pinnedImage))) await buildImage(pinnedImage);
try {
  await start(stack);
  await compose(stack, pinnedImage, 'run', '--rm', 'migrate', 'seed-performance');
  const user = await ApiClient.signIn(
    url,
    'dana@claimsdesk.example',
    process.env.DEMO_PASSWORD ?? '',
  );
  const { cookies } = await user.session();
  await user.dispose();

  // The session goes through the environment, so it isn't in the list of running programs.
  const { status } = spawnSync(
    'docker',
    [
      ...['run', '--rm', '--interactive', '--network=host', '--env=BASE_URL', '--env=SESSION'],
      `--volume=${join(root, 'performance')}:/scripts:ro`,
      ...[k6, 'run', '--quiet', '/scripts/claims-list.js'],
    ],
    {
      stdio: ['ignore', 'inherit', 'inherit'],
      env: {
        ...process.env,
        BASE_URL: url,
        SESSION: cookies.map((c) => `${c.name}=${c.value}`).join('; '),
      },
    },
  );
  process.exitCode = status ?? 1;
} finally {
  await stop(stack);
}
