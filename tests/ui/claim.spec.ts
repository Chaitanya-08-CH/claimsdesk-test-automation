import { cents, demoPassword, dollars } from '../../src/data/builders.ts';
import { expect, test } from '../../src/fixtures/test.ts';
import { ClaimPage, ClaimsPage, navigation, SignInPage } from '../../src/pages/pages.ts';

test.describe('the payment form', { tag: '@ui' }, () => {
  test(
    'says before sending whether a manager must approve',
    { tag: '@FR6' },
    async ({ build, team, openAs }) => {
      const { id } = await build.inReview();
      const claim = new ClaimPage(await openAs(team.owner, `/claims/${id}`));
      const hint = claim.paymentForm.getByText('This needs manager approval');

      await claim.fillPayment('1000.00');
      await expect(claim.button('Approve payment')).toBeVisible();
      await expect(hint).toBeHidden();

      await claim.paymentForm.getByLabel('Amount in US dollars').fill('1000.01');
      await expect(claim.button('Send for approval')).toBeVisible();
      await expect(hint).toBeVisible();
    },
  );

  test(
    'refuses an amount above what is left, without sending it',
    { tag: '@FR7' },
    async ({ build, team, openAs }) => {
      const { id, detail } = await build.inReview();
      const claim = new ClaimPage(await openAs(team.owner, `/claims/${id}`));
      await claim.fillPayment(dollars(cents(detail.remainingCoverage) + 1n));

      await claim.button('Send for approval').click();

      await expect(
        claim.paymentForm.getByText(/^Only \$[\d,.]+ is left on this claim\.$/),
      ).toBeVisible();
      expect((await team.owner.get<typeof detail>(`/claims/${id}`)).body.payments).toEqual([]);
    },
  );

  test(
    'one payment is made when the answer is lost and the person tries again',
    { tag: '@FR9' },
    async ({ build, team, openAs }) => {
      const made = await build.inReview();
      const claim = new ClaimPage(await openAs(team.owner, `/claims/${made.id}`));
      await claim.fillPayment('250.00');
      await claim.page.route(
        '**/payments',
        async (route) => {
          await route.fetch();
          await route.abort('connectionreset');
        },
        { times: 1 },
      );

      await claim.button('Approve payment').click();
      await expect(claim.paymentForm.getByRole('alert')).toBeVisible();
      await claim.button('Approve payment').click();

      await expect(claim.paymentForm).toBeHidden();
      expect((await build.read(made)).payments).toHaveLength(1);
    },
  );
});

test.describe('a claim page', { tag: '@ui' }, () => {
  test(
    'an old page cannot overwrite a newer change and offers to reload',
    { tag: '@FR4' },
    async ({ build, team, openAs }) => {
      const made = await build.claim();
      const claim = new ClaimPage(await openAs(team.manager, `/claims/${made.id}`));
      await expect(claim.button('Assign')).toBeVisible();
      await build.tryAssign(made, team.owner);

      await claim.assign(team.other.me?.displayName ?? '');
      const reload = claim.dialog.getByRole('button', { name: 'Reload claim' });
      await expect(reload, 'the way out of an edit conflict').toBeVisible();
      await reload.click();

      await expect(claim.dialog).toBeHidden();
      await expect(claim.facts).toContainText(team.owner.me?.displayName ?? '');
    },
  );

  test(
    'shows only the actions this person can take',
    { tag: '@FR3' },
    async ({ build, team, openAs }) => {
      const { id } = await build.inReview();
      const seenBy = async (person: 'owner' | 'other' | 'manager') => {
        const claim = new ClaimPage(await openAs(team[person], `/claims/${id}`));
        await expect(claim.heading).toBeVisible();
        return claim;
      };

      await expect((await seenBy('owner')).button('Deny claim')).toBeVisible();
      await expect((await seenBy('other')).button('Deny claim')).toHaveCount(0);
      const manager = await seenBy('manager');
      await expect(manager.button('Change owner')).toBeVisible();
      await expect(manager.button('Request payment')).toHaveCount(0);
    },
  );

  test(
    'explains why a claim cannot be settled yet',
    { tag: '@FR3' },
    async ({ build, team, openAs }) => {
      const { id } = await build.inReview();
      const claim = new ClaimPage(await openAs(team.owner, `/claims/${id}`));

      await expect(claim.nextStep).toContainText('A claim needs at least one approved payment');
      await expect(claim.button('Settle claim')).toBeHidden();
    },
  );
});

