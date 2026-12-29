// A headless Chromium with a real GPU, or SwiftShader where there is none.
import { chromium } from 'playwright-core';
export const launch = () => {
  const args = ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'];
  if (process.env.SOFTWARE)
    args.push('--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan');
  else if (process.platform === 'linux')
    args.push('--enable-features=Vulkan', '--use-angle=vulkan', '--use-vulkan=native', '--disable-features=SkiaGraphite');
  return chromium.launch({ channel: 'chromium', headless: true, args });
};
/** Open the game and wait until it is up. Page errors are collected on page.errors. */
export async function openGame(browser, url, view = { width: 1280, height: 720 }, extra = {}) {
  const ctx = await browser.newContext({ viewport: view, ...extra }),
    page = await ctx.newPage();
  page.errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) =>
    page.errors.push(
      e.message +
        ' ' +
        (e.stack ?? '')
          .split('\n')
          .slice(1, 9)
          .map((l) => l.trim().replace(/https?:\/\/[^/]+/g, ''))
          .join(' < '),
    ),
  );
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push(m.text().slice(0, 500));
  });
  page.on('response', (r) => {
    if (r.status() >= 400) page.errors.push(`${r.status()} ${r.url()}`);
  });
  await page.goto(url);
  for (let i = 0; i < 300; i++) {
    if (await page.evaluate(() => window.ready).catch(() => false)) return page;
    if (page.errors.some((e) => !/^404/.test(e))) break;
    await page.waitForTimeout(100);
  }
  throw Error('The game did not start: ' + page.errors.join(' | '));
}
