import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

/** Starts and stops ClaimsDesk with its own compose file, from the pinned commit. */
export const root = resolve(import.meta.dirname, '../..');
export const work = join(root, '.claimsdesk');
export const sourceDir = join(work, 'source');

export const pinned = JSON.parse(readFileSync(join(root, 'claimsdesk/version.json'), 'utf8')) as {
  version: string;
  commit: string;
  repository: string;
};
export const pinnedImage = `claimsdesk:${pinned.commit.slice(0, 12)}`;

export interface Stack {
  name: string;
  port: number;
  /** Without limits, tests can sign in as often as they need. */
  limits: boolean;
}

/** Most tests run here, at the same time. */
export const mainStack: Stack = { name: 'claimsdesk-qa', port: 8100, limits: false };
/** For tests that need the app to themselves, with its normal rate limits. */
export const quietStack: Stack = { name: 'claimsdesk-qa-quiet', port: 8101, limits: true };

const exec = promisify(execFile);

export async function run(command: string, args: string[], env: Record<string, string> = {}) {
  try {
    const { stdout } = await exec(command, args, {
      cwd: root,
      env: { ...process.env, ...env },
      maxBuffer: 64 * 1024 * 1024,
    });
    return stdout.trim();
  } catch (error) {
    const { stderr = '', stdout = '' } = error as { stderr?: string; stdout?: string };
    throw new Error(`${command} ${args.join(' ')} failed:\n${(stderr || stdout).slice(-3000)}`, {
      cause: error,
    });
  }
}

/** Passwords for local containers. Made once and kept in .env, which Git ignores. */
export function loadPasswords() {
  const file = join(root, '.env');
  if (!existsSync(file)) {
    const secret = () => randomBytes(18).toString('hex');
    writeFileSync(
      file,
      `DEMO_PASSWORD=${secret()}\nDB_OWNER_PASSWORD=${secret()}\nDB_APP_PASSWORD=${secret()}\n`,
      { mode: 0o600 },
    );
  }
  process.loadEnvFile(file);
}

/** Set CLAIMSDESK_SOURCE to a local clone to fetch from there instead of GitHub. */
export async function fetchSource(directory = sourceDir) {
  if (!existsSync(join(directory, '.git'))) {
    mkdirSync(directory, { recursive: true });
    await run('git', ['init', '--quiet', directory]);
  }
  const git = (...args: string[]) => run('git', ['-C', directory, ...args]);
  const current = await git('rev-parse', 'HEAD').catch(() => '');
  if (current !== pinned.commit) {
    const from = process.env.CLAIMSDESK_SOURCE ?? pinned.repository;
    await git('fetch', '--quiet', '--depth=1', from, pinned.commit);
    await git('checkout', '--quiet', '--force', pinned.commit);
  }
}

/** Set DOCKER_BUILD_FLAGS for machines that need extra options, such as "--network host". */
export const buildImage = (image: string, directory = sourceDir) =>
  run('docker', [
    'build',
    '--quiet',
    ...(process.env.DOCKER_BUILD_FLAGS?.split(' ') ?? []),
    `--label=org.opencontainers.image.revision=${pinned.commit}`,
    `--tag=${image}`,
    directory,
  ]);

export const imageExists = (image: string) =>
  run('docker', ['image', 'inspect', image]).then(
    () => true,
    () => false,
  );

export function compose(stack: Stack, image: string, ...args: string[]) {
  return run(
    'docker',
    ['compose', '--project-name', stack.name, '--file', join(sourceDir, 'compose.yaml'), ...args],
    {
      CLAIMSDESK_VERSION: image.split(':')[1] ?? '',
      PORT: String(stack.port),
      SIGN_IN_PER_MINUTE: stack.limits ? '10' : '100000',
      REQUESTS_PER_MINUTE: stack.limits ? '300' : '1000000',
    },
  );
}

export const start = (stack: Stack, image = pinnedImage) =>
  compose(stack, image, 'up', '--detach', '--no-build', '--wait', 'app');

/** Also deletes the data, so the next start is clean. */
export const stop = (stack: Stack, image = pinnedImage) =>
  compose(stack, image, 'down', '--volumes', '--timeout', '1');

/** The commit the running container was built from, or null when the app isn't one of ours. */
export async function runningCommit(stack: Stack): Promise<string | null> {
  try {
    const id = await compose(stack, pinnedImage, 'ps', '--quiet', 'app');
    if (!id) return null;
    const format = '{{index .Config.Labels "org.opencontainers.image.revision"}}';
    return await run('docker', ['inspect', '--format', format, id]);
  } catch {
    return null;
  }
}
