import { randomUUID } from 'node:crypto';
import type { Schemas } from '../../src/api/client.ts';
import { cents, dollars, ownerLimit } from '../../src/data/builders.ts';
import { expect, test } from '../../src/fixtures/test.ts';

test.describe('requesting a payment', { tag: '@api' }, () => {
  for (const [name, amount, status] of [
    ['one cent under the limit', '999.99', 'Approved'],
    ['exactly at the limit', ownerLimit, 'Approved'],
    ['one cent over the limit', '1000.01', 'PendingApproval'],
  ] as const) {
    test(`${name} is ${status}`, { tag: ['@FR6', '@smoke'] }, async ({ build }) => {
      const claim = await build.inReview();

      const { status: code, body } = await build.pay(claim, amount);

      expect(code).toBe(201);
      expect(body).toMatchObject({ amount, status, decidedBy: null });
    });
  }

  test('a new limit counts from the next payment', { tag: '@FR6' }, async ({ build }) => {
    const adjuster = await build.user('Adjuster', '50.00');
    const claim = await build.inReview(adjuster);
    expect((await build.pay(claim, '50.01', { as: adjuster })).body.status).toBe('PendingApproval');

    await build.update(adjuster, { paymentLimit: '75.00' });

    expect((await build.pay(claim, '75.00', { as: adjuster })).body.status).toBe('Approved');
  });

  const invalid: [string, object, string][] = [
    ['zero', { amount: '0.00' }, 'amount'],
    ['a negative amount', { amount: '-5.00' }, 'amount'],
    ['three decimals', { amount: '1.001' }, 'amount'],
    ['a power of ten', { amount: '1e3' }, 'amount'],
    ['a thousands comma', { amount: '1,000.00' }, 'amount'],
    ['no amount', { amount: null }, 'amount'],
    ['no payee', { payee: ' ' }, 'payee'],
    ['a payee of 151 characters', { payee: 'x'.repeat(151) }, 'payee'],
    ['no reason', { reason: '' }, 'reason'],
  ];
  for (const [name, change, field] of invalid) {
    test(`refuses ${name}`, { tag: '@FR5' }, async ({ build, team }) => {
      const claim = await build.inReview();

      const reply = await team.owner.post(`/claims/${claim.id}/payments`, {
        body: { payee: 'Capitol Auto Body', amount: '10.00', reason: 'Repair', ...change },
        key: randomUUID(),
      });

      expect(reply.status).toBe(422);
      expect(Object.keys(reply.fields)).toEqual([field]);
      expect((await build.read(claim)).payments).toEqual([]);
    });
  }

  test(
    'an amount sent as a number is refused, because numbers lose cents',
    { tag: ['@FR5', '@NFR2'] },
    async ({ build, team }) => {
      const claim = await build.inReview();

      const reply = await team.owner.post(`/claims/${claim.id}/payments`, {
        body: { payee: 'Capitol Auto Body', amount: 10.5, reason: 'Repair' },
        key: randomUUID(),
      });

      expect(reply).toMatchObject({ status: 400, code: 'bad_request' });
    },
  );

  test(
    'ten payments of ten cents add up to exactly one dollar',
    { tag: '@NFR2' },
    async ({ build }) => {
      const claim = await build.inReview();
      for (let i = 0; i < 10; i++) await build.pay(claim, '0.10');

      const after = await build.read(claim);

      expect(after.approvedTotal).toBe('1.00');
      expect(cents(after.remainingCoverage)).toBe(cents(after.policy.coverageLimit) - 100n);
    },
  );
});

test.describe('coverage', { tag: ['@api', '@FR7'] }, () => {
  test('payments can reach the coverage limit but not pass it by a cent', async ({ build }) => {
    const adjuster = await build.user('Adjuster', '9999999999.99');
    const claim = await build.inReview(adjuster);
    const limit = cents(claim.detail.policy.coverageLimit);
    const pay = (amount: bigint) => build.pay(claim, dollars(amount), { as: adjuster });

    expect((await pay(limit + 1n)).code).toBe('coverage_exceeded');
    expect((await pay(limit - 1n)).status).toBe(201);
    expect((await pay(2n)).code).toBe('coverage_exceeded');
    expect((await pay(1n)).status).toBe(201);
    expect((await build.read(claim)).remainingCoverage).toBe('0.00');
  });

  test('a payment that waits for approval already uses coverage', async ({ build }) => {
    const claim = await build.inReview();
    const limit = cents(claim.detail.policy.coverageLimit);
    const { body } = await build.pay(claim, dollars(limit));
    expect(body.status).toBe('PendingApproval');

    const reply = await build.pay(claim, '0.01');

    expect(reply).toMatchObject({ status: 409, code: 'coverage_exceeded' });
  });

  test('a rejected payment gives its coverage back', async ({ build, team }) => {
    const claim = await build.inReview();
    const { coverageLimit } = claim.detail.policy;
    const { body: payment } = await build.pay(claim, coverageLimit);
    await team.manager.post(`/payments/${payment.id}/reject`, {
      body: { reason: 'Far too much for this.' },
    });

    expect((await build.read(claim)).remainingCoverage).toBe(coverageLimit);
    expect((await build.pay(claim, coverageLimit)).status).toBe(201);
  });

  test('simultaneous payments never pass the coverage limit', async ({ build }) => {
    const claim = await build.inReview();
    // Any two of these are too much together, so exactly one may be accepted.
    const amount = dollars((cents(claim.detail.policy.coverageLimit) * 6n) / 10n);

    const replies = await Promise.all(Array.from({ length: 12 }, () => build.pay(claim, amount)));

    expect(
      replies.filter((r) => r.status === 201),
      'payments accepted',
    ).toHaveLength(1);
    expect(new Set(replies.map((r) => r.code))).toEqual(new Set([undefined, 'coverage_exceeded']));
    expect((await build.read(claim)).pendingTotal).toBe(amount);
  });
});

