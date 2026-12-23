import { test as base, type BrowserContext, type Page } from '@playwright/test';
import { ApiClient, type CallLog } from '../api/client.ts';
import { Builders, demoPassword, type Team } from '../data/builders.ts';

interface TestFixtures {
  build: Builders;
  /** A browser window signed in as this person. */
  openAs: (person: ApiClient, address?: string) => Promise<Page>;
  calls: CallLog;
}
interface WorkerFixtures {
  address: string;
  workerCalls: CallLog;
  /** Everyone signs in once per worker. A test about signing in or out makes its own session. */
  team: Team;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  address: [async ({}, use, info) => use(info.project.use.baseURL ?? ''), { scope: 'worker' }],
  workerCalls: [async ({}, use) => use([]), { scope: 'worker' }],
  team: [
    async ({ address, workerCalls }, use) => {
      const signIn = (name: string) =>
        ApiClient.signIn(address, `${name}@claimsdesk.example`, demoPassword(), workerCalls);
      const team: Team = {
        owner: await signIn('dana'),
        other: await signIn('marcus'),
        manager: await signIn('helen'),
        admin: await signIn('tom'),
        signedOut: await ApiClient.anonymous(address, workerCalls),
      };
      await use(team);
      await Promise.all(Object.values(team).map((client: ApiClient) => client.dispose()));
    },
    { scope: 'worker' },
  ],
  // Automatic, so every failed test shows its API calls.
  calls: [
    async ({ workerCalls }, use, info) => {
      workerCalls.length = 0;
      await use(workerCalls);
      if (info.status !== info.expectedStatus && workerCalls.length > 0) {
        await info.attach('API calls', { body: workerCalls.join('\n'), contentType: 'text/plain' });
      }
    },
    { auto: true },
  ],
  build: async ({ team, address, calls }, use) => {
    const build = new Builders(team, address, calls);
    await use(build);
    await build.cleanUp();
  },
  openAs: async ({ browser }, use) => {
    const windows: BrowserContext[] = [];
    await use(async (person, address = '/') => {
      const context = await browser.newContext({ storageState: await person.session() });
      windows.push(context);
      const page = await context.newPage();
      await page.goto(address);
      return page;
    });
    for (const context of windows) await context.close();
  },
});

export { expect } from '@playwright/test';
