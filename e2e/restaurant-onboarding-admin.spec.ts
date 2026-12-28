import { readFile } from 'node:fs/promises';
import { expect, Page, test } from '@playwright/test';

async function signIn(page: Page, role: 'Admin Principal' | 'Restaurant') {
  await page.addInitScript(role => {
    sessionStorage.setItem('jp_user', JSON.stringify({ id: 'owner-test', name: 'Test', email: 'test@example.org', role }));
    sessionStorage.setItem('jp_access_token', JSON.stringify({ value: 'local-test-token', expiresAt: new Date(Date.now() + 120_000).toISOString() }));
  }, role);
}

test('admin activates a pending restaurant and exports its registration, activation and sales code', async ({ page }) => {
  await signIn(page, 'Admin Principal');
  const restaurant = { id: 'r1', ownerId: 'owner-test', name: 'Restaurant Test', partnerType: 'RESTAURANT',
    status: 'PENDING', paymentEligibilityStatus: 'NOT_ELIGIBLE', createdAt: '2026-12-28T09:00:00Z',
    activatedAt: '', freeTrialEndsAt: '', salesRepCode: 'COM-01', phoneNumber: '770001122', city: 'Dakar' };
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/restaurants/r1/activate') {
      restaurant.status = 'ACTIVE'; restaurant.activatedAt = '2026-12-28T10:00:00Z'; restaurant.freeTrialEndsAt = '2027-06-28T10:00:00Z';
      await route.fulfill({ json: restaurant });
    } else if (path === '/api/v1/restaurants') await route.fulfill({ json: [restaurant] });
    else if (path.includes('/notifications')) await route.fulfill({ json: { success: true, data: { items: [], unreadCount: 0 } } });
    else await route.fulfill({ status: 404, json: { message: 'Aucune donnée de test.' } });
  });
  await page.goto('/restaurants');
  await expect(page.locator('td[data-label="Statut"]')).toContainText('En attente');
  await expect(page.locator('td[data-label="Code commerciale"]')).toContainText('COM-01');
  await page.getByRole('button', { name: 'Actions restaurant', exact: true }).click();
  await page.getByText('Activer', { exact: true }).click();
  await expect(page.locator('td[data-label="Statut"]')).toContainText('Actif');
  await expect(page.locator('td[data-label="Activation"]')).toContainText('28/12/2026 10:00');
  await page.getByRole('button', { name: 'Exporter', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter Excel', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('restaurants-jambaarpay.xlsx');
  const bytes = await readFile((await download.path())!);
  expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
  expect(bytes.toString('utf8')).toContain('COM-01');
  expect(bytes.toString('utf8')).toContain('2026-12-28T10:00:00Z');
});

test('admin publishes the full terms text and a new version', async ({ page }) => {
  await signIn(page, 'Admin Principal');
  let publication: unknown;
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/restaurants/terms/current') await route.fulfill({ status: 204 });
    else if (path === '/api/v1/restaurants/terms/versions') {
      publication = route.request().postDataJSON();
      await route.fulfill({ json: { ...(publication as object), publishedAt: '2026-12-28T10:00:00Z' } });
    } else await route.fulfill({ json: { success: true, data: { items: [], unreadCount: 0 } } });
  });
  await page.goto('/restaurants/conditions');
  await page.locator('#terms-version').fill('v2-test');
  await page.locator('#terms-content').fill('Texte complet uniquement destiné au test.');
  await page.getByRole('button', { name: 'Publier et notifier les restaurants', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Conditions publiées');
  expect(publication).toEqual({ version: 'v2-test', content: 'Texte complet uniquement destiné au test.' });
});

test('restaurant sees an in-app notice and explicitly accepts the new version', async ({ page }) => {
  await signIn(page, 'Restaurant');
  let accepted = false;
  let payload: unknown;
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/restaurants/terms/status') await route.fulfill({ json: [{
      restaurantId: 'r1', name: 'Restaurant Test', currentVersion: 'v2-test', acceptedAt: accepted ? '2026-12-28T10:00:00Z' : null,
      notifiedAt: '2026-12-28T09:00:00Z', requiresAcceptance: !accepted, status: 'ACTIVE',
    }] });
    else if (path === '/api/v1/restaurants/r1/terms/accept') {
      payload = route.request().postDataJSON(); accepted = true; await route.fulfill({ status: 204 });
    } else if (path.includes('/notifications')) await route.fulfill({ json: { success: true, data: { items: [], unreadCount: 0 } } });
    else await route.fulfill({ json: [] });
  });
  await page.goto('/restaurant-settings');
  const confirm = page.getByRole('button', { name: 'Confirmer mon acceptation', exact: true });
  await expect(confirm).toBeVisible(); await expect(confirm).toBeDisabled();
  const consent = page.locator('#terms-consent-r1');
  await expect(consent).not.toBeChecked();
  await consent.check(); await confirm.click();
  await expect(confirm).toHaveCount(0);
  expect(payload).toEqual({ version: 'v2-test', accepted: true });
});
