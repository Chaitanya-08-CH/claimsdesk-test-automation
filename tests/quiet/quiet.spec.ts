import { randomUUID } from 'node:crypto';
import type { Schemas } from '../../src/api/client.ts';
import { expect, test } from '../../src/fixtures/test.ts';

type Overview = Schemas['OverviewResponse'];
type Page = Schemas['PagedResponseOfClaimListItem'];

test.describe('overview', { tag: ['@api', '@FR11'] }, () => {
  test('each step changes the figures by exactly one claim or payment', async ({ build, team }) => {
    const read = async () => {
      const { body } = await team.manager.get<Overview>('/overview');
      const count = (status: string) =>
        body.openByStatus.find((s) => s.status === status)?.count ?? 0;
      return [body.openClaims, count('New'), count('InReview'), body.paymentsWaiting];
    };
    const [open = 0, isNew = 0, inReview = 0, waiting = 0] = await read();

    const claim = await build.assigned();
    expect(await read(), 'after registering').toEqual([open + 1, isNew + 1, inReview, waiting]);
    await build.try(claim, team.owner, 'start');
    expect(await read(), 'after starting').toEqual([open + 1, isNew, inReview + 1, waiting]);
    const { body: payment } = await build.pay(claim, '1000.01');
    expect(await read(), 'after requesting').toEqual([open + 1, isNew, inReview + 1, waiting + 1]);
    await team.manager.post(`/payments/${payment.id}/approve`);
    expect(await read(), 'after approving').toEqual([open + 1, isNew, inReview + 1, waiting]);
    await build.try(claim, team.owner, 'settle');
    expect(await read(), 'after settling').toEqual([open, isNew, inReview, waiting]);
  });

  test('the figures agree with the claims list', async ({ team }) => {
    const { body } = await team.manager.get<Overview>('/overview');
    const open: Page['items'] = [];
    for (const status of ['New', 'InReview']) {
      const list = (await team.manager.get<Page>(`/claims?status=${status}&pageSize=100`)).body;
      expect(list.total, 'the demo data should fit on one page').toBeLessThanOrEqual(100);
      expect(body.openByStatus).toContainEqual({ status, count: list.total });
      open.push(...list.items);
    }

    expect(body.openClaims).toBe(open.length);
    expect(body.openOver30Days).toBe(open.filter((c) => c.ageDays >= 30).length);
    const oldest = open
      .toSorted((a, b) => a.registeredAt.localeCompare(b.registeredAt))
      .slice(0, 10);
    expect(body.oldestOpen.map((c) => c.claimNumber)).toEqual(oldest.map((c) => c.claimNumber));
  });
});

test('the last page holds the rest of the claims', { tag: ['@api', '@FR1'] }, async ({ team }) => {
  const list = async (page: number) =>
    (await team.owner.get<Page>(`/claims?pageSize=30&page=${page}`)).body;
  const { total } = await list(1);
  const last = Math.ceil(total / 30);

  expect((await list(last)).items).toHaveLength(total - 30 * (last - 1));
  expect((await list(last + 1)).items).toEqual([]);
});

test(
  'the last active admin cannot be deactivated or change role',
  { tag: ['@api', '@FR13'] },
  async ({ team }) => {
    const users = (await team.admin.get<Schemas['PagedResponseOfUserView']>('/users?pageSize=100'))
      .body.items;
    expect(
      users.filter((u) => u.role === 'Admin' && u.isActive),
      'admins in the demo data',
    ).toHaveLength(1);
    const path = `/users/${team.admin.me?.id}`;

    const deactivate = await team.admin.send('PATCH', path, { body: { isActive: false } });
    const demote = await team.admin.send('PATCH', path, { body: { role: 'Manager' } });

    expect(deactivate).toMatchObject({ status: 409, code: 'last_admin' });
    expect(demote).toMatchObject({ status: 409, code: 'last_admin' });
    expect((await team.admin.get('/users')).status).toBe(200);
  },
);

test.describe('rate limits', { tag: ['@api', '@FR12'] }, () => {
  test('one person can send 300 requests a minute', async ({ team }) => {
    const replies = await Promise.all(
      Array.from({ length: 310 }, () => team.other.get('/auth/me')),
    );

    const refused = replies.filter((r) => r.status === 429);
    expect(refused.length).toBeGreaterThanOrEqual(1);
    expect(refused[0]?.code).toBe('too_many_requests');
    expect((await team.manager.get('/auth/me')).status, 'someone else should not notice').toBe(200);
  });

  // Last in this file, because nobody can sign in here for the next minute.
  test('an address can try to sign in 10 times a minute', async ({ team }) => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const reply = await team.signedOut.login(`${randomUUID()}@example.com`, 'not the password');
      statuses.push(reply.status);
      if (reply.status === 429) expect(reply.headers['retry-after']).toBe('60');
    }

    expect(statuses.at(-1), 'the 11th try').toBe(429);
  });
});
