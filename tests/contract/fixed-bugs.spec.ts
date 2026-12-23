import { randomUUID } from 'node:crypto';
import type { Schemas } from '../../src/api/client.ts';
import { expect, test } from '../../src/fixtures/test.ts';

// Bugs this suite found in ClaimsDesk 1.0.0, kept so they can't come back unnoticed.
// docs/known-bugs.md describes each one.
test.describe('fixed bugs', { tag: '@contract' }, () => {
  test(
    '1: an error for a missing version names its type',
    { tag: '@FR4' },
    async ({ build, team }) => {
      const claim = await build.assigned();

      const reply = await team.owner.post(`/claims/${claim.id}/start`);

      expect(reply.status).toBe(428);
      expect(reply.body).toHaveProperty('type', expect.stringMatching(/^https:/));
    },
  );

  test('2: the history may leave an amount empty', { tag: '@FR10' }, async ({ build, team }) => {
    const claim = await build.claim();

    // The client compares every answer with the description, so a wrong description fails here.
    const reply = await team.owner.get<Schemas['TimelineEntry'][]>(`/claims/${claim.id}/events`);

    expect(reply.body.map((entry) => entry.amount)).toEqual([null]);
  });

  test('3: a repeated payment has exactly the same times', { tag: '@FR9' }, async ({ build }) => {
    const claim = await build.inReview();
    const pairs: string[][] = [[], []];
    // The bug showed about 9 times in 10, so eight payments make a miss very unlikely.
    for (let i = 0; i < 8; i++) {
      const key = randomUUID();
      for (const times of pairs)
        times.push((await build.pay(claim, '1.00', { key })).body.requestedAt);
    }

    expect(pairs[1]).toEqual(pairs[0]);
  });
});
