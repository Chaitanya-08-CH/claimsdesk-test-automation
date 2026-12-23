import type { Builders, Team, TestClaim } from './builders.ts';

/** What a row needs to exist before the call. */
export type Target =
  'claim' | 'assigned' | 'inReview' | 'withPayment' | 'denied' | 'pending' | 'user';

export interface Permission {
  /** As written in the OpenAPI file, without the base path. */
  endpoint: string;
  requirement: string;
  target?: Target;
  query?: string;
  body?: (build: Builders, team: Team) => Promise<unknown>;
  /** Signing out and changing a password would disturb other tests. */
  ownSession?: true;
  /** Status for: signed out, owner, other adjuster, manager, admin. */
  expected: readonly [number, number, number, number, number];
}

export const people = [
  'signedOut',
  'owner',
  'other',
  'manager',
  'admin',
] as const satisfies (keyof Team)[];

const reason = () => Promise.resolve({ reason: 'A reason for the test.' });
const staff = (ok: number) => [401, ok, ok, ok, 403] as const;
const ownerOnly = (ok: number) => [401, ok, 403, 403, 403] as const;
const managerOnly = (ok: number) => [401, 403, 403, ok, 403] as const;
const adminOnly = (ok: number) => [401, 403, 403, 403, ok] as const;
const anyone = (ok: number) => [401, ok, ok, ok, ok] as const;

/** Section 9 of the ClaimsDesk PRD, for every endpoint. A unit test fails when one is missing. */
export const permissions: Permission[] = [
  // A wrong password, so the answer comes from the sign-in itself and not from a permission.
  {
    endpoint: 'POST /auth/login',
    requirement: 'FR12',
    body: () => Promise.resolve({ email: 'nobody@example.com', password: 'x' }),
    expected: [401, 401, 401, 401, 401],
  },
  { endpoint: 'POST /auth/logout', requirement: 'FR12', ownSession: true, expected: anyone(204) },
  { endpoint: 'GET /auth/me', requirement: 'FR12', expected: anyone(200) },
  { endpoint: 'GET /auth/csrf', requirement: 'FR12', expected: anyone(200) },
  // An empty form: everyone may try, and nothing changes.
  {
    endpoint: 'POST /auth/password',
    requirement: 'FR14',
    ownSession: true,
    body: () => Promise.resolve({ currentPassword: '', newPassword: '' }),
    expected: anyone(422),
  },
  { endpoint: 'GET /policies', requirement: 'FR1', query: '?search=AUT', expected: staff(200) },
  { endpoint: 'GET /claims', requirement: 'FR1', expected: staff(200) },
  {
    endpoint: 'POST /claims',
    requirement: 'FR1',
    body: async (build) => ({
      policyId: (await build.policy()).id,
      lossDate: new Date().toISOString().slice(0, 10),
      description: 'Hail broke the windshield.',
    }),
    expected: staff(201),
  },
  { endpoint: 'GET /claims/{id}', requirement: 'FR1', target: 'claim', expected: staff(200) },
  {
    endpoint: 'GET /claims/{id}/events',
    requirement: 'FR10',
    target: 'claim',
    expected: staff(200),
  },
  {
    endpoint: 'GET /claims/{id}/notes',
    requirement: 'FR10',
    target: 'claim',
    expected: staff(200),
  },
  {
    endpoint: 'POST /claims/{id}/notes',
    requirement: 'FR10',
    target: 'claim',
    body: () => Promise.resolve({ body: 'A note.' }),
    expected: staff(201),
  },
  {
    endpoint: 'PUT /claims/{id}/assignee',
    requirement: 'FR3',
    target: 'claim',
    body: (_, team) => Promise.resolve({ userId: team.owner.me?.id }),
    expected: managerOnly(200),
  },
  {
    endpoint: 'POST /claims/{id}/start',
    requirement: 'FR3',
    target: 'assigned',
    expected: ownerOnly(200),
  },
  {
    endpoint: 'POST /claims/{id}/settle',
    requirement: 'FR3',
    target: 'withPayment',
    expected: ownerOnly(200),
  },
  {
    endpoint: 'POST /claims/{id}/deny',
    requirement: 'FR3',
    target: 'inReview',
    body: reason,
    expected: ownerOnly(200),
  },
  {
    endpoint: 'POST /claims/{id}/reopen',
    requirement: 'FR3',
    target: 'denied',
    body: reason,
    expected: managerOnly(200),
  },
  {
    endpoint: 'POST /claims/{id}/payments',
    requirement: 'FR5',
    target: 'inReview',
    body: () => Promise.resolve({ payee: 'Capitol Auto Body', amount: '10.00', reason: 'Repair' }),
    expected: ownerOnly(201),
  },
  { endpoint: 'GET /payments', requirement: 'FR8', expected: managerOnly(200) },
  {
    endpoint: 'POST /payments/{id}/approve',
    requirement: 'FR8',
    target: 'pending',
    expected: managerOnly(200),
  },
  {
    endpoint: 'POST /payments/{id}/reject',
    requirement: 'FR8',
    target: 'pending',
    body: reason,
    expected: managerOnly(200),
  },
  { endpoint: 'GET /overview', requirement: 'FR11', expected: managerOnly(200) },
  { endpoint: 'GET /adjusters', requirement: 'FR3', expected: managerOnly(200) },
  { endpoint: 'GET /users', requirement: 'FR12', expected: adminOnly(200) },
  // An empty form again: 422 shows that the admin got past the permission.
  {
    endpoint: 'POST /users',
    requirement: 'FR12',
    body: () => Promise.resolve({}),
    expected: adminOnly(422),
  },
  {
    endpoint: 'PATCH /users/{id}',
    requirement: 'FR12',
    target: 'user',
    body: () => Promise.resolve({ displayName: 'New name' }),
    expected: adminOnly(200),
  },
];

/** Makes the target. The claim is returned too, to check that a refusal changed nothing. */
export async function prepare(
  target: Target,
  build: Builders,
): Promise<{ id: string; claim?: TestClaim }> {
  if (target === 'user') return { id: (await build.user('Adjuster')).me?.id ?? '' };
  if (target === 'pending') {
    const { claim, payment } = await build.withPendingPayment();
    return { id: payment.id, claim };
  }
  const claim =
    target === 'withPayment' ? (await build.withPayment('100.00')).claim : await build[target]();
  return { id: claim.id, claim };
}
