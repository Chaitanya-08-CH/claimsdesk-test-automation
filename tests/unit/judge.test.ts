import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grepFor, judge } from '../../src/app/judge.ts';
import type { TestResult } from '../../src/report/results.ts';
import { result, runOf } from './samples.ts';

const bug = { id: '01-x', description: 'A bug', requirement: 'FR1', tests: ['a › one', 'a › two'] };
const judged = (...results: Partial<TestResult>[]) => judge(bug, runOf(results.map(result)));

test('a bug is caught when a listed test fails on an expectation', () => {
  const found = judged(
    { title: 'a › one', status: 'failed', failure: 'assertion' },
    { title: 'a › two' },
  );
  assert.equal(found.status, 'caught');
  assert.deepEqual(found.caughtBy, ['a › one']);
});

test('a bug is missed when every listed test passes', () => {
  assert.equal(judged({ title: 'a › one' }, { title: 'a › two' }).status, 'missed');
});

test('a time limit or a crash is not proof', () => {
  const found = judged(
    { title: 'a › one', status: 'failed', failure: 'other' },
    { title: 'a › two' },
  );
  assert.equal(found.status, 'invalid');
  assert.match(found.reason ?? '', /a › one/);
});

test('a listed test that did not run makes the check invalid', () => {
  const found = judged({ title: 'a › one', status: 'failed', failure: 'assertion' });
  assert.equal(found.status, 'invalid');
  assert.match(found.reason ?? '', /a › two/);
});

test('a failure of a test that is not listed does not count', () => {
  const found = judged(
    { title: 'a › one' },
    { title: 'a › two' },
    { title: 'a › three', status: 'failed', failure: 'assertion' },
  );
  assert.equal(found.status, 'missed');
});

test('titles become a search that matches them with their tags, and nothing else', () => {
  const search = new RegExp(grepFor(['a (b) › c.d', 'zz']));
  assert.match('main file.spec.ts a (b) @api @FR1 c.d @FR2', search);
  assert.doesNotMatch('main file.spec.ts a (b) @api cxd', search);
});
