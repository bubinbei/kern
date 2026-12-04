const { chromium } = require('../target/browser-tools/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const [profile, source] = process.argv.slice(2);
  const ui = JSON.parse(fs.readFileSync(path.join(profile, 'ui-endpoint.json'), 'utf8'));
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.goto(ui.url);
    await page.evaluate(() => uiReady);
    await page.evaluate(() => activateUIScreen('calibration'));
    const version = () => page.locator('script[data-version]').getAttribute('data-version');
    const initial = await version();
    assert.equal(await page.evaluate(async () => (await fetch('/api/dev-version')).status), 403);
    await page.evaluate(() => { dirty = true; });
    fs.appendFileSync(path.join(source, 'crates/ui-host/web/app.css'), '\n:root{--qa-live:updated}\n');
    await page.waitForTimeout(2300);
    assert.equal(await version(), initial);
    await page.evaluate(() => { dirty = false; });
    await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--qa-live').trim() === 'updated');
    await page.waitForFunction(() => tab === 'calibration');
    assert.notEqual(await version(), initial);
    console.log('UI reloaded in the same page, deferred while dirty and restored calibration tab.');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e.message.replace(/#access=[^\s]+/g, '#access=...')); process.exitCode = 1; });
