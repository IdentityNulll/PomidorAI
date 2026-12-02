import { expect, test } from '@playwright/test';
import { expectNoHorizontalScroll, expectReadableText, expectTapTargets } from './helpers';

const shot = (name: string) => ({ path: `screenshots/${name}.png`, fullPage: false });

// The language model is mocked: this checks the screen, not the model.
test('chat tab streams an answer and keeps the composer usable', async ({ page }, testInfo) => {
  const device = testInfo.project.name.replace(/\s+/g, '-');
  let sent: unknown = null;

  await page.route('**/api/chat/status', (route) =>
    route.fulfill({ json: { available: true, model: 'test' } }),
  );
  await page.route('**/api/chat', (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({
      status: 200,
      contentType: 'text/plain; charset=utf-8',
      body: "Sarg'aygan barglar ko'pincha **suv ko'pligidan** bo'ladi.\n- Tuproqni tekshiring\n- Pastki barglarni uzing",
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Suhbat' }).last().click();
  await expect(page.getByRole('heading', { name: 'Agronom yordamchi' })).toBeVisible();

  await page.getByRole('button', { name: "Pomidor barglari nega sarg'ayadi?" }).click();

  await expect(page.getByText('suv ko\'pligidan')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Tuproqni tekshiring' })).toBeVisible();
  expect(sent).toEqual({
    messages: [{ role: 'user', content: "Pomidor barglari nega sarg'ayadi?" }],
  });

  const input = page.getByPlaceholder('Savolingizni yozing...');
  await expect(input).toBeVisible();
  const box = await page.getByRole('button', { name: 'Yuborish' }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await expectNoHorizontalScroll(page);
  await expectReadableText(page);
  await expectTapTargets(page);
  await page.screenshot(shot(`chat-${device}`));
});

test('chat explains in Uzbek when the local model is off', async ({ page }) => {
  await page.route('**/api/chat/status', (route) =>
    route.fulfill({ json: { available: false, model: 'test' } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Suhbat' }).last().click();
  await expect(page.getByText("Suhbat yordamchisi hozir o'chiq")).toBeVisible();
});
