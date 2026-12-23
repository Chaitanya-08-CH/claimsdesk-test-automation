import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020, type JSONSchemaType } from 'ajv/dist/2020.js';
import { root } from '../app/claimsdesk.ts';
import type { Requirement } from './requirements.ts';
import type { BugResults, RunResults } from './results.ts';

const text = { type: 'string', minLength: 1 } as const;
const texts = { type: 'array', items: text } as const;
const amount = { type: 'number', minimum: 0 } as const;

const runSchema: JSONSchemaType<RunResults> = {
  type: 'object',
  required: ['runId', 'claimsdeskVersion', 'commit', 'startedAt', 'durationMs', 'results'],
  properties: {
    runId: text,
    claimsdeskVersion: text,
    commit: text,
    startedAt: text,
    durationMs: amount,
    results: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title', 'area', 'browser', 'status', 'durationMs', 'requirements'],
        properties: {
          title: text,
          area: text,
          browser: text,
          status: { type: 'string', enum: ['passed', 'failed', 'flaky', 'skipped', 'known'] },
          durationMs: amount,
          requirements: texts,
          failure: { type: 'string', enum: ['assertion', 'other'], nullable: true },
        },
      },
    },
  },
};
const bugsSchema: JSONSchemaType<BugResults> = {
  type: 'object',
  required: ['claimsdeskVersion', 'commit', 'startedAt', 'bugs'],
  properties: {
    claimsdeskVersion: text,
    commit: text,
    startedAt: text,
    bugs: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'description', 'requirement', 'status', 'caughtBy'],
        properties: {
          id: text,
          description: text,
          requirement: text,
          status: { type: 'string', enum: ['caught', 'missed', 'invalid'] },
          caughtBy: texts,
          reason: { type: 'string', nullable: true },
        },
        // A bug is never "caught" without the test that caught it.
        if: { properties: { status: { const: 'caught' } } },
        then: { properties: { caughtBy: { minItems: 1 } } },
      },
    },
  },
};

const ajv = new Ajv2020({ strict: false });
const checks = { run: ajv.compile(runSchema), bugs: ajv.compile(bugsSchema) };

/** The data, or what is wrong with the file, or that there is none. */
export type Loaded<T> = { data: T } | { problem: string } | { missing: true };

export const loadRun = (file: string): Loaded<RunResults> => load(file, checks.run);
export const loadBugs = (file: string): Loaded<BugResults> => load(file, checks.bugs);

function load<T>(file: string, check: { (data: unknown): data is T; errors?: unknown }): Loaded<T> {
  if (!existsSync(file)) return { missing: true };
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return check(data) ? { data } : { problem: `${file} has an unexpected format` };
  } catch {
    return { problem: `${file} can't be read` };
  }
}

const readJson = (file: string): unknown => JSON.parse(readFileSync(join(root, file), 'utf8'));
export const readRequirementList = () => readJson('claimsdesk/requirements.json') as Requirement[];
export const readReasons = () =>
  readJson('claimsdesk/covered-elsewhere.json') as Record<string, string>;
