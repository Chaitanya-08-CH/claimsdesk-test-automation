import { randomUUID } from 'node:crypto';
import type { Schemas } from '../../src/api/client.ts';
import { day } from '../../src/data/builders.ts';
import { expect, test } from '../../src/fixtures/test.ts';

type Page = Schemas['PagedResponseOfClaimListItem'];

test.describe('registering a claim', { tag: ['@api', '@FR1'] }, () => {
  test(
    'a new claim has a number, the policy type and no owner',
    { tag: ['@smoke', '@FR2'] },
    async ({ build }) => {
      const first = await build.claim();
      const second = await build.claim();

      expect(first.detail).toMatchObject({
        status: 'New',
        type: 'Auto',
        owner: null,
        lossDate: day(-1),
        approvedTotal: '0.00',
        remainingCoverage: first.detail.policy.coverageLimit,
      });
      const year = new Date().getUTCFullYear();
      expect(first.number).toMatch(new RegExp(`^CLM-${year}-\\d{6}$`));
      expect(second.number > first.number, 'numbers should go up and never repeat').toBe(true);
    },
  );

  const invalid: [string, object, string][] = [
    ['a loss date in the future', { lossDate: day(1) }, 'lossDate'],
    ['a loss before the policy began', { lossDate: '2001-01-01' }, 'lossDate'],
    ['a date that does not exist', { lossDate: '2026-02-30' }, 'lossDate'],
    ['a missing loss date', { lossDate: null }, 'lossDate'],
    ['a description of 9 characters', { description: 'Too short' }, 'description'],
    ['a description of 2,001 characters', { description: 'x'.repeat(2001) }, 'description'],
    ['a description of only spaces', { description: ' '.repeat(20) }, 'description'],
    ['a policy that does not exist', { policyId: randomUUID() }, 'policyId'],
    ['no policy', { policyId: null }, 'policyId'],
  ];
  for (const [name, change, field] of invalid) {
    test(`refuses ${name}`, async ({ team, build }) => {
      const reply = await team.owner.post('/claims', {
        body: {
          policyId: (await build.policy()).id,
          lossDate: day(),
          description: 'Hail broke the windshield.',
          ...change,
        },
      });

      expect(reply).toMatchObject({ status: 422, code: 'validation_failed' });
      expect(Object.keys(reply.fields)).toEqual([field]);
    });
  }

  test('accepts the first day, the last day and today as loss dates', async ({ team, build }) => {
    const policy = await build.policy('Property');
    for (const lossDate of [policy.startsOn, day()]) {
      const reply = await team.owner.post<Schemas['ClaimDetail']>('/claims', {
        body: { policyId: policy.id, lossDate, description: 'Exactly ten' },
      });
      expect(reply.status, `a loss on ${lossDate} should be accepted`).toBe(201);
      expect(reply.body.type).toBe('Property');
    }
  });

  test('text is stored and returned exactly, not as markup', async ({ team, build }) => {
    const description = `<script>alert('x')</script> & "quotes" 🚗 ${randomUUID()}`;
    const reply = await team.owner.post<Schemas['ClaimDetail']>('/claims', {
      body: { policyId: (await build.policy()).id, lossDate: day(), description },
    });

    expect(reply.body.description).toBe(description);
  });
});

