import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { ApiClient, type CallLog, type Schemas } from '../api/client.ts';

export interface Team {
  /** Adjuster with a payment limit of $1,000. Owns the claims that the builders make. */
  owner: ApiClient;
  /** Adjuster with a limit of $2,500, who owns none of them. */
  other: ApiClient;
  manager: ApiClient;
  admin: ApiClient;
  signedOut: ApiClient;
}

export const ownerLimit = '1000.00';
export const demoPassword = () => {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw new Error('Set DEMO_PASSWORD, or start ClaimsDesk with npm run app:start.');
  return password;
};

/** A date some days from now, as ClaimsDesk counts days, which is in UTC. */
export const day = (offset = 0) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Money as text. The sum is done in whole cents, never in fractions. */
export const cents = (amount: string) => BigInt(amount.replace('.', ''));
export const dollars = (value: bigint) => {
  const text = value.toString().padStart(3, '0');
  return `${text.slice(0, -2)}.${text.slice(-2)}`;
};

/** A claim and the version that was last seen, as a page would hold it. */
export class TestClaim {
  detail: Schemas['ClaimDetail'];
  etag: string;

  constructor(detail: Schemas['ClaimDetail'], etag: string) {
    this.detail = detail;
    this.etag = etag;
  }

  get id() {
    return this.detail.id;
  }
  get number() {
    return this.detail.claimNumber;
  }
}

export type ClaimAction = 'start' | 'settle' | 'deny' | 'reopen';

/** Makes the data one test needs, through the API and as the right person. */
export class Builders {
  private readonly team: Team;
  private readonly baseURL: string;
  private readonly log: CallLog;
  private readonly users: ApiClient[] = [];
  private readonly waiting = new Set<string>();
  /** Starts every description, so a search finds only this test's data. */
  readonly marker = `qa-${randomUUID().slice(0, 13)}`;

  constructor(team: Team, baseURL: string, log: CallLog) {
    this.team = team;
    this.baseURL = baseURL;
    this.log = log;
  }

  /** A seeded policy that covers today. Coverage applies per claim, so tests can share one. */
  async policy(type: Schemas['PolicyType'] = 'Auto') {
    const search = type === 'Auto' ? 'AUT' : 'PRP';
    const { body } = await this.team.owner.get<Schemas['PolicySummary'][]>(
      `/policies?search=${search}`,
    );
    const policy = body.find((p) => p.startsOn < day(-1) && p.endsOn > day(1));
    if (!policy) throw new Error('The demo data has no policy that covers today.');
    return policy;
  }

  async claim(as = this.team.owner): Promise<TestClaim> {
    const reply = await as.post<Schemas['ClaimDetail']>('/claims', {
      body: {
        policyId: (await this.policy()).id,
        lossDate: day(-1),
        description: `${this.marker} Rear-ended at a red light.`,
      },
    });
    expect(reply.status, 'a claim should be registered').toBe(201);
    return new TestClaim(reply.body, reply.headers.etag ?? '');
  }

  /** Sends the action with the last version seen, and remembers the new one. */
  async try(claim: TestClaim, as: ApiClient, action: ClaimAction, body?: unknown) {
    const reply = await as.post<Schemas['ClaimDetail']>(`/claims/${claim.id}/${action}`, {
      body:
        body ??
        (['deny', 'reopen'].includes(action) ? { reason: 'A reason for the test.' } : undefined),
      ifMatch: claim.etag,
    });
    return this.remember(claim, reply);
  }

  async tryAssign(claim: TestClaim, to: ApiClient | string, as = this.team.manager) {
    const reply = await as.send<Schemas['ClaimDetail']>('PUT', `/claims/${claim.id}/assignee`, {
      body: { userId: typeof to === 'string' ? to : to.me?.id },
      ifMatch: claim.etag,
    });
    return this.remember(claim, reply);
  }

  async assigned(to = this.team.owner) {
    const claim = await this.claim();
    expect((await this.tryAssign(claim, to)).status, 'the claim should be assigned').toBe(200);
    return claim;
  }

  async inReview(owner = this.team.owner) {
    const claim = await this.assigned(owner);
    expect((await this.try(claim, owner, 'start')).status, 'the review should start').toBe(200);
    return claim;
  }

  async withPayment(amount: string, owner = this.team.owner) {
    const claim = await this.inReview(owner);
    const { status, body: payment } = await this.pay(claim, amount, { as: owner });
    expect(status, 'the payment should be accepted').toBe(201);
    return { claim, payment };
  }

  /** A payment one cent over the owner's limit, so it waits for a manager. */
  withPendingPayment() {
    return this.withPayment(dollars(cents(ownerLimit) + 1n));
  }

  async settled() {
    const { claim } = await this.withPayment('100.00');
    expect((await this.try(claim, this.team.owner, 'settle')).status, 'it should settle').toBe(200);
    return claim;
  }

  async denied() {
    const claim = await this.inReview();
    expect((await this.try(claim, this.team.owner, 'deny')).status, 'it should be denied').toBe(
      200,
    );
    return claim;
  }

  async pay(
    claim: TestClaim,
    amount: string,
    options: { as?: ApiClient; key?: string; payee?: string; reason?: string } = {},
  ) {
    const { as = this.team.owner, key = randomUUID() } = options;
    const { payee = 'Capitol Auto Body', reason = 'Repair' } = options;
    const reply = await as.post<Schemas['PaymentView']>(`/claims/${claim.id}/payments`, {
      body: { payee, amount, reason },
      key,
    });
    if (reply.body.status === 'PendingApproval') this.waiting.add(reply.body.id);
    return reply;
  }

  /** The claim as it is now, read by the manager. */
  async read(claim: TestClaim) {
    return (await this.team.manager.get<Schemas['ClaimDetail']>(`/claims/${claim.id}`)).body;
  }

  /** A new person, signed in, who is deactivated when the test ends. */
  async user(role: 'Adjuster' | 'Manager' | 'Admin', paymentLimit = '0.00') {
    const email = `${randomUUID()}@example.com`;
    const reply = await this.team.admin.post<Schemas['UserView']>('/users', {
      body: {
        email,
        displayName: `Temporary ${role.toLowerCase()}`,
        role,
        paymentLimit,
        password: demoPassword(),
      },
    });
    expect(reply.status, 'a temporary user should be created').toBe(201);
    const client = await this.signIn(email);
    this.users.push(client);
    return client;
  }

  signIn(email: string, password = demoPassword()) {
    return ApiClient.signIn(this.baseURL, email, password, this.log);
  }

  update(client: ApiClient, change: Schemas['UpdateUserRequest'], as = this.team.admin) {
    return as.send<Schemas['UserView']>('PATCH', `/users/${client.me?.id}`, { body: change });
  }

  /** Claims can't be deleted, but a growing approval list would hide the payments of later tests. */
  async cleanUp() {
    const { manager } = this.team;
    const reason = { reason: 'The test has ended.' };
    for (const id of this.waiting) await manager.post(`/payments/${id}/reject`, { body: reason });
    for (const user of this.users) {
      await this.update(user, { isActive: false });
      await user.dispose();
    }
  }

  private remember<T extends Schemas['ClaimDetail']>(
    claim: TestClaim,
    reply: Awaited<ReturnType<typeof ApiClient.prototype.post<T>>>,
  ) {
    if (reply.status === 200) {
      claim.detail = reply.body;
      claim.etag = reply.headers.etag ?? '';
    }
    return reply;
  }
}
