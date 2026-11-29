import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { chromium } from 'playwright';

const port = 48917;
const home = `http://localhost:${port}/gifticon-pocket/`;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG/8AAAAASUVORK5CYII=', 'base64');

test('shared image survives a reload and saves as an offline coupon', { timeout: 90000 }, async t => {
  // Stage the deployed directory under a project path, as GitHub Pages does.
  const server = spawn(process.execPath, ['test/browser/serve.js', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => server.kill());
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve);
    server.once('exit', code => reject(new Error(`Static test server exited: ${code}`)));
    server.once('error', reject);
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(home);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  assert.ok(await page.evaluate(() => navigator.serviceWorker.controller));

  await page.evaluate(async bytes => {
    const form = new FormData();
    form.append('images', new File([new Uint8Array(bytes)], 'shared.png', { type: 'image/png' }));
    const response = await fetch('./share-target', { method: 'POST', body: form });
    if (!response.ok || !response.redirected) throw new Error('The service worker did not receive the share');
  }, [...png]);

  await page.reload();
  await page.locator('input[name=brand]').waitFor();
  assert.equal(await page.locator('input[name=brand]').inputValue(), '');
  await page.reload();
  const name = '테스트 기프티콘';
  await page.locator('input[name=brand]').fill('테스트 브랜드');
  await page.locator('input[name=name]').fill(name);
  await page.locator('input[name=expiry]').fill('2099-12-31');
  await page.locator('input[name=code]').fill('123456789012');
  await page.locator('input[name=memo], textarea[name=memo]').fill('개인 메모');
  await page.getByRole('button', { name: '등록하기', exact: true }).click();
  const card = page.locator('#coupon-list .coupon-card').filter({ hasText: name });
  await card.waitFor();

  await context.setOffline(true);
  await page.reload();
  await card.click();
  await page.waitForFunction(() => document.querySelector('.detail-image')?.naturalWidth > 0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '이 쿠폰만 캘린더에 추가' }).click();
  const stream = await (await download).createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const calendar = Buffer.concat(chunks).toString();
  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.match(calendar.replace(/\r\n /g, ''), /테스트 기프티콘/);
  assert.doesNotMatch(calendar, /1234|개인 메모/);
  const pending = await page.evaluate(async () => {
    const cache = await caches.open('gifticon-pocket-share:%2Fgifticon-pocket%2F');
    return (await cache.keys()).length;
  });
  assert.equal(pending, 0);
});
