import { randomUUID } from 'node:crypto';
import type { Schemas } from '../../src/api/client.ts';
import { demoPassword } from '../../src/data/builders.ts';
import { expect, test } from '../../src/fixtures/test.ts';

test.describe('managing users', { tag: ['@api', '@FR12'] }, () => {
  test('a new user can sign in with their role and limit', async ({ build }) => {
    const user = await build.user('Adjuster', '750.00');

    expect(user.me).toMatchObject({ role: 'Adjuster', paymentLimit: '750.00' });
  });

  test('a deactivated user is signed out at once and cannot sign in again', async ({
    build,
    team,
  }) => {
    const user = await build.user('Adjuster');
    expect((await user.get('/claims')).status).toBe(200);

    expect((await build.update(user, { isActive: false })).status).toBe(200);

    expect((await user.get('/claims')).status, 'the open session should end').toBe(401);
    expect((await team.signedOut.login(user.me?.email ?? '', demoPassword())).code).toBe(
      'sign_in_failed',
    );
  });

  test('a new role works at once', async ({ build }) => {
    const user = await build.user('Adjuster');
    expect((await user.get('/overview')).status).toBe(403);

    await build.update(user, { role: 'Manager' });

    expect((await user.get('/overview')).status).toBe(200);
  });

  test('leaving out a field keeps its value', async ({ build }) => {
    const user = await build.user('Adjuster', '750.00');

    const { body } = await build.update(user, { displayName: 'New name' });

    expect(body).toMatchObject({
      displayName: 'New name',
      role: 'Adjuster',
      paymentLimit: '750.00',
      isActive: true,
    });
  });

  const invalid: [string, object, string][] = [
    ['an email without @', { email: 'nobody' }, 'email'],
    ['an unknown role', { role: 'Owner' }, 'role'],
    ['a role in lower case', { role: 'admin' }, 'role'],
    ['a negative limit', { paymentLimit: '-1.00' }, 'paymentLimit'],
    ['a limit for a manager', { role: 'Manager', paymentLimit: '10.00' }, 'paymentLimit'],
    ['a short password', { password: 'eleven char' }, 'password'],
    ['an empty name', { displayName: ' ' }, 'displayName'],
  ];
  for (const [name, change, field] of invalid) {
    test(`refuses ${name}`, async ({ team }) => {
      const reply = await team.admin.post('/users', {
        body: {
          email: `${randomUUID()}@example.com`,
          displayName: 'Someone',
          role: 'Adjuster',
          paymentLimit: '0.00',
          password: demoPassword(),
          ...change,
        },
      });

      expect(reply.status).toBe(422);
      expect(Object.keys(reply.fields)).toEqual([field]);
    });
  }

  test('an email address can be used once, whatever its case', async ({ build, team }) => {
    const user = await build.user('Adjuster');

    const reply = await team.admin.post('/users', {
      body: {
        email: user.me?.email.toUpperCase(),
        displayName: 'Copy',
        role: 'Adjuster',
        paymentLimit: '0.00',
        password: demoPassword(),
      },
    });

    expect(reply.status).toBe(422);
    expect(Object.keys(reply.fields)).toEqual(['email']);
  });

  test(
    'managers can choose from active adjusters only',
    { tag: '@FR3' },
    async ({ build, team }) => {
      const active = await build.user('Adjuster');
      const former = await build.user('Adjuster');
      await build.update(former, { isActive: false });

      const ids = (await team.manager.get<Schemas['Person'][]>('/adjusters')).body.map((p) => p.id);

      expect(ids).toContain(active.me?.id);
      expect(ids).not.toContain(former.me?.id);
      expect(ids).not.toContain(team.manager.me?.id);
    },
  );
});
