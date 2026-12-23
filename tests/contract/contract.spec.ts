import { randomUUID } from 'node:crypto';
import { expect, test } from '../../src/fixtures/test.ts';

// The client checks every answer in every test against the OpenAPI file, including unknown
// fields and error codes. These tests add the answers that no other test asks for.
test.describe('contract', { tag: '@contract' }, () => {
  test(
    'an unknown claim, payment or user is "not found", also for a broken ID',
    { tag: '@FR1' },
    async ({ team }) => {
      for (const id of [randomUUID(), 'not-an-id']) {
        expect((await team.owner.get(`/claims/${id}`)).status).toBe(404);
        expect((await team.owner.get(`/claims/${id}/events`)).status).toBe(404);
        expect((await team.owner.get(`/claims/${id}/notes`)).status).toBe(404);
        expect((await team.manager.post(`/payments/${id}/approve`)).status).toBe(404);
        expect((await team.admin.send('PATCH', `/users/${id}`, { body: {} })).status).toBe(404);
      }
    },
  );

  for (const [name, raw] of [
    ['broken JSON', '{'],
    ['a list instead of an object', '[]'],
    ['very deep nesting', '{"description":'.repeat(500)],
  ] as const) {
    test(`${name} is refused as a bad request`, { tag: '@FR1' }, async ({ team }) => {
      expect(await team.owner.post('/claims', { raw })).toMatchObject({
        status: 400,
        code: 'bad_request',
      });
    });
  }

  test('a body that is not JSON is refused', { tag: '@FR1' }, async ({ team }) => {
    const reply = await team.owner.post('/claims', {
      raw: 'a=b',
      headers: { 'Content-Type': 'text/plain' },
    });

    expect(reply).toMatchObject({ status: 415, code: 'unsupported_media_type' });
  });

  test('a body over 64 KB is refused', { tag: '@FR1' }, async ({ team }) => {
    const reply = await team.owner.post('/claims', { body: { description: 'x'.repeat(70_000) } });

    expect(reply).toMatchObject({ status: 413, code: 'too_large' });
  });

  test('answers are never stored by the browser', { tag: '@FR12' }, async ({ team }) => {
    const { headers } = await team.owner.get('/claims');

    expect(headers['cache-control']).toContain('no-store');
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers).not.toHaveProperty('server');
  });
});
