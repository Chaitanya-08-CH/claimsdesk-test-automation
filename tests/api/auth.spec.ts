import { randomUUID } from 'node:crypto';
import type { Schemas } from '../../src/api/client.ts';
import { demoPassword } from '../../src/data/builders.ts';
import { expect, test } from '../../src/fixtures/test.ts';

test.describe('signing in', { tag: '@api' }, () => {
  test(
    'the right password signs a person in and shows their role and limit',
    { tag: ['@smoke', '@FR12'] },
    async ({ team }) => {
      const { status, body } = await team.owner.get<Schemas['MeResponse']>('/auth/me');

      expect(status).toBe(200);
      expect(body).toMatchObject({ role: 'Adjuster', paymentLimit: '1000.00' });
    },
  );

  test(
    'a wrong password and an unknown email get the same answer',
    { tag: '@FR12' },
    async ({ build, team }) => {
      const user = await build.user('Adjuster');

      const wrong = await team.signedOut.login(user.me?.email ?? '', 'not the password');
      const unknown = await team.signedOut.login(`${randomUUID()}@example.com`, 'not the password');

      expect(wrong).toMatchObject({ status: 401, code: 'sign_in_failed' });
      expect(unknown).toMatchObject({ status: 401, code: 'sign_in_failed' });
      expect({ ...(wrong.body as object), traceId: '' }).toEqual({
        ...(unknown.body as object),
        traceId: '',
      });
    },
  );

  test(
    'five wrong passwords lock the account, even for the right one',
    { tag: '@FR12' },
    async ({ build, team }) => {
      const user = await build.user('Adjuster');
      const email = user.me?.email ?? '';
      for (let i = 0; i < 5; i++) {
        expect((await team.signedOut.login(email, 'not the password')).status).toBe(401);
      }

      expect(await team.signedOut.login(email, demoPassword())).toMatchObject({
        status: 401,
        code: 'sign_in_failed',
      });
    },
  );

  test(
    'an admin can unlock an account by setting a new password',
    { tag: '@FR15' },
    async ({ build, team }) => {
      const user = await build.user('Adjuster');
      const email = user.me?.email ?? '';
      for (let i = 0; i < 5; i++) await team.signedOut.login(email, 'not the password');

      expect((await build.update(user, { password: 'a brand new password' })).status).toBe(200);

      const again = await build.signIn(email, 'a brand new password');
      expect((await again.get('/auth/me')).status).toBe(200);
      expect((await user.get('/auth/me')).status, 'the old session should end').toBe(401);
      expect((await team.signedOut.login(email, demoPassword())).status).toBe(401);
    },
  );

  test('signing out ends that session and no other', { tag: '@FR12' }, async ({ build }) => {
    const here = await build.user('Adjuster');
    const elsewhere = await build.signIn(here.me?.email ?? '');

    expect((await here.post('/auth/logout')).status).toBe(204);

    expect(await here.get('/auth/me')).toMatchObject({ status: 401, code: 'not_signed_in' });
    expect((await elsewhere.get('/auth/me')).status).toBe(200);
  });

  test(
    'a change without the antiforgery token is refused',
    { tag: '@FR1' },
    async ({ team, build }) => {
      const claim = await build.claim();

      const reply = await team.owner.post(`/claims/${claim.id}/notes`, {
        body: { body: 'Hello' },
        csrf: false,
      });

      expect(reply).toMatchObject({ status: 400, code: 'invalid_csrf' });
      expect((await team.owner.get(`/claims/${claim.id}/notes`)).body).toEqual([]);
    },
  );
});

test.describe('changing a password', { tag: ['@api', '@FR14'] }, () => {
  test('signs out other devices and keeps this one', async ({ build, team }) => {
    const here = await build.user('Adjuster');
    const email = here.me?.email ?? '';
    const elsewhere = await build.signIn(email);

    const reply = await here.post('/auth/password', {
      body: { currentPassword: demoPassword(), newPassword: 'a brand new password' },
    });

    expect(reply.status).toBe(204);
    expect((await elsewhere.get('/auth/me')).status, 'the other device should be signed out').toBe(
      401,
    );
    expect((await here.get('/auth/me')).status).toBe(200);
    expect((await team.signedOut.login(email, demoPassword())).status).toBe(401);
    await build.signIn(email, 'a brand new password');
  });

  const invalid: [string, { currentPassword?: string; newPassword: string | null }, string][] = [
    [
      'a wrong current password',
      { currentPassword: 'wrong', newPassword: 'a brand new password' },
      'currentPassword',
    ],
    ['11 characters', { newPassword: 'eleven char' }, 'newPassword'],
    ['129 characters', { newPassword: 'x'.repeat(129) }, 'newPassword'],
    ['the same password again', { newPassword: null }, 'newPassword'],
  ];
  for (const [name, change, field] of invalid) {
    test(`refuses ${name}`, async ({ build }) => {
      const user = await build.user('Adjuster');

      const reply = await user.post('/auth/password', {
        body: {
          currentPassword: demoPassword(),
          ...change,
          newPassword: change.newPassword ?? demoPassword(),
        },
      });

      expect(reply.status).toBe(422);
      expect(Object.keys(reply.fields)).toEqual([field]);
    });
  }
});
