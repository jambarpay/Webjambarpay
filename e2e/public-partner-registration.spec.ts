import { expect, Page, test } from '@playwright/test';

const terms = { version: 'v1-test', content: 'Conditions complètes utilisées uniquement dans ce test.', publishedAt: '2026-12-28T10:00:00Z' };
test.describe('Inscription partenaire et consentement', () => {
  let submissions: Record<string, unknown>[];
  let codeRequests: number;
  let termsPublished: boolean;
  test.beforeEach(async ({ page }) => {
    submissions = []; codeRequests = 0; termsPublished = true;
    // Every API is simulated: no external account, payment or SMS is created.
    await page.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/v1/restaurants/terms/current') {
        await route.fulfill(termsPublished ? { json: terms } : { status: 204 });
      } else if (path.startsWith('/api/v1/restaurants/terms/versions/')) {
        await route.fulfill({ json: terms });
      } else if (path === '/api/v1/auth/register/organization/send-code') {
        codeRequests++; await route.fulfill({ json: { success: true, data: { channel: 'SMS', expiresInSeconds: 600, retryAfterSeconds: 60 } } });
      } else if (path === '/api/v1/auth/register/organization') {
        submissions.push(route.request().postDataJSON());
        await route.fulfill({ status: 201, json: { success: true, data: { id: 'test-owner' } } });
      } else await route.fulfill({ status: 404, json: { message: 'Aucune donnée de test.' } });
    });
  });

  async function details(page: Page) {
    await page.locator('#companyName').fill('Restaurant Test');
    await page.locator('#email').fill('awa@example.org');
    await page.locator('#phone').fill('77 000 11 22');
    await page.locator('#hrManager').fill('Awa Ndiaye');
    await page.locator('#location').fill('Rue 12, villa 3');
    await page.locator('#city').fill('Dakar');
    await page.locator('#password').fill('ExamplePassword123');
    await page.locator('#confirmPassword').fill('ExamplePassword123');
    await page.locator('#district').fill('Grand Yoff');
    await page.locator('#payoutOperator').selectOption('ORANGE_MONEY');
    await page.locator('#payoutPhoneNumber').fill('78 000 11 22');
    await page.locator('#salesRepCode').fill('COM-01');
  }
  async function code(page: Page) {
    await page.getByRole('button', { name: 'Recevoir mon code', exact: true }).click();
    await expect(page.getByText('Code envoyé par SMS. Valable 10 minutes.', { exact: true })).toBeVisible();
    await page.locator('#phoneOtp').fill('123456');
  }

  test('présente les quatre catégories et les champs requis avec consentement non coché', async ({ page }) => {
    await page.goto('/register?type=restaurant');
    await expect(page.getByRole('radio')).toHaveCount(4);
    await page.getByRole('button', { name: 'Continuer', exact: true }).click();
    await expect(page.locator('#termsAccepted')).not.toBeChecked();
    await expect(page.getByRole('link', { name: 'conditions générales', exact: true })).toHaveAttribute('href', /conditions-generales\?version=v1-test/);
    await expect(page.locator('#payoutOperator')).toBeVisible();
    await page.getByRole('button', { name: 'Créer mon compte partenaire', exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Créer mon compte partenaire', exact: true })).toBeInViewport();
    expect(submissions).toHaveLength(0); expect(codeRequests).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });

  for (const category of [{ name: 'Restaurant', code: 'RESTAURANT' }, { name: 'Boutique', code: 'SHOP' }, { name: 'Supermarché', code: 'SUPERMARKET' }, { name: 'Marché', code: 'MARKET' }]) {
    test(`inscrit ${category.name} en attente avec opérateur, OTP et version des conditions`, async ({ page }) => {
      await page.goto('/register?type=restaurant');
      await page.getByRole('radio', { name: new RegExp(`^${category.name}`) }).check();
      await page.getByRole('button', { name: 'Continuer', exact: true }).click();
      await details(page); await page.locator('#termsAccepted').check(); await code(page);
      await page.getByRole('button', { name: 'Créer mon compte partenaire', exact: true }).click();
      await expect(page.locator('.success-alert')).toContainText('en attente de validation');
      expect(submissions).toHaveLength(1);
      expect(submissions[0]).toMatchObject({ role: 'RESTAURANT', partnerType: category.code, district: 'Grand Yoff',
        payoutOperator: 'ORANGE_MONEY', payoutPhoneNumber: '780001122', salesRepCode: 'COM-01', termsAccepted: true, termsVersion: terms.version, phoneOtp: '123456' });
      expect(submissions[0]['registrationNumber']).toBeUndefined();
      await expect(page.getByRole('button', { name: 'Créer mon compte partenaire', exact: true })).toBeDisabled();
    });
  }

  test('bloque une inscription sans consentement puis sans code pour le numéro actuel', async ({ page }) => {
    await page.goto('/register?type=restaurant');
    await page.getByRole('button', { name: 'Continuer', exact: true }).click();
    await details(page);
    await page.getByRole('button', { name: 'Créer mon compte partenaire', exact: true }).click();
    await expect(page.getByText('Veuillez accepter les conditions générales.', { exact: true })).toBeVisible();
    expect(submissions).toHaveLength(0);
    await page.locator('#termsAccepted').check(); await code(page);
    await page.locator('#phone').fill('770009999');
    await page.getByRole('button', { name: 'Créer mon compte partenaire', exact: true }).click();
    await expect(page.getByText('Demandez un code pour ce numéro de téléphone.', { exact: true })).toBeVisible();
    expect(submissions).toHaveLength(0);
  });

  test('attend la publication du texte complet et permet de lire une version', async ({ page }) => {
    termsPublished = false;
    await page.goto('/register?type=restaurant');
    await page.getByRole('button', { name: 'Continuer', exact: true }).click();
    await expect(page.locator('#termsAccepted')).toHaveCount(0);
    await expect(page.getByText(/L’inscription sera ouverte après leur publication/)).toBeVisible();
    await page.goto('/conditions-generales?version=v1-test');
    await expect(page.locator('article')).toHaveText(terms.content);
  });
});
