import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'video-compressor-'));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ acceptDownloads: true });
  page.on('pageerror', error => console.error(error));
  await page.addInitScript(() => {
    window.workerStarts = 0;
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(...args) { super(...args); window.workerStarts++; }
    };
  });
  page.on('console', async message => {
    if (message.text().startsWith('Video conversion metrics')) console.log(await Promise.all(message.args().map(arg=>arg.jsonValue())));
  });
  await page.goto('http://127.0.0.1:8765/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
  });
  const manifest = await page.evaluate(async () => {
    const manifest = await (await fetch('./manifest.webmanifest')).json();
    for (const icon of manifest.icons) {
      const image = new Image();
      image.src = icon.src;
      await image.decode();
      if (image.naturalWidth + 'x' + image.naturalHeight !== icon.sizes) throw new Error('Invalid icon: '+icon.src);
    }
    const ogp = new Image();
    ogp.src = './assets/ogp.png';
    await ogp.decode();
    if (ogp.naturalWidth !== 1200 || ogp.naturalHeight !== 630) throw new Error('Invalid OGP');
    return manifest;
  });
  assert.equal(manifest.display,'standalone');
  await page.locator('#file').setInputFiles(process.argv[2]);
  await page.waitForFunction(() => !document.querySelector('#editor').hidden || document.querySelector('#status').classList.contains('error'), null, { timeout: 60000 });
  assert.equal(await page.locator('#editor').isVisible(), true, await page.locator('#status').textContent());
  await page.locator('#format').selectOption('webm');
  await page.locator('#start').fill('0.25');
  await page.locator('#end').fill('1.25');
  await page.locator('#rate-mode').selectOption('size');
  await page.locator('#target-size').fill('0.1');
  assert.ok((await page.locator('#estimate').textContent()).includes('Mbps'));
  await page.locator('#target-size').fill('0.01');
  assert.equal(await page.locator('#run').isDisabled(),true);
  await page.locator('#rate-mode').selectOption('bitrate');
  await page.locator('#bitrate').fill('0.3');
  const help = page.locator('[data-help="help-size"]');
  const tip = page.locator('#help-size');
  await help.hover();
  await tip.waitFor({state:'visible'});
  const triggerBox = await help.boundingBox(), tipBox = await tip.boundingBox();
  const expectedLeft = Math.max(8, Math.min(triggerBox.x + triggerBox.width/2 - tipBox.width/2, await page.evaluate(() => document.documentElement.clientWidth) - tipBox.width - 8));
  assert.ok(Math.abs(tipBox.x - expectedLeft) < 2);
  await page.locator('#bitrate').hover();
  await tip.waitFor({state:'hidden'});
  await help.click();
  await tip.waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  await tip.waitFor({state:'hidden'});
  await help.focus();
  await page.keyboard.press('Enter');
  await tip.waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  await tip.waitFor({state:'hidden'});
  await page.locator('#run').click();
  await page.waitForFunction(() => !document.querySelector('#result').hidden || document.querySelector('#status').classList.contains('error'), null, { timeout: 90000 });
  assert.equal(await page.locator('#result').isVisible(), true, await page.locator('#status').textContent());
  const pending = page.waitForEvent('download');
  await page.locator('#download').click();
  const download = await pending;
  const path = join(dir, 'output.webm');
  await download.saveAs(path);
  const probe = JSON.parse(execFileSync('ffprobe', ['-v','error','-show_streams','-show_format','-of','json',path], { encoding: 'utf8' }));
  assert.ok(Math.abs(Number(probe.format.duration) - 1) < .2, probe.format.duration);
  assert.ok(probe.streams.some(t => t.codec_type === 'video' && t.codec_name === 'vp9' && t.width === 320 && t.height === 240));
  assert.ok(probe.streams.some(t => t.codec_type === 'audio' && t.codec_name === 'opus'));
  assert.equal(await page.evaluate(()=>window.workerStarts),1,'inspection and first conversion reuse the worker');
  await page.locator('#mode').selectOption('trim');
  await page.locator('#reset-trim').click();
  await page.locator('#mute').check();
  await page.locator('#run').click();
  await page.waitForFunction(() => !document.querySelector('#result').hidden || document.querySelector('#status').classList.contains('error'), null, { timeout: 90000 });
  assert.equal(await page.locator('#result').isVisible(), true, await page.locator('#status').textContent());
  const next = page.waitForEvent('download');
  await page.locator('#download').click();
  const muted = join(dir, 'muted.webm');
  await (await next).saveAs(muted);
  const tracks = JSON.parse(execFileSync('ffprobe', ['-v','error','-show_streams','-of','json',muted], {encoding:'utf8'})).streams;
  assert.ok(tracks.some(t => t.codec_type === 'video'));
  assert.ok(!tracks.some(t => t.codec_type === 'audio'));
  assert.equal(await page.evaluate(()=>window.workerStarts),1,'repeat conversion reuses the input worker');
  await page.locator('#mode').selectOption('compress');
  await page.locator('#format').selectOption('webm-vp8');
  await page.locator('#run').click();
  await page.waitForFunction(() => !document.querySelector('#result').hidden || document.querySelector('#status').classList.contains('error'), null, {timeout:90000});
  assert.equal(await page.locator('#result').isVisible(),true,await page.locator('#status').textContent());
  const fastDownload = page.waitForEvent('download');
  await page.locator('#download').click();
  const fast = join(dir,'fast.webm');
  await (await fastDownload).saveAs(fast);
  assert.equal(JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=codec_name','-of','json',fast],{encoding:'utf8'})).streams[0].codec_name,'vp8');
  assert.equal(await page.evaluate(()=>window.workerStarts),1);
  await page.context().setOffline(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#file').setInputFiles(process.argv[2]);
  await page.waitForFunction(() => !document.querySelector('#editor').hidden || document.querySelector('#status').classList.contains('error'), null, { timeout: 60000 });
  assert.equal(await page.locator('#editor').isVisible(),true,await page.locator('#status').textContent());
  await page.locator('#format').selectOption('webm');
  await page.locator('#rate-mode').selectOption('size');
  await page.locator('#target-size').fill('0.2');
  await page.locator('#run').click();
  await page.waitForFunction(() => !document.querySelector('#result').hidden || document.querySelector('#status').classList.contains('error'), null, {timeout:90000});
  assert.equal(await page.locator('#result').isVisible(),true,await page.locator('#status').textContent());
  assert.ok(await page.locator('#target-result').isVisible());
  console.log('Browser conversion, trimming, download, audio removal, PWA icons and offline target-size conversion passed.');
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
