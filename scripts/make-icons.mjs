// Renders public/favicon.svg into the PNG icons iOS and Android need.
// Uses the Playwright Chromium that is available in the dev container.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // run with NODE_PATH=$(npm root -g)
import { readFileSync } from 'node:fs';

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, rounded] of [
  ['apple-touch-icon.png', 180, false],
  ['icon-192.png', 192, true],
  ['icon-512.png', 512, false],
]) {
  // iOS rounds the corners itself, so the apple icon is drawn full-bleed.
  const art = rounded ? svg : svg.replace('rx="112"', 'rx="0"');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${art.replace('<svg', `<svg width="${size}" height="${size}"`)}</body></html>`,
  );
  await page.screenshot({ path: `public/${file}`, omitBackground: true });
}
await browser.close();
console.log('icons written');
