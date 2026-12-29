import { expect, Page, test } from '@playwright/test';

const terms = { version: 'v1-test', content: 'Conditions complètes utilisées uniquement dans ce test.', publishedAt: '2026-12-28T10:00:00Z' };
test.describe('Inscription partenaire', () => {
  let submissions: Record<string, unknown>[];
  let termsPublished: boolean;
  test.beforeEach(async ({ page }) => {
    submissions = []; termsPublished = true;
    // Every API is simulated: no external account, payment or SMS is created.
    await page.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/v1/restaurants/terms/current') {
        await route.fulfill(termsPublished ? { json: terms } : { status: 204 });
      } else if (path.startsWith('/api/v1/restaurants/terms/versions/')) {
        await route.fulfill({ json: terms });
      } else if (path === '/api/v1/auth/register/organization/send-code') {
        await route.fulfill({ json: { success: true, data: { channel: 'SMS', expiresInSeconds: 600, retryAfterSeconds: 60 } } });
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
  }
  async function enterOtp(page: Page) {
    await page.getByRole('button', { name: 'Créer mon compte partenaire', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Vérifiez votre téléphone' })).toBeVisible();
    await expect(page.getByText('Code envoyé par SMS. Valable 10 minutes.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Renvoyer dans \d+ s/ })).toBeDisabled();
    await page.locator('#phoneOtp').fill('123456');
  }
  test('présente les quatre catégories et une case de conditions décochée', async ({ page }) => {
    await page.goto('/register?type=restaurant');
    await expect(page.getByRole('radio')).toHaveCount(4);
    await page.getByRole('button', { name: 'Continuer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Réception des paiements' })).toHaveCount(0);
    await expect(page.locator('#termsAccepted')).not.toBeChecked();
    await expect(page.getByRole('heading', { name: 'Conditions d’utilisation' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'conditions d’utilisation de Jambaar Pay', exact: true }))
      .toHaveAttribute('href', /conditions-generales\?version=v1-test/);
    await page.getByRole('button', { name: 'Créer mon compte partenaire', exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Créer mon compte partenaire', exact: true })).toBeInViewport();
    expect(submissions).toHaveLength(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });

  for (const category of [{ name: 'Restaurant', code: 'RESTAURANT' }, { name: 'Boutique', code: 'SHOP' }, { name: 'Supermarché', code: 'SUPERMARKET' }, { name: 'Marché', code: 'MARKET' }]) {
    test(`inscrit ${category.name} après acceptation des conditions et validation SMS`, async ({ page }) => {
      await page.goto('/register?type=restaurant');
      await page.getByRole('radio', { name: new RegExp(`^${category.name}`) }).check();
      await page.getByRole('button', { name: 'Continuer', exact: true }).click();
      await details(page);
      await page.locator('#termsAccepted').check();
      await enterOtp(page);
      await page.getByRole('button', { name: 'Vérifier et créer mon compte', exact: true }).click();
      await expect(page.locator('.success-alert')).toContainText('en attente de validation');
      expect(submissions).toHaveLength(1);
      expect(submissions[0]).toMatchObject({ role: 'RESTAURANT', partnerType: category.code, district: 'Grand Yoff',
        termsAccepted: true, termsVersion: terms.version, phoneOtp: '123456' });
      expect(submissions[0]['registrationNumber']).toBeUndefined();
      await expect(page.getByRole('button', { name: 'Vérifier et créer mon compte', exact: true })).toBeDisabled();
    });
  }

  test('bloque une inscription sans acceptation des conditions', async ({ page }) => {
    await page.goto('/register?type=restaurant');
    await page.getByRole('button', { name: 'Continuer', exact: true }).click();
    await details(page);
    await page.getByRole('button', { name: 'Créer mon compte partenaire', exact: true }).click();
    await expect(page.getByText('Veuillez accepter les conditions d’utilisation.', { exact: true })).toBeVisible();
    expect(submissions).toHaveLength(0);
  });

  test('attend la publication du texte complet et permet de lire une version', async ({ page }) => {
    termsPublished = false;
    await page.goto('/register?type=restaurant');
    await page.getByRole('button', { name: 'Continuer', exact: true }).click();
    await expect(page.locator('#termsAccepted')).toBeVisible();
    await expect(page.getByText('Les conditions d’utilisation seront disponibles prochainement.')).toHaveCount(0);
    await page.goto('/conditions-generales?version=v1-test');
    await expect(page.locator('article')).toHaveText(terms.content);
  });
});
