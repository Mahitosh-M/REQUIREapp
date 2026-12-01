// Local-only browser verification. Requires the preview at 5191 and emulators
// at 8297/9397; creates throwaway users with a fresh password on every run.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:5191';
const project = 'requireapp-b74b3';
const firestore = `http://127.0.0.1:8297/v1/projects/${project}/databases/(default)/documents`;
const auth = 'http://127.0.0.1:9397';
const password = randomBytes(18).toString('hex');
const runId = Date.now().toString(36);
const users = ['a1', 'a2', 'a3', 'b', 'admin'];
const accounts = {};
const seededPaths = [];
const errors = [];
let browser;

const fields = (value) => Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
  item === null ? { nullValue: null } : typeof item === 'boolean' ? { booleanValue: item }
    : item instanceof Date ? { timestampValue: item.toISOString() } : { stringValue: item }
]));
const seed = async (path, data) => {
  const response = await fetch(`${firestore}/${path}`, { method: 'PATCH', headers: {
    Authorization: 'Bearer owner', 'Content-Type': 'application/json'
  }, body: JSON.stringify({ fields: fields(data) }) });
  if (!response.ok) throw new Error(`Emulator seed failed: ${response.status} ${await response.text()}`);
  seededPaths.push(path);
};
const card = (page, name) => page.locator('article.requirement-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
const wait = async (test, message) => {
  const end = Date.now() + 12000;
  while (Date.now() < end) { if (await test()) return; await new Promise((resolve) => setTimeout(resolve, 100)); }
  throw new Error(message);
};
const route = async (page, path) => { await page.goto(origin + path); await page.getByRole('heading', { name: path === '/to-send' ? 'To Send' : path === '/incoming' ? 'Incoming' : 'Required', exact: true }).waitFor(); };

(async () => {
  assert.equal(new URL(firestore).hostname, '127.0.0.1');
  assert.equal(new URL(auth).hostname, '127.0.0.1');
  for (const user of users) {
    const email = `sync-${runId}-${user}@example.test`;
    const response = await fetch(`${auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local-test`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true })
    });
    const data = await response.json();
    if (!response.ok) throw new Error('Local test account creation failed');
    accounts[user] = { email, uid: data.localId, idToken: data.idToken };
    await seed(`users/${data.localId}`, { uid: data.localId, email, name: `Sync ${user}`, role: user === 'admin' ? 'admin' : 'staff',
      shopId: user === 'admin' ? null : user === 'b' ? 'SHOP_B' : 'SHOP_A', active: true, createdAt: new Date(), updatedAt: new Date() });
  }
  await seed('companies/company_sync', { name: 'Sync Company', normalizedName: 'sync company', active: true, createdBy: accounts.admin.uid, createdAt: new Date(), updatedAt: new Date() });
  for (const action of ['unavailable', 'available']) await seed(`products/product_sync_${action}`, {
    companyId: 'company_sync', name: `SYNC ${action.toUpperCase()}`, normalizedName: `sync ${action}`, packaging: '20 pcs', normalizedPackaging: '20 pcs',
    catalogueKey: `sync ${action}|20 pcs`, reviewStatus: 'approved', createdBy: accounts.admin.uid, createdByShopId: null, active: true, createdAt: new Date(), updatedAt: new Date()
  });
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const pages = {};
  for (const user of users) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.route('**/*', (request) => {
      const url = new URL(request.request().url());
      if (['127.0.0.1', 'localhost'].includes(url.hostname)) return request.continue();
      console.error('Blocked nonlocal test request:', url.origin + url.pathname);
      return request.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(origin);
    await page.getByLabel('Email', { exact: true }).fill(accounts[user].email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    try { await page.locator('.app-shell, .app-layout, .app-sidebar, nav').first().waitFor({ timeout: 15000 }); }
    catch (error) { console.error('Login screen:', await page.locator('body').innerText()); throw error; }
    await route(page, '/required');
    pages[user] = page;
  }
  const observers = ['a1', 'a2', 'a3', 'admin'];
  const post = (action) => pages.b.evaluate(async (action) => {
    const service = await import('/src/services/dataService.ts');
    const { auth } = await import('/src/firebase.ts');
    await service.createRequirement({ productId: `product_sync_${action}`, shopId: 'SHOP_B', quantityReference: '20 pcs', createdBy: auth.currentUser.uid });
  }, action);
  await post('unavailable');
  await wait(async () => (await Promise.all(observers.map((user) => card(pages[user], 'SYNC UNAVAILABLE').count()))).every((count) => count === 1), 'New Shop B requirement did not reach all observers');
  await card(pages.a2, 'SYNC UNAVAILABLE').getByRole('button', { name: 'Not available', exact: true }).click();
  await wait(async () => (await Promise.all(observers.map((user) => card(pages[user], 'SYNC UNAVAILABLE').count()))).every((count) => count === 0), 'Declined requirement did not disappear for all observers');
  await pages.a3.reload();
  await pages.a3.getByRole('heading', { name: 'Required', exact: true }).waitFor();
  assert.equal(await card(pages.a3, 'SYNC UNAVAILABLE').count(), 0);
  console.log('PASS: Not available hides Shop B requirement for all three Shop A Staff and Admin, including refresh');
  await post('available');
  await wait(async () => (await Promise.all(observers.map((user) => card(pages[user], 'SYNC AVAILABLE').count()))).every((count) => count === 1), 'Available test requirement did not reach all observers');
  await card(pages.a1, 'SYNC AVAILABLE').getByRole('button', { name: 'Available', exact: true }).click();
  await wait(async () => (await Promise.all(observers.map((user) => card(pages[user], 'SYNC AVAILABLE').count()))).every((count) => count === 0), 'Accepted requirement remained visible');
  for (const user of observers) await route(pages[user], '/to-send');
  await wait(async () => (await Promise.all(observers.map((user) => card(pages[user], 'SYNC AVAILABLE').count()))).every((count) => count === 1), 'To Send missing for a Staff or Admin viewer');
  console.log('PASS: Available moves the record into all three Staff and Admin To Send lists');
  const editor = card(pages.a3, 'SYNC AVAILABLE');
  await editor.getByRole('button', { name: 'Edit sending quantity: 20', exact: true }).click();
  await pages.a3.getByRole('textbox', { name: 'Sending quantity', exact: true }).fill('10');
  assert.equal(await editor.getByRole('button', { name: 'Sent', exact: true }).isDisabled(), true);
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await editor.getByRole('button', { name: 'Edit sending quantity: 10', exact: true }).waitFor();
  await editor.getByRole('button', { name: 'Edit sending unit: pcs', exact: true }).click();
  await pages.a3.getByRole('textbox', { name: 'Sending unit', exact: true }).fill('box');
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await wait(async () => (await Promise.all(observers.map((user) => card(pages[user], 'SYNC AVAILABLE').getByRole('button', { name: 'Edit sending unit: box', exact: true }).count()))).every((count) => count === 1), 'Unit edit did not sync across Staff and Admin');
  for (const user of observers) {
    assert.match(await card(pages[user], 'SYNC AVAILABLE').textContent(), /Requested: 20 pcs/);
    assert.equal(await pages[user].evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  }
  await route(pages.b, '/incoming');
  await route(pages.admin, '/incoming');
  await pages.admin.getByRole('button', { name: 'SMPA', exact: true }).click();
  await editor.getByRole('button', { name: 'Sent', exact: true }).click();
  for (const user of ['b', 'admin']) await wait(async () => /10 box/.test(await card(pages[user], 'SYNC AVAILABLE').textContent() || ''), `Incoming quantity missing for ${user}`);
  await pages.b.screenshot({ path: require('node:path').join(require('node:os').tmpdir(), 'requireapp-shop-sync-incoming.png'), fullPage: true });
  assert.deepEqual(errors, []);
  console.log('PASS: Clicking 20 and pcs edits sending quantity to 10 box, updates all observers and Shop B Incoming, preserves requested 20 pcs, no mobile overflow');
})().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(async () => {
  await browser?.close();
  for (const path of ['requirements/SHOP_B_product_sync_available', 'requirements/SHOP_B_product_sync_unavailable', ...seededPaths]) {
    await fetch(`${firestore}/${path}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  }
  for (const account of Object.values(accounts)) await fetch(`${auth}/identitytoolkit.googleapis.com/v1/accounts:delete?key=local-test`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: account.idToken })
  });
});
