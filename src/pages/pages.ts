import type { Locator, Page } from '@playwright/test';

/** Everything a person can reach from the bar at the top. */
export const navigation = (page: Page) => page.getByRole('navigation').first();

export class SignInPage {
  readonly page: Page;
  readonly button: Locator;

  constructor(page: Page) {
    this.page = page;
    this.button = page.getByRole('button', { name: 'Sign in' });
  }

  async signIn(email: string, password: string) {
    await this.page.getByLabel('Email').fill(email);
    await this.page.getByLabel('Password').fill(password);
    await this.button.click();
  }
}

export class ClaimsPage {
  readonly page: Page;
  readonly search: Locator;
  readonly status: Locator;
  readonly rows: Locator;

  constructor(page: Page) {
    this.page = page;
    this.search = page.getByLabel('Claim number or policyholder');
    this.status = page.getByLabel('Status');
    this.rows = page.getByRole('row').filter({ has: page.getByRole('cell') });
  }

  async open(claimNumber: string) {
    await navigation(this.page).getByRole('link', { name: 'Claims', exact: true }).click();
    await this.search.fill(claimNumber);
    await this.page.getByRole('link', { name: claimNumber }).click();
    return new ClaimPage(this.page);
  }
}

export class NewClaimPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async register(policyNumber: string, lossDate: string, description: string) {
    await this.page.getByLabel('Policy number or policyholder').fill(policyNumber);
    await this.page.getByRole('button', { name: `Choose ${policyNumber}` }).click();
    await this.page.getByLabel('Loss date').fill(lossDate);
    await this.page.getByLabel('What happened').fill(description);
    await this.page.getByRole('button', { name: 'Register claim' }).click();
    return new ClaimPage(this.page);
  }
}

export class ClaimPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly facts: Locator;
  readonly nextStep: Locator;
  readonly payments: Locator;
  readonly notes: Locator;
  readonly history: Locator;
  readonly dialog: Locator;
  readonly paymentForm: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { level: 1, name: /^CLM-\d{4}-\d{6}$/ });
    this.facts = page.getByRole('region', { name: 'Claim', exact: true });
    this.nextStep = page.getByRole('region', { name: 'Next step' });
    this.payments = page.getByRole('region', { name: 'Payments' });
    this.notes = page.getByRole('region', { name: 'Notes' });
    this.history = page.getByRole('region', { name: 'History' });
    this.dialog = page.getByRole('dialog');
    this.paymentForm = page.getByRole('form', { name: 'Request payment' });
  }

  button(name: string) {
    return this.page.getByRole('button', { name, exact: true });
  }

  async assign(adjuster: string) {
    await this.button('Assign').click();
    await this.dialog.getByLabel('Adjuster').selectOption({ label: adjuster });
    await this.dialog.getByRole('button', { name: 'Assign' }).click();
  }

  async addNote(text: string) {
    await this.page.getByLabel('New note').fill(text);
    await this.button('Add note').click();
  }

  async fillPayment(amount: string, payee = 'Capitol Auto Body') {
    await this.button('Request payment').click();
    await this.paymentForm.getByLabel('Payee').fill(payee);
    await this.paymentForm.getByLabel('Amount in US dollars').fill(amount);
    await this.paymentForm.getByLabel('Reason').fill('Repair, as in the estimate.');
  }

  /** Denies or reopens, which both ask for a reason. */
  async finish(action: 'Deny claim' | 'Reopen claim', reason: string) {
    await this.button(action).click();
    await this.dialog.getByLabel('Reason').fill(reason);
    await this.dialog.getByRole('button', { name: action }).click();
  }
}

export class ApprovalsPage {
  readonly page: Page;
  readonly dialog: Locator;

  constructor(page: Page) {
    this.page = page;
    this.dialog = page.getByRole('dialog');
  }

  decide(decision: 'Approve' | 'Reject', amount: string, claimNumber: string) {
    return this.page.getByRole('button', { name: `${decision} ${amount} on ${claimNumber}` });
  }

  async approve(amount: string, claimNumber: string) {
    await this.decide('Approve', amount, claimNumber).click();
    await this.dialog.getByRole('button', { name: 'Approve payment' }).click();
  }

  async reject(amount: string, claimNumber: string, reason: string) {
    await this.decide('Reject', amount, claimNumber).click();
    await this.dialog.getByLabel('Reason').fill(reason);
    await this.dialog.getByRole('button', { name: 'Reject payment' }).click();
  }
}

export class UsersPage {
  readonly page: Page;
  readonly dialog: Locator;

  constructor(page: Page) {
    this.page = page;
    this.dialog = page.getByRole('dialog');
  }

  row(email: string) {
    return this.page.getByRole('row').filter({ hasText: email });
  }

  async add(user: { name: string; email: string; limit: string; password: string }) {
    await this.page.getByRole('button', { name: 'Add user' }).click();
    await this.dialog.getByLabel('Name').fill(user.name);
    await this.dialog.getByLabel('Email').fill(user.email);
    await this.dialog.getByLabel('Payment limit in US dollars').fill(user.limit);
    await this.dialog.getByLabel('First password').fill(user.password);
    await this.dialog.getByRole('button', { name: 'Add user' }).click();
  }

  async deactivate(email: string) {
    await this.row(email).getByRole('button', { name: /^Edit/ }).click();
    await this.dialog.getByLabel('Account').selectOption({ label: 'Deactivated' });
    await this.dialog.getByRole('button', { name: 'Save changes' }).click();
  }
}
