import { expect, test } from '@playwright/test';

const ADMIN_EMAIL = 'admin@example.com';
const ADMIN_SECRET = process.env.ROSTER_ADMIN_TEST_SECRET ?? 'test-admin-secret-local-only';

test.describe('Security & Access Control (MBR Sec 1.3 & 17)', () => {
  test('blocks unauthenticated access to Admin UI and Admin APIs', async ({ page, request }) => {
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login/);

    for (const endpoint of [
      '/api/admin/employees',
      '/api/admin/rosters',
      '/api/admin/audit',
      '/api/admin/backup',
      '/api/admin/settings',
    ]) {
      const res = await request.get(endpoint);
      expect(res.status()).toBe(401);
    }

    const postRes = await request.post('/api/admin/rosters', {
      data: { year: 2026, month: 12 },
    });
    expect(postRes.status()).toBe(401);
  });

  test('allows Public View and /api/health without login without leaking admin secrets', async ({
    page,
    request,
  }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    const hJson = await health.json();
    expect(hJson.status).toBe('ok');

    const pubRes = await request.get('/api/public/roster?year=2026&month=12');
    expect(pubRes.status()).toBe(200);
    const pubJson = await pubRes.json();
    expect(Array.isArray(pubJson.employees)).toBe(true);
    expect(pubJson.employees[0].admin_notes).toBeUndefined();

    await page.goto('/');
    await expect(page.getByText('Public Read-Only Duty Roster')).toBeVisible();
  });
});

test.describe('End-to-End Admin Workflow & Public Publication', () => {
  test('Admin generates, shuffles, approves Master -> Running -> Public View & Export', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'Full admin mutation workflow runs once on desktop to keep DB deterministic');

    await page.goto('/admin/login');
    await page.getByLabel('Admin Email').fill(ADMIN_EMAIL);
    await page.getByLabel('Password').fill(ADMIN_SECRET);
    await page.getByRole('button', { name: 'Sign In to Admin Portal' }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText('Admin Control Panel')).toBeVisible();

    // Ensure Dec 2026 is selected and generate Draft Roster
    const yearInput = page.locator('input[type="number"]').first();
    await yearInput.fill('2026');
    const monthSelect = page.locator('select').first();
    await monthSelect.selectOption('12');

    await page.getByRole('button', { name: 'Generate Draft Roster' }).click();
    await expect(page.getByText(/Draft roster generated for 2026-12/i)).toBeVisible({
      timeout: 15000,
    });

    // Preview & Apply Smart Shuffle
    await page.getByRole('button', { name: 'Preview Shuffle' }).click();
    await expect(page.getByText('Before / After Preview:')).toBeVisible();
    await page.getByRole('button', { name: /Apply \d+ Changes/ }).click();
    await expect(page.getByText(/Smart shuffle applied/i)).toBeVisible();

    // Approve Master -> creates Active Running Roster
    await page
      .getByRole('button', { name: 'Approve Master & Create Running Roster' })
      .click();
    await expect(page.getByText(/Master Roster approved/i)).toBeVisible();

    // Sign out and verify Public Read-Only Interface displays the published Running Roster
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL(/\/admin\/login/);

    await page.goto('/');
    await expect(page.getByText(/Operational Running Roster/)).toBeVisible();
    await expect(page.getByText('Arif Rahman').first()).toBeVisible();

    // Click employee name to inspect Employee Profile & Free/Available days
    await page.getByRole('button', { name: /Arif Rahman/ }).first().click();
    await expect(page.getByText(/Free \/ Available Days/)).toBeVisible();

    // Verify Excel & PDF export endpoints return real files
    const excelHref = await page.getByRole('link', { name: 'Excel' }).getAttribute('href');
    expect(excelHref).toBeTruthy();
    const excelRes = await page.request.get(excelHref!);
    expect(excelRes.status()).toBe(200);
    expect(excelRes.headers()['content-type']).toContain('spreadsheetml');

    const pdfHref = await page.getByRole('link', { name: 'PDF' }).getAttribute('href');
    const pdfRes = await page.request.get(pdfHref!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type']).toContain('application/pdf');
  });

  test('Mobile viewport renders Public Roster cleanly without page overflow', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'Mobile-only layout verification');
    await page.goto('/');
    await expect(page.getByText('Public Read-Only Duty Roster')).toBeVisible();
    const hasHorizontalPageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasHorizontalPageOverflow).toBe(false);
  });
});
