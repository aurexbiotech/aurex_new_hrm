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

test('director role protects /director and renders desktop and mobile views', async ({ page }) => {
  test.setTimeout(90_000);
  // Non-director (admin) is denied access to /director and the Director API
  await signIn(page, 'admin');
  await page.goto('/director');
  await expect(page.getByRole('heading', { name: 'Director access required' })).toBeVisible();
  const forbiddenStatus = await page.evaluate(async () => {
    const res = await fetch('/api/v1/director/shell-summary');
    return res.status;
  });
  expect(forbiddenStatus).toBe(403);

  // Admin explicitly provisions a Director user through Account Access
  const directorEmail = `director.${Date.now()}@aurex.local`;
  const directorPassword = 'Director-Stage2-Password!';
  await page.goto('/users');
  await page.getByRole('button', { name: 'Add account' }).click();
  await page.getByLabel('Full name').fill('Priya Sharma');
  await page.getByLabel('Email', { exact: true }).fill(directorEmail);
  await page.getByLabel('Temporary password').fill(directorPassword);
  await page.getByLabel('Roles').selectOption('director');
  await page.getByRole('button', { name: 'Save access' }).click();
  await expect(page.getByText(directorEmail)).toBeVisible();

  // Populate isolated test records while still signed in as admin (login #7 in suite)
  await page.evaluate(async () => {
    const apiPost = async (path: string, body: unknown) => {
      const res = await fetch('/api/v1/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${path} failed: ${res.status}`);
      return res.json();
    };
    const salesDept = await apiPost('masters/departments', { name: 'Sales & Commercial', description: 'Field sales' });
    await apiPost('masters/departments', { name: 'Regulatory Affairs', description: 'Compliance' });
    await apiPost('masters/employees', {
      name: 'Rohan Mehta',
      email: `rohan.${Date.now()}@aurex.local`,
      departmentId: salesDept.id,
      territory: 'West India',
      responsibilities: 'Instrument sales',
    });
    await apiPost('masters/customers', {
      name: `MedTech Distributors ${Date.now()}`,
      isDistributor: true,
    });
    const loc = await apiPost('masters/locations', { name: 'Mumbai Central Hub', code: 'MUM1' });
    const inst = await apiPost('masters/products', {
      name: 'Aurex ChemAnalyzer 400',
      sku: `INST-${Date.now()}`,
      category: 'INSTRUMENT',
      unit: 'piece',
      tracking: 'SERIAL',
    });
    const overseasVendor = await apiPost('masters/vendors', {
      name: `EuroLab GmbH ${Date.now()}`,
      type: 'OVERSEAS',
      country: 'DE',
    });
    await apiPost(`masters/vendors/${overseasVendor.id}/submit`, { version: overseasVendor.version });
    const vendors = await (await fetch('/api/v1/masters/vendors')).json();
    const approvedVendor = vendors.items.find((v: { status: string }) => v.status === 'APPROVED');
    if (approvedVendor) {
      await apiPost('purchase-orders', {
        vendorId: approvedVendor.id,
        locationId: loc.id,
        currency: 'INR',
        notes: 'Stage 3 E2E PO',
        lines: [{ productId: inst.id, quantity: '2', unitPrice: '125000.00' }],
      });
    }
  });
  await page.getByRole('button', { name: 'Sign out' }).click();

  // Reviewer (login #8) approves overseas vendor, approves domestic PO, receives 1 serial unit, and creates a draft overseas PO
  await signIn(page, 'reviewer');
  await page.evaluate(async () => {
    const apiPost = async (path: string, body: unknown) => {
      const res = await fetch('/api/v1/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${path} failed: ${res.status}`);
      return res.json();
    };
    const [vendors, orders, locations, products] = await Promise.all([
      (await fetch('/api/v1/masters/vendors')).json(),
      await (await fetch('/api/v1/purchase-orders')).json(),
      (await fetch('/api/v1/masters/locations')).json(),
      (await fetch('/api/v1/masters/products')).json(),
    ]);
    const submitted = vendors.items.find((v: { status: string }) => v.status === 'SUBMITTED');
    if (submitted) {
      await apiPost(`masters/vendors/${submitted.id}/review`, {
        version: submitted.version,
        decision: 'APPROVED',
        reason: 'E2E verified',
      });
    }
    const draftPo = orders.find((o: { status: string }) => o.status === 'DRAFT');
    if (draftPo) {
      await apiPost(`purchase-orders/${draftPo.id}/approve`, { version: draftPo.version });
      await apiPost(`purchase-orders/${draftPo.id}/receive`, {
        lines: [{ lineId: draftPo.lines[0].id, quantity: '1', serials: [`SER-E2E-${Date.now()}`] }],
      });
    }
    if (submitted && locations.items[0] && products.items[0]) {
      await apiPost('purchase-orders', {
        vendorId: submitted.id,
        locationId: locations.items[0].id,
        currency: 'INR',
        notes: 'Pending draft PO for alert check',
        lines: [{ productId: products.items[0].id, quantity: '1', unitPrice: '50000.00' }],
      });
    }
  });
  await page.getByRole('button', { name: 'Sign out' }).click();

  // Sign in as Director (respecting the 8/min IP login rate limit across the 8-test suite)
  await page.goto('/login');
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.getByLabel('Email address').fill(directorEmail);
    await page.getByLabel('Password', { exact: true }).fill(directorPassword);
    const loginPromise = page.waitForResponse((res) => res.url().endsWith('/api/auth/login'));
    await page.getByRole('button', { name: 'Sign in to workspace' }).click();
    const loginRes = await loginPromise;
    if (loginRes.status() === 200) break;
    if (loginRes.status() === 429 && attempt < 2) {
      await page.waitForTimeout(20_000);
      continue;
    }
    throw new Error(`Director login failed with HTTP ${loginRes.status()}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page).toHaveURL(/\/director$/);
  await expect(page.getByRole('heading', { name: 'Director Dashboard' })).toBeVisible();
  await expect(page.getByText('Approved Purchase Value')).toBeVisible();
  await expect(page.getByText('Received Against Period POs')).toBeVisible();
  await expect(page.getByText('₹2.50 L').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Business Performance Overview' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Purchase Trend (INR)' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Domestic vs. Overseas Procurement (INR)' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Employee Data & Performance' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Distributor Data' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sales Data' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Service Data' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Finance Management (INR)' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Inventory Data' })).toBeVisible();

  // Switch date-range preset
  await page.getByLabel('Date range preset').selectOption('last_30_days');
  await expect(page).toHaveURL(/preset=last_30_days/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: 'test-results/director-desktop.png', fullPage: true });

  // Navigate to /director/employees and verify Employee Analytics detail page
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('link', { name: 'Employees', exact: true }).click();
  await expect(page).toHaveURL(/\/director\/employees/);
  await expect(page.getByRole('heading', { name: 'Employee Data & Performance' })).toBeVisible();
  await expect(page.getByText('Rohan Mehta')).toBeVisible();
  await expect(page.getByText('Sales & Commercial').first()).toBeVisible();
  await expect(page.getByText('Employee Performance Indicator')).toBeVisible();
  await page.screenshot({ path: 'test-results/director-employees-desktop.png', fullPage: true });

  // Navigate to /director/distributors and verify Distributor Analytics detail page
  await page.getByRole('link', { name: 'Distributors', exact: true }).click();
  await expect(page).toHaveURL(/\/director\/distributors/);
  await expect(page.getByRole('heading', { name: 'Distributor Network & Activity' })).toBeVisible();
  await expect(page.getByText(/MedTech Distributors/).first()).toBeVisible();
  await expect(page.getByText('Distributor Payments & Pending')).toBeVisible();
  await page.screenshot({ path: 'test-results/director-distributors-desktop.png', fullPage: true });

  // Tablet layout check & screenshot (768x1024)
  await page.goto('/director?preset=last_30_days');
  await page.setViewportSize({ width: 768, height: 1024 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: 'test-results/director-tablet.png', fullPage: true });

  // Mobile layout check & screenshot (390x844)
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Open Director navigation' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: 'test-results/director-mobile.png', fullPage: true });
});
