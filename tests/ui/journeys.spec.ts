import { randomUUID } from 'node:crypto';
import { day, demoPassword } from '../../src/data/builders.ts';
import { expect, test } from '../../src/fixtures/test.ts';
import {
  ApprovalsPage,
  ClaimPage,
  ClaimsPage,
  navigation,
  NewClaimPage,
  SignInPage,
  UsersPage,
} from '../../src/pages/pages.ts';

test.describe('journeys', { tag: '@ui' }, () => {
  test(
    'an adjuster signs in, registers a claim and finds it again',
    { tag: ['@smoke', '@FR1', '@FR2'] },
    async ({ page, build }) => {
      const policy = await build.policy();
      await page.goto('/');
      await new SignInPage(page).signIn('dana@claimsdesk.example', demoPassword());
      await navigation(page).getByRole('link', { name: 'New claim' }).click();
      const claim = await new NewClaimPage(page).register(
        policy.policyNumber,
        day(),
        `${build.marker} Hail broke the windshield.`,
      );
      await expect(claim.heading).toBeVisible();
      await expect(claim.facts).toContainText(policy.policyNumber);
      const number = await claim.heading.innerText();

      const found = await new ClaimsPage(page).open(number);

      await expect(found.heading).toHaveText(number);
      await expect(page.getByText(build.marker)).toBeVisible();
    },
  );

  test(
    'an adjuster works on a claim and a manager approves the large payment',
    { tag: ['@smoke', '@FR3', '@FR6', '@FR8', '@FR10'] },
    async ({ build, team, openAs }) => {
      const { number, id } = await build.assigned();
      const claim = new ClaimPage(await openAs(team.owner, `/claims/${id}`));

      await claim.button('Start review').click();
      await claim.addNote('Called the policyholder.');
      await expect(claim.notes).toContainText('Called the policyholder.');
      await claim.fillPayment('1000.01');
      await claim.button('Send for approval').click();
      await expect(claim.payments).toContainText('$1,000.01');
      await expect(claim.button('Settle claim')).toBeHidden();

      const approvals = new ApprovalsPage(await openAs(team.manager, '/approvals'));
      await approvals.approve('$1,000.01', number);
      await expect(approvals.dialog).toBeHidden();
      await expect(approvals.decide('Approve', '$1,000.01', number)).toBeHidden();

      await claim.page.reload();
      await claim.button('Settle claim').click();
      await expect(claim.button('Settle claim')).toBeHidden();
      await expect(claim.facts).toContainText('Settled');
      await expect(claim.history).toContainText('Note added');
    },
  );

  test(
    'a manager rejects a payment and the adjuster denies the claim',
    { tag: ['@FR3', '@FR8'] },
    async ({ build, team, openAs }) => {
      const { claim: made } = await build.withPendingPayment();
      const approvals = new ApprovalsPage(await openAs(team.manager, '/approvals'));
      await approvals.reject('$1,000.01', made.number, 'The estimate is missing.');
      await expect(approvals.dialog).toBeHidden();

      const claim = new ClaimPage(await openAs(team.owner, `/claims/${made.id}`));
      await expect(claim.payments).toContainText('The estimate is missing.');
      await claim.finish('Deny claim', 'Not covered by this policy.');

      await expect(claim.dialog).toBeHidden();
      await expect(claim.facts).toContainText('Denied');
      await expect(claim.history).toContainText('Not covered by this policy.');
    },
  );

  test(
    'an admin adds a person, who can sign in until they are deactivated',
    { tag: '@FR12' },
    async ({ page, team, openAs }) => {
      const email = `${randomUUID()}@example.com`;
      // The list is sorted by name, 20 to a page. This name puts the newest person first.
      const name = `${9_999_999_999_999 - Date.now()} Sam Ortega`;
      const users = new UsersPage(await openAs(team.admin, '/users'));
      await users.add({ name, email, limit: '750', password: demoPassword() });
      await expect(users.dialog).toBeHidden();
      await expect(users.row(email)).toContainText('$750.00');

      await page.goto('/');
      await new SignInPage(page).signIn(email, demoPassword());
      await expect(page.getByRole('link', { name })).toBeVisible();

      await users.deactivate(email);
      await expect(users.row(email)).toContainText('Deactivated');

      await navigation(page).getByRole('link', { name: 'Claims', exact: true }).click();
      await expect(new SignInPage(page).button).toBeVisible();
    },
  );
});
