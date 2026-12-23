import { randomUUID } from 'node:crypto';
import { people, permissions, prepare } from '../../src/data/permissions.ts';
import { expect, test } from '../../src/fixtures/test.ts';

const names = {
  signedOut: 'someone signed out',
  owner: 'the owning adjuster',
  other: 'another adjuster',
  manager: 'a manager',
  admin: 'an admin',
};

test.describe('permissions', { tag: '@permissions' }, () => {
  for (const row of permissions) {
    const [method = '', path = ''] = row.endpoint.split(' ');
    for (const [index, person] of people.entries()) {
      const expected = row.expected[index] ?? 0;
      const isRefused = expected === 401 || expected === 403;

      test(
        `${row.endpoint} as ${names[person]}: ${expected}`,
        { tag: `@${row.requirement}` },
        async ({ team, build }) => {
          const target = row.target ? await prepare(row.target, build) : null;
          const claim = target?.claim;
          const before = claim && (await build.read(claim));
          const client =
            row.ownSession && person !== 'signedOut'
              ? await build.signIn(team[person].me?.email ?? '')
              : team[person];

          const { status } = await client.send(
            method,
            path.replace('{id}', target?.id ?? '') + (row.query ?? ''),
            { body: await row.body?.(build, team), ifMatch: claim?.etag, key: randomUUID() },
          );

          expect(status).toBe(expected);
          if (claim && isRefused) {
            expect(await build.read(claim), 'a refused call should change nothing').toEqual(before);
          }
        },
      );
    }
  }
});
