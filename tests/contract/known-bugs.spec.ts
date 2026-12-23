import { randomUUID } from 'node:crypto';
import { expect, test } from '../../src/fixtures/test.ts';

// docs/known-bugs.md describes each one. These tests state the right behaviour, so they fail
// until ClaimsDesk is fixed.
test.describe('known bugs', { tag: '@contract' }, () => {
  test.fail(
    '1: an error for a missing version has every described field',
    { tag: '@FR4' },
    async ({ build, team }) => {
      const claim = await build.assigned();

      const reply = await team.owner.post(`/claims/${claim.id}/start`);

      expect(reply.knownProblems).toEqual([]);
    },
  );

  test.fail('2: the history matches its description', { tag: '@FR10' }, async ({ build, team }) => {
    const claim = await build.claim();

    const reply = await team.owner.get(`/claims/${claim.id}/events`);

    expect(reply.knownProblems).toEqual([]);
  });

  test.fail(
    '3: a repeated payment has exactly the same times',
    { tag: '@FR9' },
    async ({ build }) => {
      const claim = await build.inReview();
      const pairs: string[][] = [[], []];
      // The difference shows about 9 times in 10, so eight payments make a miss very unlikely.
      for (let i = 0; i < 8; i++) {
        const key = randomUUID();
        for (const times of pairs)
          times.push((await build.pay(claim, '1.00', { key })).body.requestedAt);
      }

      expect(pairs[1]).toEqual(pairs[0]);
    },
  );
});