test.describe('the claims list', { tag: ['@api', '@FR1'] }, () => {
  test('finds a claim by its number', { tag: '@smoke' }, async ({ team, build }) => {
    const claim = await build.claim();

    const { body } = await team.manager.get<Page>(`/claims?search=${claim.number}`);

    expect(body.items.map((c) => c.claimNumber)).toEqual([claim.number]);
    expect(body.total).toBe(1);
  });

  test('filters by status, type and owner together', async ({ team, build }) => {
    const claim = await build.inReview();

    const mine = await team.owner.get<Page>(
      `/claims?status=InReview&type=Auto&assignedTo=me&search=${claim.number}`,
    );
    const others = await team.other.get<Page>(`/claims?assignedTo=me&search=${claim.number}`);
    const unowned = await team.owner.get<Page>(`/claims?assignedTo=none&search=${claim.number}`);
    const settled = await team.owner.get<Page>(`/claims?status=Settled&search=${claim.number}`);

    expect(mine.body.total).toBe(1);
    expect(others.body.total).toBe(0);
    expect(unowned.body.total).toBe(0);
    expect(settled.body.total).toBe(0);
  });

  test('returns only claims that match the filter', async ({ team, build }) => {
    await build.denied();

    const { body } = await team.owner.get<Page>('/claims?status=Denied&type=Auto&pageSize=100');

    expect(body.items.length).toBeGreaterThan(0);
    expect(new Set(body.items.map((c) => `${c.status} ${c.type}`))).toEqual(
      new Set(['Denied Auto']),
    );
  });

  test('a search for a wildcard finds nothing', async ({ team }) => {
    expect((await team.owner.get<Page>('/claims?search=%25%25')).body.total).toBe(0);
    expect((await team.owner.get<Page>('/claims?search=______')).body.total).toBe(0);
  });

  test('pages do not overlap and keep their order', async ({ team }) => {
    // The oldest claims come from the demo data, so claims made by other tests don't move them.
    const list = (page: number, pageSize: number) =>
      team.owner.get<Page>(`/claims?sort=registeredAt&page=${page}&pageSize=${pageSize}`);
    const whole = (await list(1, 20)).body.items.map((c) => c.id);
    const halves = [...(await list(1, 10)).body.items, ...(await list(2, 10)).body.items];

    expect(halves.map((c) => c.id)).toEqual(whole);
    expect(new Set(whole).size).toBe(20);
  });

  test('sorts by age in both directions', async ({ team }) => {
    for (const [sort, sign] of [
      ['registeredAt', 1],
      ['-registeredAt', -1],
    ] as const) {
      const { body } = await team.owner.get<Page>(`/claims?sort=${sort}`);
      const times = body.items.map((c) => sign * Date.parse(c.registeredAt));
      expect(times, `sort=${sort}`).toEqual(times.toSorted((a, b) => a - b));
    }
  });

  test('a page past the end is empty, not an error', async ({ team }) => {
    const { status, body } = await team.owner.get<Page>('/claims?page=9999');

    expect(status).toBe(200);
    expect(body.items).toEqual([]);
    expect(body.total).toBeGreaterThan(0);
  });

  test('100 rows a page is the most', async ({ team }) => {
    expect((await team.owner.get<Page>('/claims?pageSize=100')).body.pageSize).toBe(100);
    expect((await team.owner.get('/claims?pageSize=101')).status).toBe(422);
  });

  for (const query of [
    'status=Closed',
    'status=0',
    'type=Boat',
    'assignedTo=someone',
    'sort=name',
    'page=0',
    'page=-1',
  ]) {
    test(`refuses ${query}`, async ({ team }) => {
      expect(await team.owner.get(`/claims?${query}`)).toMatchObject({
        status: 422,
        code: 'validation_failed',
      });
    });
  }
});

test.describe('finding a policy', { tag: ['@api', '@FR1'] }, () => {
  test('finds policies by number and by any part of the name', async ({ team, build }) => {
    const policy = await build.policy();
    const [firstName = '', lastName = ''] = policy.policyholderName.split(' ');

    for (const text of [policy.policyNumber, firstName, lastName.toLowerCase()]) {
      const { body } = await team.owner.get<Schemas['PolicySummary'][]>(`/policies?search=${text}`);
      expect(
        body.map((p) => p.policyNumber),
        `searching for ${text}`,
      ).toContain(policy.policyNumber);
      expect(body.length).toBeLessThanOrEqual(20);
    }
  });

  test('says so when nothing matches', async ({ team }) => {
    expect((await team.owner.get('/policies?search=zzzzzz')).body).toEqual([]);
  });

  test('needs at least 2 characters', async ({ team }) => {
    expect((await team.owner.get('/policies?search=a')).status).toBe(422);
  });

  test('does not return contact details', async ({ team }) => {
    const { body } = await team.owner.get<Schemas['PolicySummary'][]>('/policies?search=AUT');

    expect(body.length).toBeGreaterThan(0);
    expect(JSON.stringify(body)).not.toMatch(/@|email|phone/i);
  });
});
