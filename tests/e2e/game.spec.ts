import { expect, type Page, test } from '@playwright/test';

async function dismissTips(page: Page) {
  for (let i = 0; i < 6; i++) {
    const tip = page.getByRole('button', { name: 'Got it' });
    if ((await tip.count()) === 0) return;
    await tip.first().click();
  }
}

async function startAs(page: Page, faction: string) {
  await page.goto('./');
  await page.getByTestId(`pick-${faction}`).click();
  await page.getByTestId('start').click();
  await expect(page.getByTestId('map')).toBeVisible();
}

test('the title screen offers every house and starts a game', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Hegemon Front' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Choose your house' }).getByRole('radio')).toHaveCount(10);
  await startAs(page, 'takeda');
  await dismissTips(page);
  const first = (await page.getByTestId('date').textContent()) ?? '';
  await expect(page.getByTestId('date')).not.toHaveText(first, { timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('the opening tip pauses the game until it is read', async ({ page }) => {
  await startAs(page, 'oda');
  const tip = page.getByTestId('hint');
  await expect(tip).toContainText('Imagawa');
  const date = (await page.getByTestId('date').textContent()) ?? '';
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('date')).toHaveText(date);
});

test('the player can strike an enemy front from its warning', async ({ page }) => {
  await startAs(page, 'oda');
  await dismissTips(page);
  await page.getByRole('button', { name: 'Show' }).first().click();
  const action = page.getByTestId('primary-action');
  await expect(action).toContainText('Strike the Imagawa front');
  const before = Number((await page.getByTestId('troops').innerText()).replace(/[^\d]/g, ''));
  await action.click();
  await expect
    .poll(async () => Number((await page.getByTestId('troops').innerText()).replace(/[^\d]/g, '')), { timeout: 5_000 })
    .toBeLessThan(before * 0.85);
});

test('panels open one at a time and close with Escape', async ({ page }) => {
  await startAs(page, 'mori');
  await dismissTips(page);
  await page.getByRole('button', { name: 'Upgrades' }).click();
  await expect(page.getByTestId('upgrades-panel')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveText(['Military', 'Fronts', 'Technology']);
  await page.getByRole('button', { name: 'Chronicle' }).click();
  await expect(page.getByTestId('upgrades-panel')).toHaveCount(0);
  await expect(page.getByTestId('chronicle')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('chronicle')).toHaveCount(0);
});

test('the layout fits the screen without sideways scrolling', async ({ page }) => {
  await startAs(page, 'uesugi');
  await dismissTips(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.getByTestId('primary-action')).toBeInViewport();
  await expect(page.getByTestId('date')).toBeInViewport();
});

test('reloading returns cleanly to the title screen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startAs(page, 'hojo');
  await page.reload();
  await expect(page.getByTestId('start')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the council shows the alliances of 1560 and the salt routes', async ({ page }) => {
  await startAs(page, 'takeda');
  await dismissTips(page);
  await page.getByRole('button', { name: 'Council' }).click();
  const council = page.getByTestId('council');
  await expect(council).toContainText('Allied');
  await council.getByRole('tab', { name: 'Trade' }).click();
  await expect(council).toContainText('Buying salt from the Imagawa');
  await page.getByRole('button', { name: 'Spies' }).click();
  await expect(page.getByTestId('spies')).toContainText('Count their army');
});
