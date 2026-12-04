import { expect, type Page, test } from '@playwright/test';

type Point = { x: number; y: number };

async function start(page: Page, faction = 'takeda') {
  await page.goto('./');
  if (faction !== 'takeda') {
    await page.getByTestId('choose-house').click();
    await page.getByTestId(`pick-${faction}`).click();
  }
  await page.getByTestId('start').click();
  await expect(page.getByTestId('map')).toBeVisible();
}

async function mapCentre(page: Page): Promise<Point> {
  const box = (await page.getByTestId('map').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Points spiralling out from the middle of the screen, where the game puts your capital. */
function* spiral(c: Point, step: number, max: number) {
  yield c;
  for (let r = step; r <= max; r += step) {
    const n = Math.max(8, Math.round((2 * Math.PI * r) / step));
    for (let k = 0; k < n; k++) yield { x: c.x + Math.cos((k / n) * Math.PI * 2) * r, y: c.y + Math.sin((k / n) * Math.PI * 2) * r };
  }
}

/**
 * Desktop only: sweep the mouse out from the capital and read the hover card to
 * find your land with a rival's land right next to it. Runs inside the page so
 * the sweep is quick.
 */
async function findBorder(page: Page): Promise<{ own: Point; enemy: Point }> {
  const found = await page.evaluate(async () => {
    const canvas = document.querySelector('[data-testid=map]') as HTMLCanvasElement;
    const box = canvas.getBoundingClientRect();
    const c = { x: box.width / 2, y: box.height / 2 };
    const read = async (x: number, y: number) => {
      canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: box.left + x, clientY: box.top + y, pointerType: 'mouse', bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
      return document.querySelector('[data-testid=hover-card]')?.textContent ?? '';
    };
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      let lastOwn: { x: number; y: number } | null = null;
      for (let r = 0; r < 600; r += 4) {
        const p = { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
        if (p.x < 10 || p.y < 80 || p.x > box.width - 10 || p.y > box.height - 120) break;
        const text = await read(p.x, p.y);
        if (text.startsWith('Your land')) lastOwn = p;
        else if (text.includes('Click to attack') && lastOwn && !text.startsWith('Local lords') && Math.hypot(p.x - lastOwn.x, p.y - lastOwn.y) < 30)
          return { own: { x: box.left + lastOwn.x, y: box.top + lastOwn.y }, enemy: { x: box.left + p.x, y: box.top + p.y } };
      }
    }
    return null;
  });
  if (!found) throw new Error('no border found');
  return found;
}

test('first ten seconds: a new player is attacking without reading anything', async ({ page, isMobile }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const t0 = Date.now();
  await page.goto('./');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('map')).toBeVisible();
  // Click outward from the capital, as someone who has never seen the game would.
  const chip = page.getByTestId('front-chip');
  let clicks = 0;
  for (const p of spiral(await mapCentre(page), 14, 260)) {
    if (isMobile) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    clicks++;
    if (await chip.count()) break;
  }
  await expect(chip.first()).toBeVisible();
  const elapsed = Date.now() - t0;
  test.info().annotations.push({ type: 'first-attack', description: `${elapsed} ms, ${clicks} map clicks` });
  expect(elapsed).toBeLessThan(10_000);
  // Nothing popped up to read on the way.
  await expect(page.getByTestId('notice')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the main screen shows only troops, gold, the strength control and the menu', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('troops')).toBeInViewport();
  await expect(page.getByTestId('gold')).toBeInViewport();
  await expect(page.getByTestId('strength')).toBeInViewport();
  await expect(page.getByTestId('menu')).toBeInViewport();
  await expect(page.getByTestId('drawer')).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('attack strength persists and follows the number keys', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keyboard');
  await start(page);
  const strength = page.getByTestId('strength');
  await page.keyboard.press('3');
  await expect(strength.getByRole('radio', { name: '50%' })).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await page.getByTestId('start').click();
  await expect(page.getByTestId('strength').getByRole('radio', { name: '50%' })).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('strength').getByRole('radio', { name: 'All' }).click();
  await expect(page.getByTestId('strength').getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'true');
});

test('one click attacks, a second click on the same land stops it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'hover card is desktop only');
  await start(page);
  const { enemy } = await findBorder(page);
  await page.mouse.click(enemy.x, enemy.y);
  const chip = page.getByTestId('front-chip');
  await expect(chip).toHaveCount(1);
  await page.mouse.click(enemy.x, enemy.y);
  await expect(chip).toHaveCount(0);
  await page.mouse.click(enemy.x, enemy.y);
  await expect(chip).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(chip).toHaveCount(0);
});

test('building takes two clicks: right-click your land, pick the building', async ({ page, isMobile }) => {
  test.skip(isMobile, 'right click');
  await start(page);
  const { own } = await findBorder(page);
  const gold = async () => Number((await page.getByTestId('gold').innerText()).replace(/[^\d]/g, ''));
  await page.mouse.click(own.x, own.y, { button: 'right' });
  const radial = page.getByTestId('radial');
  await expect(radial.getByRole('menuitem')).toHaveCount(4);
  await radial.getByTestId('radial-factory').hover();
  await expect(radial).toContainText('More gold every month');
  // Pick whichever building you can afford here.
  const ready = radial.locator('[role=menuitem][aria-disabled=false]');
  test.skip((await ready.count()) === 0, 'nothing affordable on this spot');
  const before = await gold();
  await ready.first().click();
  await expect(radial).toHaveCount(0);
  await expect.poll(gold).toBeLessThan(before - 400);
});

test('striking takes two clicks once you own a battery', async ({ page, isMobile }) => {
  test.skip(isMobile, 'right click');
  await start(page, 'mori');
  const { own, enemy } = await findBorder(page);
  const radial = page.getByTestId('radial');
  await page.mouse.click(enemy.x, enemy.y, { button: 'right' });
  await radial.getByTestId('radial-strike').hover();
  await expect(radial).toContainText('Build a siege battery first');
  test.info().annotations.push({ type: 'gold', description: await page.getByTestId('gold').innerText() });
  await page.keyboard.press('Escape');
  await page.mouse.click(own.x, own.y, { button: 'right' });
  await radial.getByTestId('radial-battery').click();
  await expect(radial).toHaveCount(0);
  // Wait for enough gold to fire.
  await page.keyboard.press('m');
  await page.getByTestId('drawer').getByRole('button', { name: '4×' }).click();
  await page.keyboard.press('m');
  const strike = radial.getByTestId('radial-strike');
  await expect(async () => {
    await page.keyboard.press('Escape');
    await page.mouse.click(enemy.x, enemy.y, { button: 'right' });
    await expect(strike).toHaveAttribute('aria-disabled', 'false', { timeout: 500 });
  }).toPass({ timeout: 40_000 });
  const gold = async () => Number((await page.getByTestId('gold').innerText()).replace(/[^\d]/g, ''));
  const before = await gold();
  await strike.click();
  await expect(radial).toHaveCount(0);
  await expect.poll(gold).toBeLessThan(before);
});

test('everything else lives in one menu', async ({ page }) => {
  await start(page, 'takeda');
  await page.getByTestId('menu').click();
  const drawer = page.getByTestId('drawer');
  await expect(drawer.getByRole('tablist', { name: 'Menu sections' }).getByRole('tab')).toHaveText(['Army', 'Diplomacy', 'Chronicle', 'Game']);
  await expect(drawer.getByTestId('upgrades-panel')).toBeVisible();
  await drawer.getByTestId('tab-diplomacy').click();
  await expect(drawer.getByTestId('council')).toContainText('Allied');
  await drawer.getByTestId('council').getByRole('tab', { name: 'Trade' }).click();
  await expect(drawer.getByTestId('council')).toContainText('Buying salt from the Imagawa');
  await expect(drawer.getByTestId('spies')).toContainText('Count their army');
  await drawer.getByTestId('tab-chronicle').click();
  await expect(drawer.getByTestId('chronicle')).toBeVisible();
  const date = (await drawer.getByTestId('date').textContent()) ?? '';
  await expect(drawer.getByTestId('date')).not.toHaveText(date, { timeout: 15_000 });
  await page.getByTestId('menu').click();
  await expect(drawer).toHaveCount(0);
});

test('the title screen offers every house', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Hegemon Front' })).toBeVisible();
  await expect(page.getByTestId('start')).toContainText('Play as the Takeda');
  await page.getByTestId('choose-house').click();
  await expect(page.getByRole('radiogroup', { name: 'Choose your house' }).getByRole('radio')).toHaveCount(10);
  await expect(page.getByTestId('pick-oda')).toContainText('Hard start');
  await page.getByTestId('pick-uesugi').click();
  await expect(page.getByTestId('start')).toContainText('Play as the Uesugi');
});

test('reloading and leaving return cleanly to the title screen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page, 'hojo');
  await page.reload();
  await expect(page.getByTestId('start')).toBeVisible();
  await page.getByTestId('start').click();
  await page.getByTestId('menu').click();
  await page.getByTestId('tab-game').click();
  await page.getByTestId('leave').click();
  await expect(page.getByTestId('start')).toBeVisible();
  expect(errors).toEqual([]);
});