test.describe('sending a payment twice', { tag: ['@api', '@FR9'] }, () => {
  test(
    'the same key and content returns the first payment',
    { tag: '@smoke' },
    async ({ build }) => {
      const claim = await build.inReview();
      const key = randomUUID();
      const first = await build.pay(claim, '100.00', { key });

      const second = await build.pay(claim, '100.00', { key });

      expect(second.status).toBe(200);
      expect(second.body.id).toBe(first.body.id);
      expect((await build.read(claim)).payments).toEqual([second.body]);
    },
  );

  test('ten copies at the same moment create one payment', async ({ build }) => {
    const claim = await build.inReview();
    const key = randomUUID();

    const replies = await Promise.all(
      Array.from({ length: 10 }, () => build.pay(claim, '100.00', { key })),
    );

    expect(replies.filter((r) => r.status === 201)).toHaveLength(1);
    expect(replies.filter((r) => r.status === 200)).toHaveLength(9);
    expect((await build.read(claim)).approvedTotal).toBe('100.00');
  });

  test('the same key with other content is refused', async ({ build }) => {
    const claim = await build.inReview();
    const key = randomUUID();
    await build.pay(claim, '100.00', { key });

    for (const change of [{ amount: '100.01' }, { payee: 'Someone else' }, { reason: 'Other' }]) {
      const { amount = '100.00', ...rest } = change as { amount?: string };
      expect((await build.pay(claim, amount, { key, ...rest })).code).toBe('idempotency_mismatch');
    }
    expect((await build.read(claim)).approvedTotal).toBe('100.00');
  });

  test('a payment without a key is refused', async ({ build, team }) => {
    const claim = await build.inReview();

    const reply = await team.owner.post(`/claims/${claim.id}/payments`, {
      body: { payee: 'Capitol Auto Body', amount: '10.00', reason: 'Repair' },
    });

    expect(reply).toMatchObject({ status: 400, code: 'idempotency_key_required' });
  });
});

test.describe('deciding on a payment', { tag: ['@api', '@FR8'] }, () => {
  test('a manager can approve a payment', { tag: '@smoke' }, async ({ build, team }) => {
    const { claim, payment } = await build.withPendingPayment();

    const { status, body } = await team.manager.post<Schemas['PaymentView']>(
      `/payments/${payment.id}/approve`,
    );

    expect(status).toBe(200);
    expect(body).toMatchObject({ status: 'Approved', decidedBy: { id: team.manager.me?.id } });
    expect(await build.read(claim)).toMatchObject({
      approvedTotal: payment.amount,
      pendingTotal: '0.00',
    });
  });

  test('a rejection keeps its reason', async ({ build, team }) => {
    const { payment } = await build.withPendingPayment();

    const { body } = await team.manager.post(`/payments/${payment.id}/reject`, {
      body: { reason: 'The estimate is missing.' },
    });

    expect(body).toMatchObject({ status: 'Rejected', rejectionReason: 'The estimate is missing.' });
  });

  test('rejecting needs a reason', async ({ build, team }) => {
    const { claim, payment } = await build.withPendingPayment();

    const reply = await team.manager.post(`/payments/${payment.id}/reject`, {
      body: { reason: null },
    });

    expect(reply.status).toBe(422);
    expect((await build.read(claim)).pendingTotal).toBe(payment.amount);
  });

  test('a decided payment cannot be decided again', async ({ build, team }) => {
    const { payment } = await build.withPendingPayment();
    await team.manager.post(`/payments/${payment.id}/approve`);

    const approve = await team.manager.post(`/payments/${payment.id}/approve`);
    const reject = await team.manager.post(`/payments/${payment.id}/reject`, {
      body: { reason: 'Changed my mind.' },
    });

    expect(approve).toMatchObject({ status: 409, code: 'already_decided' });
    expect(reject).toMatchObject({ status: 409, code: 'already_decided' });
  });

  test('a manager cannot approve or reject a payment they requested', async ({ build }) => {
    // Managers can't request payments, so this person requests one first and is promoted after.
    const person = await build.user('Adjuster');
    const { claim, payment } = await build.withPayment('500.00', person);
    expect((await build.update(person, { role: 'Manager' })).status).toBe(200);

    const approve = await person.post(`/payments/${payment.id}/approve`);
    const reject = await person.post(`/payments/${payment.id}/reject`, {
      body: { reason: 'Changed my mind.' },
    });

    expect(approve).toMatchObject({ status: 403, code: 'self_approval' });
    expect(reject).toMatchObject({ status: 403, code: 'self_approval' });
    expect((await build.read(claim)).pendingTotal).toBe('500.00');
  });

  test('the approval list shows the request and leaves it out once decided', async ({
    build,
    team,
  }) => {
    const { claim, payment } = await build.withPendingPayment();
    const find = async () => {
      // Newest last, so look at the final page.
      const list = (page: number) =>
        team.manager.get<Schemas['PagedResponseOfApprovalItem']>(
          `/payments?status=PendingApproval&pageSize=100&page=${page}`,
        );
      const { total } = (await list(1)).body;
      const pages = await Promise.all(
        Array.from({ length: Math.ceil(total / 100) }, (_, i) => list(i + 1)),
      );
      return pages.flatMap((p) => p.body.items).find((p) => p.id === payment.id);
    };
    expect(await find()).toMatchObject({
      claimNumber: claim.number,
      amount: '1000.01',
      requesterLimit: ownerLimit,
    });

    await team.manager.post(`/payments/${payment.id}/approve`);

    expect(await find()).toBeUndefined();
  });
});
