import assert from 'node:assert/strict';
import { test } from 'node:test';
import { operations } from '../../src/api/contract.ts';
import { contractProblems } from '../../src/api/contract.ts';
import { isKnown } from '../../src/api/known-bugs.ts';
import { checkHost } from '../../src/app/hosts.ts';
import { cents, dollars } from '../../src/data/builders.ts';
import { permissions } from '../../src/data/permissions.ts';
import { readRequirements } from '../../src/report/requirements.ts';

test('the suite refuses an address outside the allow list', () => {
  delete process.env.ALLOWED_HOSTS;
  for (const url of ['http://localhost:8100', 'http://127.0.0.1:1']) checkHost(url);
  for (const url of [
    'https://claims.example.com',
    'http://localhost.example.com',
    'http://localhost@example.com',
    'http://192.168.1.5',
  ]) {
    assert.throws(() => checkHost(url), /ALLOWED_HOSTS/, url);
  }
});

test('the allow list can be extended', () => {
  process.env.ALLOWED_HOSTS = 'staging.example.com';
  checkHost('https://staging.example.com');
  assert.throws(() => checkHost('http://localhost:8100'));
  delete process.env.ALLOWED_HOSTS;
});

test('the permission table has every endpoint of the OpenAPI file, once', () => {
  assert.deepEqual(permissions.map((row) => row.endpoint).toSorted(), operations.toSorted());
});

test('money is added in whole cents', () => {
  assert.equal(dollars(cents('0.10') + cents('0.20')), '0.30');
  assert.equal(dollars(5n), '0.05');
  assert.equal(dollars(cents('9999999999.99')), '9999999999.99');
});

test('requirements are read from the ClaimsDesk PRD', () => {
  const prd =
    'Text\n- FR1: First rule.\n- NFR2: Second: rule.\n- FR3: Only these:\n- US1: A story.\nFR3 in passing.';
  assert.deepEqual(readRequirements(prd), [
    { id: 'FR1', text: 'First rule.' },
    { id: 'NFR2', text: 'Second: rule.' },
    { id: 'FR3', text: 'Only these (listed in the ClaimsDesk PRD).' },
  ]);
});

const policy = {
  id: '01a2a23d-ee44-791f-a6a7-a87842cd9da4',
  policyNumber: 'AUT-10000',
  policyholderName: 'Amara Abbott',
  type: 'Auto',
  startsOn: '2026-03-22',
  endsOn: '2027-03-21',
  coverageLimit: '30000.00',
};
const checkPolicies = (body: unknown, status = 200, type = 'application/json') =>
  contractProblems('GET', '/policies?search=AUT', status, type, body);

test('an answer that matches the description has no problems', () => {
  assert.deepEqual(checkPolicies([policy]), []);
});

test('differences from the description are found', () => {
  const cases: [string, unknown, RegExp][] = [
    ['an extra field', [{ ...policy, email: 'a@example.com' }], /additional properties.*email/],
    ['a missing field', [{ ...policy, startsOn: undefined }], /required property 'startsOn'/],
    ['money as a number', [{ ...policy, coverageLimit: 30000 }], /coverageLimit must be string/],
    ['an unknown value', [{ ...policy, type: 'Boat' }], /type/],
  ];
  for (const [name, body, message] of cases) {
    const copy: unknown = JSON.parse(JSON.stringify(body));
    assert.match(checkPolicies(copy).join('\n'), message, name);
  }
});

test('an undescribed status, a wrong content type and an unknown error code are found', () => {
  const problem = { type: 'x', title: 'x', status: 401, code: 'not_signed_in', traceId: 'x' };
  const errorType = 'application/problem+json';
  assert.deepEqual(checkPolicies(problem, 401, errorType), []);
  assert.match(checkPolicies({}, 500).join(), /status 500 is not described/);
  assert.match(checkPolicies([], 200, 'text/html').join(), /content type/);
  assert.match(checkPolicies({ ...problem, code: 'oops' }, 401, errorType).join(), /"oops"/);
});

test('only the listed bugs are treated as known', () => {
  const noType = "body must have required property 'type'";
  assert.equal(isKnown('/claims/1/start', 428, noType), true);
  assert.equal(isKnown('/claims/1/start', 409, noType), false);
  assert.equal(isKnown('/claims/1/events', 200, '/0/amount must be string'), true);
  assert.equal(isKnown('/claims/1/events', 200, '/0/payee must be string'), false);
});
