import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
const credentials = JSON.parse(readFileSync('.data/dev-credentials.json', 'utf8')) as {
  users: { email: string; password: string; role: string }[];
};
async function signIn(page: Page, role = 'admin') {
  const user = credentials.users.find((x) => x.role === role)!;
  await page.goto('/login');
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in to workspace' }).click();
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
}
test('unauthenticated workspace redirects to sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Your workspace awaits.' })).toBeVisible();
});
test('sign-in creates an opaque HttpOnly session and shows live counts', async ({
  page,
  context,
}) => {
  await signIn(page);
  const session = (await context.cookies()).find((c) => c.name === 'aurex_session');
  expect(session?.httpOnly).toBe(true);
  expect(session?.value.split('.')).toHaveLength(1);
  await expect(page.getByText('Catalog products', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/workspace-desktop.png', fullPage: true });
});
test('vendor can be created, submitted and independently approved', async ({ page }) => {
  const name = 'Browser Vendor ' + Date.now();
  await signIn(page);
  await page.getByRole('link', { name: 'Vendors', exact: true }).click();
  await page.getByRole('button', { name: 'Add vendor', exact: true }).click();
  await page.getByLabel('Vendor name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save record' }).click();
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Submit' }).click();
  await expect(row.getByText('SUBMITTED', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Another reviewer' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, 'reviewer');
  await page.getByRole('link', { name: 'Vendors', exact: true }).click();
  await page
    .getByRole('row')
    .filter({ hasText: name })
    .getByRole('button', { name: 'Approve', exact: true })
    .click();
  await expect(
    page.getByRole('row').filter({ hasText: name }).getByText('APPROVED', { exact: true }),
  ).toBeVisible();
});
test('auditor has read-only UI and server permission enforcement', async ({ page }) => {
  await signIn(page, 'auditor');
  await expect(page.getByRole('link', { name: 'Account access', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Vendors', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add vendor', exact: true })).toHaveCount(0);
  const status = await page.evaluate(async () => {
    const response = await fetch('/api/v1/masters/departments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ name: 'Forbidden browser write' }),
    });
    return response.status;
  });
  expect(status).toBe(403);
});
test('BFF rejects a cross-origin write', async ({ request }) => {
  const response = await request.post('/api/auth/login', {
    headers: { Origin: 'https://untrusted.example' },
    data: { email: 'owner@aurex.local', password: 'irrelevant' },
  });
  expect(response.status()).toBe(403);
});
test('uploaded documents remain unavailable without a clean scan', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Documents', exact: true }).click();
  await page.getByLabel('Upload a document').setInputFiles({
    name: 'browser-fixture.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nBrowser fixture'),
  });
  await page.getByRole('button', { name: 'Upload for scanning' }).click();
  await expect(
    page
      .getByRole('row')
      .filter({ hasText: 'browser-fixture.pdf' })
      .getByText('Download blocked', { exact: true }),
  ).toBeVisible();
});
test('mobile workspace fits the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.screenshot({ path: 'test-results/workspace-mobile.png', fullPage: true });
});
