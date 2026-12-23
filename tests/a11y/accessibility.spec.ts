import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { Builders, Team } from '../../src/data/builders.ts';
import { expect, test } from '../../src/fixtures/test.ts';
import { ClaimPage } from '../../src/pages/pages.ts';

interface Screen {
  name: string;
  person: keyof Team;
  open: string | ((build: Builders) => Promise<string>);
  /** What to do before looking, such as opening a dialog. */
  act?: (page: Page) => Promise<void>;
  requirement?: string;
}
const press = (name: string | RegExp) => async (page: Page) => {
  await page.getByRole('button', { name }).first().click();
};
const inReview = async (build: Builders) => `/claims/${(await build.inReview()).id}`;

const screens: Screen[] = [
  { name: 'sign in', person: 'signedOut', open: '/sign-in' },
  { name: 'claims', person: 'owner', open: '/claims' },
  { name: 'claims without matches', person: 'owner', open: '/claims?search=zzzzzz' },
  {
    name: 'new claim with messages',
    person: 'owner',
    open: '/claims/new',
    act: async (page) => {
      await page.getByLabel('Policy number or policyholder').fill('AUT');
      await press(/^Choose AUT/)(page);
      await press('Register claim')(page);
    },
  },
  {
    name: 'claim',
    person: 'owner',
    open: async (build) => `/claims/${(await build.withPendingPayment()).claim.id}`,
  },
  {
    name: 'payment form with messages',
    person: 'owner',
    open: inReview,
    act: async (page) => {
      const claim = new ClaimPage(page);
      await claim.fillPayment('0');
      await claim.button('Approve payment').click();
    },
  },
  { name: 'deny dialog', person: 'owner', open: inReview, act: press('Deny claim') },
  { name: 'assign dialog', person: 'manager', open: inReview, act: press('Change owner') },
  { name: 'account', person: 'owner', open: '/account' },
  { name: 'page not allowed', person: 'owner', open: '/users' },
  { name: 'missing page', person: 'owner', open: '/nothing-here' },
  { name: 'overview', person: 'manager', open: '/overview' },
  { name: 'approvals', person: 'manager', open: '/approvals' },
  { name: 'reject dialog', person: 'manager', open: '/approvals', act: press(/^Reject/) },
  { name: 'users', person: 'admin', open: '/users' },
  { name: 'add user dialog', person: 'admin', open: '/users', act: press('Add user') },
];

/** Opens the screen and waits until its content is there. */
async function show(screen: Screen, build: Builders, page: Page) {
  if (screen.name === 'reject dialog') await build.withPendingPayment();
  await page.goto(typeof screen.open === 'string' ? screen.open : await screen.open(build));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await screen.act?.(page);
  await expect(page.getByText('Loading')).toHaveCount(0);
}

test.describe('accessibility', { tag: '@a11y' }, () => {
  for (const screen of screens) {
    test(
      `${screen.name} has no serious problem`,
      { tag: '@NFR4' },
      async ({ build, team, openAs }) => {
        const page = await openAs(team[screen.person]);
        await show(screen, build, page);

        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();

        const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(serious.map((v) => `${v.help}: ${v.nodes.map((n) => n.html).join(' ')}`)).toEqual(
          [],
        );
      },
    );

    test(
      `${screen.name} fits a 360 pixel wide screen`,
      { tag: '@NFR5' },
      async ({ build, team, openAs }) => {
        const page = await openAs(team[screen.person]);
        await page.setViewportSize({ width: 360, height: 740 });
        await show(screen, build, page);

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );

        expect(overflow, 'pixels the page scrolls sideways').toBeLessThanOrEqual(0);
      },
    );
  }

  test(
    'a claim can be assigned with only the keyboard',
    { tag: '@NFR4' },
    async ({ build, team, openAs }) => {
      const { id } = await build.claim();
      const page = await openAs(team.manager, `/claims/${id}`);
      const claim = new ClaimPage(page);
      await expect(claim.button('Assign')).toBeVisible();
      await page.reload();
      await expect(claim.button('Assign')).toBeVisible();

      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('main')).toBeFocused();

      await claim.button('Assign').focus();
      await page.keyboard.press('Enter');
      await expect(claim.dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(claim.dialog).toHaveCount(0);
      await expect(claim.button('Assign'), 'focus should return to the button').toBeFocused();
    },
  );
});
