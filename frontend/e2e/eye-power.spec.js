import { test, expect } from '@playwright/test';
const button = (tab, name) => tab.getByRole('button', { name, exact: true });

test('admin ranges persist and price a customer order', async ({ page, browser, baseURL }) => {
  test.skip(
    process.env.EYE_POWER_ISOLATED !== '1' || new URL(baseURL).hostname !== '127.0.0.1',
    'Run with the disposable fixture'
  );
  test.setTimeout(90000);
  async function login(tab, name, password) {
    await tab.route('**/*', (route) =>
      new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()
    );
    await tab.goto('/login');
    await tab.locator('input[type=email]').fill(name + '@onlinechasmewala.com');
    await tab.locator('input[type=password]').fill(password);
    await button(tab, 'Sign in').click();
    await expect(tab).toHaveURL(baseURL + '/');
  }
  await login(page, 'admin', 'Admin@123');
  await page.goto('/admin');
  await page.getByRole('navigation', { name: 'Admin', exact: true })
    .getByRole('link', { name: 'Eye Power', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/eye-power$/);
  await expect(page.getByRole('heading', { name: 'Eye Power', exact: true })).toBeVisible();
  const save = async (status = 200) => {
    const response = page.waitForResponse(
      (r) => r.request().method() === 'PATCH' && r.url().endsWith('/admin/settings'),
      { timeout: 7000 }
    );
    await button(page, 'Save eye power').click();
    const res = await response;
    expect(res.status(), (await res.json()).message).toBe(status);
    if (status === 200) await page.reload();
  };
  const range = async (i, min, max, price) => {
    await button(page, 'Add Power Range').click();
    for (const [key, value] of Object.entries({ min, max, price }))
      await page.getByLabel('Range ' + i + ' ' + key).fill(String(value));
  };
  const lens = page.getByLabel('Lens Package', { exact: true });
  await expect(lens).toBeVisible();
  const powerType = page.getByLabel('Power type', { exact: true });
  await powerType.selectOption({ label: 'Progressive/Bifocals' });
  const powerField = page.getByLabel('Power field', { exact: true });
  await powerField.selectOption({ label: 'CYL' });
  const packages = await page.context().newPage();
  await packages.route('**/*', (route) =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()
  );
  await packages.goto('/admin/lens-packages');
  await button(packages, 'Add Lens Package').click();
  const editor = packages.getByRole('dialog');
  await editor.getByLabel(/Package name/i).fill('New Bifocal Package');
  await editor.getByText('Progressive/Bifocals', { exact: true }).click();
  const savedPackage = packages.waitForResponse(
    (r) => r.request().method() === 'PATCH' && r.url().endsWith('/admin/settings')
  );
  await button(editor, 'Save package').click();
  expect((await savedPackage).status()).toBe(200);
  await expect(editor).toHaveCount(0);
  await packages.close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const added = lens.getByRole('option', { name: 'New Bifocal Package' });
  await expect(added).toHaveCount(1);
  await expect(powerField).toHaveValue('cyl');
  await lens.selectOption({ label: 'New Bifocal Package' });
  await powerType.selectOption({ label: 'With Power' });
  await powerField.selectOption({ label: 'SPH' });
  await expect(added).toHaveCount(0);
  await expect(lens).toHaveValue('anti-glare');
  await lens.selectOption('blu-screen');
  await range(1, -20, -20, 45);
  await range(2, 19.5, 20, 90);
  await lens.selectOption('anti-glare');
  await expect(page.getByLabel('Range 1 price')).toHaveCount(0);
  await range(1, -20, 0, 110);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByLabel('Range 1 price')).toHaveValue('110');
  await range(2, 0, 20, 220);
  await save(422);
  await expect(page.getByText(/overlapping active ranges/i)).toBeVisible();
  await page.getByLabel('Range 2 min').fill('0.25');
  await page.getByLabel('Power field', { exact: true }).selectOption({ label: 'CYL' });
  await range(1, -10, 0, 35);
  await save();
  await expect(page.getByLabel('Range 1 price')).toHaveValue('110');
  await page.getByLabel('Range 1 price').fill('125');
  const type = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'With Power' }) })
    .first();
  await type.locator('summary').click();
  await type.getByLabel(/Customer label/).fill('Distance E2E');
  await save();
  await expect(page.getByLabel('Range 1 price')).toHaveValue('125');
  const checkSecondPackage = async () => {
    await lens.selectOption('blu-screen');
    await expect(page.getByLabel('Range 1 price')).toHaveValue('45');
    await expect(page.getByLabel('Range 2 price')).toHaveValue('90');
    await lens.selectOption('anti-glare');
  };
  await checkSecondPackage();
  const customer = await browser.newPage({ baseURL });
  try {
    await login(customer, 'demo', 'Demo@123');
    const frame = (
      await (
        await customer.request.get('/api/v1/products?category=eyeglasses&inStock=true&limit=1')
      ).json()
    ).data[0];
    await customer.goto('/product/' + frame.slug);
    await button(customer, 'Select Lenses').click();
    await customer.getByRole('button', { name: /Distance E2E/ }).click();
    const dialog = customer.getByRole('dialog');
    await button(customer, 'Select BLU Screen Protection').click();
    await expect(dialog.getByLabel(/Right Eye.*SPH/).locator('option')).toHaveCount(5);
    await expect(dialog.getByLabel(/Right Eye.*SPH/).locator('option[value="0"]')).toHaveCount(0);
    await dialog.getByLabel(/Right Eye.*SPH/).selectOption('-20');
    await dialog.getByLabel(/Left Eye.*SPH/).selectOption('20');
    await expect(dialog.getByText(/Power ₹90/)).toBeVisible();
    await customer.reload();
    await button(customer, 'Select Lenses').click();
    await customer.getByRole('button', { name: /Distance E2E/ }).click();
    await button(customer, 'Select Anti-Glare Premium').click();
    const submit = button(dialog, 'Add to Cart');
    await expect(submit).toBeDisabled();
    await expect(
      dialog.getByText(/whose prescription|phone number|can't find your power/i)
    ).toHaveCount(0);
    await dialog.getByLabel(/Right Eye.*SPH/).selectOption('-20');
    await dialog.getByText('I have the same power for both eyes').click();
    await expect(dialog.getByText(/Power ₹125/)).toBeVisible();
    await dialog.getByText('I have the same power for both eyes').click();
    await dialog.getByLabel(/Left Eye.*SPH/).selectOption('20');
    await expect(dialog.getByText(/Power ₹220/)).toBeVisible();
    await dialog.getByText('I have cylindrical power').click();
    await dialog.getByLabel(/Right Eye.*CYL/).selectOption('-1');
    await expect(submit).toBeDisabled();
    await dialog.getByLabel(/Right Eye.*Axis/).selectOption('90');
    await expect(dialog.getByText(/Power ₹255/)).toBeVisible();
    for (const width of [320, 390, 768, 1366]) {
      await customer.setViewportSize({ width, height: 800 });
      expect(
        await dialog
          .getByRole('table')
          .evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth
          )
      ).toBe(true);
      await expect(submit).toBeInViewport();
    }
    await submit.click();
    await expect(dialog).toHaveCount(0);
    await button(customer, 'Add to Cart').first().click();
    await customer.getByRole('link', { name: 'View Cart' }).click();
    await expect(customer.getByText(/Includes ₹255 eye power/).first()).toBeVisible();
    await button(customer, 'Proceed to Checkout').click();
    const order = customer.getByRole('button', { name: /Place Order/ });
    await expect(order).toBeEnabled();
    await customer.getByText('Cash on Delivery', { exact: true }).click();
    const placed = customer.waitForResponse(
      (r) => r.url().endsWith('/orders') && r.request().method() === 'POST',
      { timeout: 7000 }
    );
    await order.click();
    const res = await placed;
    expect(res.status()).toBe(201);
    const record = (await res.json()).data;
    expect(record.pricing.subtotal).toBe(frame.price + 255);
    expect(record.items[0].lensOption.powerPrice).toBe(255);
    await customer.getByRole('link', { name: /Track your order/ }).click();
    await expect(customer.getByText(/Includes ₹255 eye power/)).toBeVisible();
    await expect(customer.getByText(/Right eye.*sph.*-20/i).first()).toBeVisible();
    page.once('dialog', (popup) => popup.accept());
    await button(page, 'Delete range 2').click();
    await page.getByLabel('Range 1 max').fill('20');
    await save();
    await expect(page.getByLabel('Range 1 max')).toHaveValue('20');
    await expect(page.getByLabel('Range 2 price')).toHaveCount(0);
    await checkSecondPackage();
    await customer.reload();
    await expect(customer.getByText(/Includes ₹255 eye power/)).toBeVisible();
    await customer.goto('/admin/eye-power');
    await expect(customer).not.toHaveURL(/admin\/eye-power/);
    await expect(button(customer, 'Save eye power')).toHaveCount(0);
  } finally {
    await customer.close();
  }
});
