import { randomUUID } from 'node:crypto';
import type { ApiClient, Reply, Schemas } from '../../src/api/client.ts';
import type { Builders, Team, TestClaim } from '../../src/data/builders.ts';
import { expect, test } from '../../src/fixtures/test.ts';

type Status = Schemas['ClaimStatus'];
type Try = (build: Builders, team: Team, claim: TestClaim) => Promise<Reply<unknown>>;

const inStatus: Record<Status, (build: Builders) => Promise<TestClaim>> = {
  New: (build) => build.assigned(),
  InReview: (build) => build.inReview(),
  Settled: (build) => build.settled(),
  Denied: (build) => build.denied(),
};

const actions: Record<string, Try> = {
  start: (build, team, claim) => build.try(claim, team.owner, 'start'),
  settle: (build, team, claim) => build.try(claim, team.owner, 'settle'),
  deny: (build, team, claim) => build.try(claim, team.owner, 'deny'),
  reopen: (build, team, claim) => build.try(claim, team.manager, 'reopen'),
  assign: (build, team, claim) => build.tryAssign(claim, team.other),
  'request a payment on': (build, _team, claim) => build.pay(claim, '10.00'),
};

/** What each action gives in each status: the new status, or the code of the refusal. */
const rules: Record<string, Record<Status, string>> = {
  start: {
    New: 'InReview',
    InReview: 'invalid_transition',
    Settled: 'invalid_transition',
    Denied: 'invalid_transition',
  },
  settle: {
    New: 'invalid_transition',
    InReview: 'payment_required',
    Settled: 'invalid_transition',
    Denied: 'invalid_transition',
  },
  deny: {
    New: 'invalid_transition',
    InReview: 'Denied',
    Settled: 'invalid_transition',
    Denied: 'invalid_transition',
  },
  reopen: {
    New: 'invalid_transition',
    InReview: 'invalid_transition',
    Settled: 'InReview',
    Denied: 'InReview',
  },
  assign: {
    New: 'New',
    InReview: 'InReview',
    Settled: 'invalid_transition',
    Denied: 'invalid_transition',
  },
  'request a payment on': {
    New: 'invalid_transition',
    InReview: 'InReview',
    Settled: 'invalid_transition',
    Denied: 'invalid_transition',
  },
};

