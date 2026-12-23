import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { root } from '../app/claimsdesk.ts';

interface Schema {
  $ref?: string;
  properties?: Record<string, Schema>;
  additionalProperties?: unknown;
  [key: string]: unknown;
}
interface Operation {
  responses: Record<string, { content?: Record<string, { schema: Schema }> }>;
}
export interface OpenApi {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
}

export const openApi: OpenApi = JSON.parse(
  readFileSync(join(root, 'claimsdesk/openapi.json'), 'utf8'),
) as OpenApi;

/** From API.md section 7 in ClaimsDesk. "unexpected" is left out: it always means a defect. */
export const errorCodes = new Set(
  `invalid_transition claim_unassigned assignee_not_adjuster coverage_exceeded payment_pending
  payment_required payments_exist already_decided self_approval idempotency_mismatch last_admin
  validation_failed bad_request invalid_csrf idempotency_key_required sign_in_failed not_signed_in
  forbidden not_found method_not_allowed edit_conflict if_match_required too_large
  unsupported_media_type too_many_requests unavailable`.split(/\s+/),
);

/** Any endpoint can give these, so the description doesn't repeat them. */
const anywhere = [405, 413, 415, 429, 503];

const basePath = '/api/v1';
const routes = Object.entries(openApi.paths).map(([path, operations]) => ({
  path,
  operations,
  pattern: new RegExp(`^${path.replace(/\{[^}]+\}/g, '[^/]+')}$`),
}));

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats.default(ajv);
ajv.addSchema({
  $id: 'claimsdesk',
  components: { schemas: closed(openApi.components.schemas) },
});
const validators = new Map<string, ValidateFunction>();

/** Refuses fields the description doesn't mention, so an accidental data leak is noticed. */
function closed(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(closed);
  if (value === null || typeof value !== 'object') return value;
  const copy: Schema = Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [key, closed(inner)]),
  );
  if (copy.properties && copy.type === 'object') copy.additionalProperties ??= false;
  return copy;
}

function validate(schema: Schema, body: unknown): string[] {
  const key = JSON.stringify(schema);
  let check = validators.get(key);
  if (!check) {
    check = ajv.compile(
      JSON.parse(JSON.stringify(closed(schema)).replaceAll('"#/', '"claimsdesk#/')) as Record<
        string,
        unknown
      >,
    );
    validators.set(key, check);
  }
  if (check(body)) return [];
  return (check.errors ?? []).map(
    (e) => `${e.instancePath || 'body'} ${e.message ?? ''} ${JSON.stringify(e.params)}`,
  );
}

/** Everything about this response that differs from the published description. */
export function contractProblems(
  method: string,
  address: string,
  status: number,
  contentType: string,
  body: unknown,
): string[] {
  const path = basePath + (address.split('?')[0] ?? '');
  const route = routes
    .filter((r) => r.pattern.test(path))
    .sort((a, b) => Number(a.path.includes('{')) - Number(b.path.includes('{')))[0];
  const operation = route?.operations[method.toLowerCase()];
  const described = operation?.responses[String(status)];
  const isGeneral = !operation || anywhere.includes(status);
  if (!described && !(isGeneral && status >= 400 && status !== 500)) {
    return [`status ${status} is not described for ${method} ${route?.path ?? path}`];
  }

  if (status === 204) return body === undefined ? [] : ['a 204 answer must have no body'];
  const isError = status >= 400;
  const expectedType = isError ? 'application/problem+json' : 'application/json';
  const problems = contentType.startsWith(expectedType)
    ? []
    : [`content type is "${contentType}" instead of ${expectedType}`];
  const schema = isError
    ? { $ref: '#/components/schemas/ApiProblem' }
    : described?.content?.['application/json']?.schema;
  if (schema) problems.push(...validate(schema, body));
  const code = (body as { code?: string } | undefined)?.code;
  if (isError && !errorCodes.has(code ?? ''))
    problems.push(`error code "${code}" is not documented`);
  return problems;
}

export const operations = Object.entries(openApi.paths).flatMap(([path, methods]) =>
  Object.keys(methods).map((method) => `${method.toUpperCase()} ${path.replace(basePath, '')}`),
);
