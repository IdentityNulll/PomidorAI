import { expect, test, type Page } from '@playwright/test';
import { uploadAndAnalyze } from './helpers';

const home = (page: Page) =>
  expect(page.getByRole('heading', { name: "Bugun qaysi o'simlikni tekshiramiz?" })).toBeVisible();

test.beforeEach(async ({ page }) => {
  // The chat sheet only needs to open; the model is not under test here.
  await page.route('**/api/chat/status', (route) =>
    route.fulfill({ json: { available: true, model: 'test' } }),
  );
});

test('Back closes the chat, then the result, and stays in the app', async ({ page }) => {
  await page.goto('/');
  await uploadAndAnalyze(page);
  await expect(page).toHaveURL(/#\/natija\/[A-Za-z0-9_-]+$/);

  await page.getByRole('button', { name: 'AI bilan suhbat' }).click();
  await expect(page).toHaveURL(/\/suhbat$/);
  const chat = page.getByRole('dialog', { name: 'Agronom yordamchi' });
  await expect(chat).toBeVisible();

  await page.goBack();
  await expect(chat).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Yangi tahlil' })).toBeVisible();

  await page.goBack();
  await home(page);
});

test('Back from any tab returns home', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Tarix' }).last().click();
  await expect(page).toHaveURL(/#\/tarix$/);
  await page.getByRole('button', { name: 'Haqida' }).last().click();
  await expect(page).toHaveURL(/#\/haqida$/);

  await page.goBack();
  await home(page);
});

test('a saved scan and its chat open from a link, and closing never leaves', async ({ page }) => {
  await page.goto('/');
  await uploadAndAnalyze(page);
  const id = page.url().split('/natija/')[1];

  // Landing straight on a deep link: there is no earlier page to go back to.
  await page.goto(`/#/tarix/${id}/suhbat`);
  const chat = page.getByRole('dialog', { name: 'Agronom yordamchi' });
  await expect(chat).toBeVisible();

  // The sheets live directly in <body>, so their scrolling cannot reach the
  // page behind them.
  const inBody = await page.evaluate(() =>
    [...document.querySelectorAll('[role="dialog"]')].every((el) => el.parentElement === document.body),
  );
  expect(inBody).toBe(true);

  await chat.getByRole('button', { name: 'Yopish' }).click();
  await expect(chat).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`#/tarix/${id}$`));

  await page.getByRole('dialog').getByRole('button', { name: 'Yopish' }).click();
  await expect(page).toHaveURL(/#\/tarix$/);
  await expect(page.getByRole('heading', { name: 'Tarix' })).toBeVisible();
});