test.describe('lists and states', { tag: ['@ui', '@FR1'] }, () => {
  test('filters stay in the address, so Back keeps them', async ({ team, openAs }) => {
    const claims = new ClaimsPage(await openAs(team.owner, '/claims'));
    await claims.status.selectOption({ label: 'Settled' });
    await expect(claims.page).toHaveURL(/status=Settled/);
    await claims.rows.first().getByRole('link').click();
    await expect(new ClaimPage(claims.page).heading).toBeVisible();

    await claims.page.goBack();

    await expect(claims.status).toHaveValue('Settled');
    await expect(claims.rows.first()).toContainText('Settled');
  });

  test('a search without matches says so and can be cleared', async ({ team, openAs }) => {
    const claims = new ClaimsPage(await openAs(team.owner, '/claims?search=zzzzzz'));
    await expect(claims.page.getByText('No claims match these filters.')).toBeVisible();

    await claims.page.getByRole('button', { name: 'Clear filters' }).first().click();

    await expect(claims.rows.first()).toBeVisible();
    await expect(claims.search).toHaveValue('');
  });

  test('a failed list explains the problem and works after trying again', async ({
    team,
    openAs,
  }) => {
    const page = await openAs(team.owner, '/account');
    let isDown = true;
    await page.route('**/api/v1/claims?*', (route) => (isDown ? route.abort() : route.continue()));
    await navigation(page).getByRole('link', { name: 'Claims', exact: true }).click();
    const tryAgain = page.getByRole('button', { name: 'Try again' });
    await expect(tryAgain).toBeVisible();

    isDown = false;
    await tryAgain.click();

    await expect(new ClaimsPage(page).rows.first()).toBeVisible();
  });

  test('a slow list shows that it is loading', async ({ team, openAs }) => {
    const page = await openAs(team.owner, '/account');
    const { promise, resolve } = Promise.withResolvers<void>();
    await page.route('**/api/v1/claims?*', async (route) => {
      await promise;
      await route.continue();
    });
    await navigation(page).getByRole('link', { name: 'Claims', exact: true }).click();
    await expect(page.getByText('Loading')).toBeAttached();

    resolve();

    await expect(new ClaimsPage(page).rows.first()).toBeVisible();
    await expect(page.getByText('Loading')).toHaveCount(0);
  });
});

test.describe('signing in', { tag: ['@ui', '@FR12'] }, () => {
  test('a person whose session ended returns to the same page after signing in', async ({
    build,
    openAs,
  }) => {
    const person = await build.user('Adjuster');
    const page = await openAs(person, '/account');
    await person.post('/auth/logout');

    await page.goto('/claims?status=Settled');
    const signIn = new SignInPage(page);
    await signIn.signIn(person.me?.email ?? '', demoPassword());

    await expect(new ClaimsPage(page).status).toHaveValue('Settled');
  });

  test('a wrong password keeps the email and explains the problem', async ({ page }) => {
    await page.goto('/sign-in');
    await new SignInPage(page).signIn('nobody@example.com', 'not the password');

    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveValue('nobody@example.com');
  });

  const menus = {
    owner: ['Claims', 'New claim'],
    manager: ['Overview', 'Claims', 'New claim', 'Approvals'],
    admin: ['Users'],
  };
  for (const [person, links] of Object.entries(menus) as [keyof typeof menus, string[]][]) {
    test(`the menu for the ${person} has only their pages`, async ({ team, openAs }) => {
      const page = await openAs(team[person]);
      const items = navigation(page).getByRole('listitem');

      await expect(items).toHaveCount(links.length);
      // The number of waiting payments may follow the name.
      await expect(items).toContainText(links);
    });
  }

  test(
    'an idle person is warned 5 minutes before the session ends',
    { tag: '@FR16' },
    async ({ team, openAs }) => {
      const page = await openAs(team.owner, '/account');
      await page.clock.install();
      await page.reload();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const warning = page.getByText("You'll be signed out soon");

      await page.clock.runFor('24:30');
      await expect(warning).toBeHidden();
      await page.clock.runFor('01:00');
      await expect(warning).toBeVisible();

      await page.getByRole('button', { name: 'Stay signed in' }).click();
      await expect(warning).toBeHidden();
    },
  );
});
