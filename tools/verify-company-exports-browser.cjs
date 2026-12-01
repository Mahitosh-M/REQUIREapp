// Runs a local, synthetic-data component harness. It never signs into Firebase.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = path.join(os.tmpdir(), 'requireapp-company-export-check');
let browser;
(async () => {
  fs.mkdirSync(output, { recursive: true });
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 390, height: 844 } });
  const blocked = [], errors = [];
  await context.route('**/*', (route) => {
    const hostname = new URL(route.request().url()).hostname;
    if (hostname === '127.0.0.1' || hostname === 'localhost') return route.continue();
    blocked.push(hostname); return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:5192/tools/browser-fixtures/companyExports.html');
  await page.getByRole('button', { name: 'Finalize list', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Download PDF', exact: true }).count(), 0);
  assert.equal(await page.getByLabel('Final quantity for AMOXICILLIN 500 MG CAPSULES', { exact: true }).inputValue(), '30 pcs');
  assert.equal(await page.getByLabel('Final quantity for MIXED UNIT PRODUCT', { exact: true }).inputValue(), '');
  await page.getByRole('button', { name: 'Finalize list', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'MIXED UNIT PRODUCT' }).waitFor();
  await page.getByLabel('Final quantity for MIXED UNIT PRODUCT', { exact: true }).fill('2 box');
  await page.getByRole('button', { name: 'Finalize list', exact: true }).click();
  await page.getByRole('button', { name: 'Download PDF', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  for (const [format, label] of [['pdf', 'Download PDF'], ['xlsx', 'Download Excel']]) {
    const downloadEvent = page.waitForEvent('download', { timeout: 30000 });
    await page.getByRole('button', { name: label, exact: true }).click();
    const download = await downloadEvent;
    assert.ok(download.suggestedFilename().startsWith('CIPLA_PHARMACEUTICALS_PRIVATE_LIMITED_Requirements_'));
    assert.equal(await download.failure(), null);
    await download.saveAs(path.join(output, `company-requirements.${format}`));
  }
  await page.evaluate(() => window.exportCheck.changeSource());
  await page.getByRole('button', { name: 'Finalize list', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Download PDF', exact: true }).count(), 0);
  assert.equal(await page.getByLabel('Final quantity for AMOXICILLIN 500 MG CAPSULES', { exact: true }).inputValue(), '31 pcs');
  assert.deepEqual(errors, []); assert.deepEqual(blocked, []);
  console.log('PASS: Both-shop quantities combined, mixed units require review, downloads require finalization, PDF/Excel files downloaded, source changes invalidate approval, no mobile overflow.');
  console.log('PASS: All requests stayed on loopback; no Firestore reads or production access.');
  console.log('Verification files: '+output);
})().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(async () => { await browser?.close(); });
