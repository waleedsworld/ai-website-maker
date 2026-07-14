// One-off media capture for the README. Drives the real web wizard through a
// full session (mock backend => instant generation) while Playwright records a
// video, then grabs framed stills of the key surfaces. Not shipped.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE || 'http://localhost:3130';
const OUT = path.join(__dirname, '..', 'docs', 'media');
const VIDEO_DIR = path.join(OUT, '_video');
fs.mkdirSync(VIDEO_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function clickHalf(page, which) {
  await page.click(`.half.${which}`);
}

(async () => {
  const browser = await chromium.launch();

  // ---- 1. Video: full session on a 1280x720 desktop ----
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
    recordVideo: { dir: VIDEO_DIR, size: { width: 1280, height: 720 } },
  });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.half.yes');
  await sleep(1200);

  // setup: skip Fast, skip Balanced, pick Best (show the "no, next" mechanic)
  await clickHalf(page, 'no'); await sleep(650);
  await clickHalf(page, 'no'); await sleep(650);
  await clickHalf(page, 'yes'); await sleep(900); // Best

  // walk the six categories; say no a couple of times early to show browsing
  let guard = 0;
  while (guard++ < 60) {
    const cat = await page.evaluate(() => window.__state && window.__state.phase);
    // fall back: read the on-page category label to detect review
    const isReview = await page.evaluate(() =>
      !!document.querySelector('.category') &&
      document.querySelector('.category').textContent.trim().toLowerCase() === 'review');
    if (isReview) break;
    // occasionally browse (no) before accepting (yes)
    if (guard === 2 || guard === 5) { await clickHalf(page, 'no'); await sleep(600); }
    await clickHalf(page, 'yes');
    await sleep(650);
  }

  await sleep(1000); // linger on review
  // Build it
  await clickHalf(page, 'yes');
  // wait for done
  await page.waitForFunction(() =>
    document.querySelector('.category') &&
    /done/i.test(document.querySelector('.category').textContent), { timeout: 30000 }).catch(() => {});
  await sleep(2500);

  await ctx.close(); // finalizes the video
  const vids = fs.readdirSync(VIDEO_DIR).filter((f) => f.endsWith('.webm'));
  if (vids.length) fs.renameSync(path.join(VIDEO_DIR, vids[0]), path.join(VIDEO_DIR, 'session.webm'));

  // ---- 2. Framed stills ----
  // The wizard is a server-side singleton, so reset it before shots that need
  // a specific phase. reset() + the WS push lands the page back on setup with
  // no reload.
  async function resetTo(p, waitSetup = true) {
    await p.evaluate(() => fetch('/api/input', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'reset' }),
    }));
    if (waitSetup) {
      await p.waitForFunction(() => document.querySelector('.category') &&
        /speed/i.test(document.querySelector('.category').textContent), { timeout: 5000 }).catch(() => {});
    }
    await p.waitForTimeout(400);
  }

  async function shot(name, url, viewport, prep) {
    const c = await browser.newContext({ viewport, deviceScaleFactor: 2 });
    const p = await c.newPage();
    await p.goto(url, { waitUntil: 'networkidle' });
    await p.waitForTimeout(600);
    if (prep) await prep(p);
    await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(OUT, name) });
    await c.close();
    console.log('shot', name);
  }

  // Desktop wizard (setup hero)
  await shot('desktop-wizard.png', BASE, { width: 1280, height: 800 }, async (p) => {
    await p.waitForSelector('.half.yes');
    await resetTo(p);
  });

  // Desktop: a mid-flow question with color swatches (palette step)
  await shot('desktop-palette.png', BASE, { width: 1280, height: 800 }, async (p) => {
    await p.waitForSelector('.half.yes');
    await resetTo(p);
    // advance to palette (3rd category): speed -> siteType -> vibe -> palette
    for (let i = 0; i < 3; i++) { await p.click('.half.yes'); await p.waitForTimeout(450); }
    await p.waitForTimeout(400);
  });

  // Desktop: the finished-site "done" screen (result + keycaps + variant pill)
  await shot('desktop-done.png', BASE, { width: 1280, height: 800 }, async (p) => {
    await p.waitForSelector('.half.yes');
    await resetTo(p);
    for (let i = 0; i < 9; i++) {
      const done = await p.evaluate(() => document.querySelector('.category') &&
        /done/i.test(document.querySelector('.category').textContent));
      if (done) break;
      await p.click('.half.yes'); await p.waitForTimeout(500);
    }
    await p.waitForFunction(() => document.querySelector('.category') &&
      /done/i.test(document.querySelector('.category').textContent), { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(1500);
  });

  // Variant B editorial landing
  await shot('desktop-variant-b.png', BASE + '/?variant=b', { width: 1280, height: 800 }, async (p) => {
    await p.waitForSelector('.half.yes');
    await resetTo(p);
  });

  // Gallery
  await shot('desktop-gallery.png', BASE + '/gallery.html', { width: 1280, height: 900 });

  // Mobile wizard
  await shot('mobile-wizard.png', BASE, { width: 390, height: 844 }, async (p) => {
    await p.waitForSelector('.half.yes');
    await resetTo(p);
  });

  await browser.close();
  console.log('done');
})().catch((e) => { console.error(e); process.exit(1); });
