// Run after assembling web/dist. Set CHROME_PATH if Chrome isn't on its default path.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import puppeteer from 'puppeteer-core';

const dist = new URL('../dist/', import.meta.url);
const session = {
  player: {
    id: 'test', level: 10, experience: 30, experienceToNextLevel: 100,
    gold: 100, relics: 10, fragments: 1, stats: { total: { endurance: 50 } },
  },
  publicIdentity: { nickname: '钓手', level: 10, publicId: 1, avatar: { imagePath: '/avatars/test.webp' } },
};
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

test('exploration uses the signed-in game layout, tab history and mobile drawer', async t => {
  const browser = await puppeteer.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin !== 'http://localhost') return request.abort();
    if (url.pathname.startsWith('/api/')) {
      const data = url.pathname === '/api/me' ? session
        : url.pathname === '/api/fishpedia/bonds' ? { bonds: [] } : null;
      return request.respond({
        status: data ? 200 : 503, contentType: 'application/json',
        body: JSON.stringify(data || { message: '暂时无法连接' }),
      });
    }
    const file = request.isNavigationRequest() ? 'index.html' : url.pathname.slice(1);
    const contentType = types[file.slice(file.lastIndexOf('.'))];
    if (!contentType) return request.abort();
    return request.respond({ contentType, body: readFileSync(new URL(file, dist)) });
  });

  await page.goto('http://localhost/explore/fishpedia-bonds?tab=tier2');
  const selected = tab => page.waitForSelector(`[data-explore-tab="${tab}"][aria-selected=true]`);
  await selected('tier2');
  await page.click('[data-explore-tab="unlocked"]');
  await selected('unlocked');
  await page.goBack();
  await selected('tier2');
  await page.reload();
  await selected('tier2');

  const links = '#reelax-nav-group-explore a';
  assert.equal(await page.$$eval(links, els => els.length), 5);
  for (const id of ['void-rift', 'phantom-tide', 'arcane-aquarium', 'tide-migration']) {
    await page.click('.menu-button');
    await page.waitForSelector('.app-shell[data-nav-open="true"]');
    await page.$eval(`[data-reelax-nav="${id}"]`, link => link.click());
    await page.waitForSelector(`.app-shell[data-nav-open="false"] main [data-explore="${id}"] .explore-error button`);
    assert.equal(await page.$$eval('.primary-nav a.active', els => els.length), 1);
    assert.equal(await page.$eval('.primary-nav a.active', el => el.pathname), '/explore/' + id);
    assert.equal(await page.$('.explore-page [role="dialog"]'), null);
    assert.equal(await page.$eval('.explore-page', el => el.scrollWidth <= el.clientWidth), true);
  }
  assert.deepEqual(errors, []);
});
