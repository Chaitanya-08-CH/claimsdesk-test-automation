// Runs in k6, not in Node. `npm run perf` starts it with the address and a session.
import { check } from 'k6';
import http from 'k6/http';

export const options = {
  scenarios: {
    office: { executor: 'constant-vus', vus: 10, duration: '30s' },
  },
  thresholds: {
    // NFR1 of ClaimsDesk: 95% of list requests finish in under 300 ms with 10,000 claims.
    http_req_duration: ['p(95)<300'],
    checks: ['rate==1'],
  },
};

const pages = [
  '/claims',
  '/claims?status=InReview&type=Auto',
  '/claims?sort=-registeredAt&page=20',
  '/claims?search=smith',
  '/claims?page=400',
];

export default function () {
  const path = pages[Math.floor(Math.random() * pages.length)];
  const response = http.get(`${__ENV.BASE_URL}/api/v1${path}`, {
    headers: { Cookie: __ENV.SESSION },
    tags: { name: path },
  });
  check(response, { 'the list is returned': (r) => r.status === 200 });
}

export function setup() {
  const response = http.get(`${__ENV.BASE_URL}/api/v1/claims`, {
    headers: { Cookie: __ENV.SESSION },
  });
  if (response.json('total') < 10000) throw new Error('There are fewer than 10,000 claims.');
}
