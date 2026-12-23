import { mainStack, quietStack } from './claimsdesk.ts';

/** With BASE_URL set, that one app serves every test, as in the bug check. */
export const mainUrl = process.env.BASE_URL ?? `http://localhost:${mainStack.port}`;
export const quietUrl = process.env.BASE_URL ?? `http://localhost:${quietStack.port}`;
