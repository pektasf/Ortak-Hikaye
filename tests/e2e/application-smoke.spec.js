import { test, expect } from '@playwright/test';

test('application boots without a React runtime error', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('./');
  await expect(page.locator('#root')).toBeVisible();
  await expect(page.getByText('Sayfa açılırken bir sorun oluştu.')).toHaveCount(0);
  await expect(page.locator('#root')).not.toBeEmpty();

  expect(pageErrors, 'uncaught browser exceptions').toEqual([]);
});

test('application remains usable after a hard reload', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#root')).not.toBeEmpty();
  await page.reload();
  await expect(page.locator('#root')).not.toBeEmpty();
  await expect(page.getByText('Sayfa açılırken bir sorun oluştu.')).toHaveCount(0);
});