test.describe('claim status', { tag: ['@api', '@FR3'] }, () => {
  for (const [action, outcomes] of Object.entries(rules)) {
    for (const [status, outcome] of Object.entries(outcomes) as [Status, string][]) {
      const isRefused = /^[a-z]/.test(outcome);

      test(`${action} a claim that is ${status}: ${outcome}`, async ({ build, team }) => {
        const claim = await inStatus[status](build);
        const before = await build.read(claim);

        const reply = await actions[action]?.(build, team, claim);

        const after = await build.read(claim);
        if (isRefused) {
          expect(reply).toMatchObject({ status: 409, code: outcome });
          expect(after, 'a refused action should change nothing').toEqual(before);
        } else {
          expect([200, 201]).toContain(reply?.status);
          expect(after.status).toBe(outcome);
        }
      });
    }
  }

  test('a claim without an owner cannot be started', async ({ build, team }) => {
    const claim = await build.claim();

    expect((await build.try(claim, team.owner, 'start')).status).toBe(403);
  });

  test(
    'a claim with an approved payment can be settled',
    { tag: '@smoke' },
    async ({ build, team }) => {
      const { claim } = await build.withPayment('250.00');

      const { status, body } = await build.try(claim, team.owner, 'settle');

      expect(status).toBe(200);
      expect(body.status).toBe('Settled');
      expect(body.finishedAt).not.toBeNull();
    },
  );

  test('a claim cannot be settled while a payment waits, even with another approved', async ({
    build,
    team,
  }) => {
    const { claim } = await build.withPayment('100.00');
    await build.pay(claim, '1000.01');

    const reply = await build.try(claim, team.owner, 'settle');

    expect(reply).toMatchObject({ status: 409, code: 'payment_pending' });
    expect((await build.read(claim)).status).toBe('InReview');
  });

  test('a claim cannot be denied while a payment waits or is approved', async ({ build, team }) => {
    const waiting = await build.withPendingPayment();
    const approved = await build.withPayment('100.00');

    expect((await build.try(waiting.claim, team.owner, 'deny')).code).toBe('payment_pending');
    expect((await build.try(approved.claim, team.owner, 'deny')).code).toBe('payments_exist');
  });

  test('a claim can be denied after its only payment was rejected', async ({ build, team }) => {
    const { claim, payment } = await build.withPendingPayment();
    await team.manager.post(`/payments/${payment.id}/reject`, {
      body: { reason: 'No estimate was sent.' },
    });

    expect((await build.try(claim, team.owner, 'deny')).body.status).toBe('Denied');
  });

  test('denying keeps the reason and reopening clears it', async ({ build, team }) => {
    const claim = await build.inReview();
    const denied = await build.try(claim, team.owner, 'deny', {
      reason: 'Not covered by this policy.',
    });
    expect(denied.body.denialReason).toBe('Not covered by this policy.');

    const { body } = await build.try(claim, team.manager, 'reopen');

    expect(body).toMatchObject({ status: 'InReview', denialReason: null, finishedAt: null });
  });

  for (const [action, who] of [
    ['deny', 'owner'],
    ['reopen', 'manager'],
  ] as const) {
    for (const [name, reason] of [
      ['no reason', null],
      ['9 characters', 'Too short'],
      ['501 characters', 'x'.repeat(501)],
    ] as const) {
      test(`${action} is refused with ${name}`, async ({ build, team }) => {
        const claim = action === 'deny' ? await build.inReview() : await build.denied();

        const reply = await build.try(claim, team[who], action, { reason });

        expect(reply.status).toBe(422);
        expect(Object.keys(reply.fields)).toEqual(['reason']);
      });
    }
  }
});

test.describe('assigning', { tag: ['@api', '@FR3'] }, () => {
  test('only active adjusters can own a claim', async ({ build, team }) => {
    const claim = await build.claim();
    const former = await build.user('Adjuster');
    await build.update(former, { isActive: false });

    for (const person of [team.manager, team.admin, former]) {
      expect(await build.tryAssign(claim, person)).toMatchObject({
        status: 409,
        code: 'assignee_not_adjuster',
      });
    }
    expect((await build.tryAssign(claim, randomUUID())).code).toBe('assignee_not_adjuster');
    expect((await build.read(claim)).owner).toBeNull();
  });

  test('the new owner can work on the claim and the old one cannot', async ({ build, team }) => {
    const claim = await build.inReview();

    expect((await build.tryAssign(claim, team.other)).status).toBe(200);

    expect((await build.pay(claim, '10.00', { as: team.owner })).status).toBe(403);
    expect((await build.pay(claim, '10.00', { as: team.other })).status).toBe(201);
  });
});

test.describe('edit conflicts', { tag: ['@api', '@FR4'] }, () => {
  test(
    'a change based on an old version is refused and changes nothing',
    { tag: '@smoke' },
    async ({ build, team }) => {
      const claim = await build.claim();
      const oldVersion = claim.etag;
      await build.tryAssign(claim, team.owner);
      claim.etag = oldVersion;

      const reply = await build.tryAssign(claim, team.other);

      expect(reply).toMatchObject({ status: 412, code: 'edit_conflict' });
      expect((await build.read(claim)).owner?.id).toBe(team.owner.me?.id);
    },
  );

  test('two changes at the same moment: exactly one wins', async ({ build, team }) => {
    const claim = await build.claim();
    const send = (to: ApiClient) =>
      team.manager.send('PUT', `/claims/${claim.id}/assignee`, {
        body: { userId: to.me?.id },
        ifMatch: claim.etag,
      });

    const replies = await Promise.all([send(team.owner), send(team.other)]);

    expect(replies.map((r) => r.status).toSorted()).toEqual([200, 412]);
  });

  const guarded = { start: 'owner', settle: 'owner', deny: 'owner', reopen: 'manager' } as const;
  for (const [action, who] of Object.entries(guarded)) {
    test(`${action} needs the version it is based on`, async ({ build, team }) => {
      const claim =
        action === 'start'
          ? await build.assigned()
          : action === 'reopen'
            ? await build.denied()
            : await build.inReview();
      const body =
        action === 'deny' || action === 'reopen' ? { reason: 'A reason for the test.' } : undefined;

      const missing = await team[who].post(`/claims/${claim.id}/${action}`, { body });
      const old = await team[who].post(`/claims/${claim.id}/${action}`, { body, ifMatch: '"1"' });

      expect(missing).toMatchObject({ status: 428, code: 'if_match_required' });
      expect(old).toMatchObject({ status: 412, code: 'edit_conflict' });
    });
  }
});

