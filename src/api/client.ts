import { expect, request, type APIRequestContext } from '@playwright/test';
import { contractProblems } from './contract.ts';
import { isKnown } from './known-bugs.ts';
import type { components } from './schema.d.ts';

export type Schemas = components['schemas'];

export interface Reply<T> {
  status: number;
  headers: Record<string, string>;
  body: T;
  /** The error code, when it is an error. */
  code: string | undefined;
  /** Messages beside form fields, when validation failed. */
  fields: Record<string, string[]>;
  /** Differences from the description that docs/known-bugs.md lists. */
  knownProblems: string[];
}

export interface SendOptions {
  body?: unknown;
  /** Sent exactly as given, such as a broken JSON text. */
  raw?: string;
  ifMatch?: string | undefined;
  key?: string | undefined;
  /** False leaves out the antiforgery header. */
  csrf?: boolean;
  headers?: Record<string, string>;
}

/** One line per call for the failure report. Never holds cookies, tokens or passwords. */
export type CallLog = string[];

const secretFields = new Set(['password', 'currentPassword', 'newPassword', 'token']);
const hideSecrets = (key: string, value: unknown) => (secretFields.has(key) ? '(hidden)' : value);

/**
 * One person's connection to the API. It never throws on a refusal, because tests check them,
 * and it never retries. Every answer is checked against the published description.
 */
export class ApiClient {
  readonly me: Schemas['MeResponse'] | null;
  private readonly context: APIRequestContext;
  private readonly log: CallLog;
  private csrfToken: string | null = null;

  private constructor(context: APIRequestContext, log: CallLog, me: Schemas['MeResponse'] | null) {
    this.context = context;
    this.log = log;
    this.me = me;
  }

  static async anonymous(baseURL: string, log: CallLog = []) {
    return new ApiClient(await request.newContext({ baseURL, timeout: 10_000 }), log, null);
  }

  static async signIn(baseURL: string, email: string, password: string, log: CallLog = []) {
    const client = await ApiClient.anonymous(baseURL, log);
    const reply = await client.login(email, password);
    expect(reply.status, `${email} should be able to sign in`).toBe(200);
    return new ApiClient(client.context, log, reply.body);
  }

  login(email: string, password: string) {
    return this.post<Schemas['MeResponse']>('/auth/login', {
      body: { email, password },
      csrf: false,
    });
  }

  get<T>(path: string, options: SendOptions = {}) {
    return this.send<T>('GET', path, options);
  }

  post<T>(path: string, options: SendOptions = {}) {
    return this.send<T>('POST', path, options);
  }

  async send<T>(method: string, path: string, options: SendOptions = {}): Promise<Reply<T>> {
    const headers: Record<string, string> = { ...options.headers };
    if (method !== 'GET' && this.me && options.csrf !== false) {
      headers['X-CSRF-TOKEN'] = await this.getCsrfToken();
    }
    if (options.ifMatch !== undefined) headers['If-Match'] = options.ifMatch;
    if (options.key !== undefined) headers['Idempotency-Key'] = options.key;
    const content =
      options.raw ?? (options.body === undefined ? null : JSON.stringify(options.body));
    if (content !== null) headers['Content-Type'] ??= 'application/json';

    const response = await this.context.fetch(`/api/v1${path}`, {
      method,
      headers,
      maxRedirects: 0,
      ...(content === null ? {} : { data: Buffer.from(content) }),
    });
    const text = await response.text();
    const type = response.headers()['content-type'] ?? '';
    const body = (type.includes('json') && text ? JSON.parse(text) : text || undefined) as T;
    const status = response.status();
    this.log.push(
      `${this.me?.displayName ?? 'Signed out'}: ${method} ${path}` +
        `${options.body === undefined ? '' : ` ${JSON.stringify(options.body, hideSecrets)}`}` +
        `\n  ${status} ${JSON.stringify(body, hideSecrets)?.slice(0, 2000) ?? ''}`,
    );
    const problems = contractProblems(method, path, status, type, body);
    const knownProblems = problems.filter((p) => isKnown(path, status, p));
    expect(
      problems.filter((p) => !knownProblems.includes(p)),
      `the answer to ${method} ${path} should match the published API description`,
    ).toEqual([]);

    const problem = body as Partial<Schemas['ApiProblem']> | undefined;
    return {
      status,
      headers: response.headers(),
      body,
      code: status >= 400 ? problem?.code : undefined,
      fields: (status >= 400 && problem?.errors) || {},
      knownProblems,
    };
  }

  /** For opening a browser window that is already signed in as this person. */
  session() {
    return this.context.storageState();
  }

  dispose() {
    return this.context.dispose();
  }

  private async getCsrfToken() {
    // Asked with a plain request, so a refused session shows up in the call under test.
    if (this.csrfToken === null) {
      const response = await this.context.get('/api/v1/auth/csrf');
      if (!response.ok()) return 'none';
      this.csrfToken = ((await response.json()) as Schemas['CsrfResponse']).token;
    }
    return this.csrfToken;
  }
}