test.describe('history', { tag: ['@api', '@FR10'] }, () => {
  test('every step is recorded with who did it, newest first', async ({ build, team }) => {
    const { claim, payment } = await build.withPendingPayment();
    await team.owner.post(`/claims/${claim.id}/notes`, { body: { body: 'Called the shop.' } });
    await team.manager.post(`/payments/${payment.id}/approve`);
    await build.try(claim, team.owner, 'settle');
    await build.try(claim, team.manager, 'reopen', { reason: 'A new invoice arrived.' });

    const { body } = await team.other.get<Schemas['TimelineEntry'][]>(`/claims/${claim.id}/events`);

    expect(
      body.map((e) => [e.type, e.actor.id === team.manager.me?.id ? 'manager' : 'owner']),
    ).toEqual([
      ['StatusChanged', 'manager'],
      ['StatusChanged', 'owner'],
      ['PaymentApproved', 'manager'],
      ['NoteAdded', 'owner'],
      ['PaymentRequested', 'owner'],
      ['StatusChanged', 'owner'],
      ['Assigned', 'manager'],
      ['ClaimRegistered', 'owner'],
    ]);
    expect(body[0]).toMatchObject({
      fromStatus: 'Settled',
      toStatus: 'InReview',
      reason: 'A new invoice arrived.',
    });
    expect(body[2]).toMatchObject({
      payee: 'Capitol Auto Body',
      amount: '1000.01',
      automatic: null,
    });
  });

  test('a payment within the limit is recorded as approved automatically', async ({
    build,
    team,
  }) => {
    const { claim } = await build.withPayment('10.00');

    const { body } = await team.owner.get<Schemas['TimelineEntry'][]>(`/claims/${claim.id}/events`);

    expect(body[0]).toMatchObject({ type: 'PaymentApproved', automatic: true });
  });

  test('notes and history cannot be changed or deleted', async ({ build, team }) => {
    const claim = await build.claim();
    await team.owner.post(`/claims/${claim.id}/notes`, { body: { body: 'First version.' } });
    const read = async () => {
      const notes = (await team.owner.get<Schemas['NoteView'][]>(`/claims/${claim.id}/notes`)).body;
      return { notes, events: (await team.owner.get(`/claims/${claim.id}/events`)).body };
    };
    const before = await read();

    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      for (const path of [`/notes`, `/notes/${before.notes[0]?.id}`, `/events`]) {
        const { status } = await team.manager.send(method, `/claims/${claim.id}${path}`, {
          body: { body: 'x' },
        });
        expect([404, 405], `${method} ${path}`).toContain(status);
      }
    }
    expect(await read()).toEqual(before);
  });

  for (const [name, body] of [
    ['empty', '  '],
    ['4,001 characters', 'x'.repeat(4001)],
  ] as const) {
    test(`a note that is ${name} is refused`, async ({ build, team }) => {
      const claim = await build.claim();

      expect((await team.owner.post(`/claims/${claim.id}/notes`, { body: { body } })).status).toBe(
        422,
      );
    });
  }
});
