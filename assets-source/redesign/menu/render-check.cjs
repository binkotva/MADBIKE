const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('/Users/bogdan/.npm/_npx/6bcb61ec6d5aea22/node_modules/playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    for (const name of fs.readdirSync(__dirname).filter(n => n.endsWith('.svg'))) {
      await page.setViewportSize(name.includes('phone') ? { width: 390, height: 844 } : { width: 1280, height: 720 });
      await page.goto('file://' + path.join(__dirname, name));
      await page.evaluate(() => document.fonts.ready);
      const result = await page.evaluate(() => {
        const texts = [...document.querySelectorAll('text')];
        const width = Number(document.documentElement.getAttribute('width'));
        const height = Number(document.documentElement.getAttribute('height'));
        return { texts: texts.length, font: document.fonts.check('24px Tiny5'), outside: texts.filter(t => {
          const box = t.getBBox();
          return box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height;
        }).map(t => t.textContent) };
      });
      for (const href of await page.locator('a').evaluateAll(links => links.map(a => a.getAttribute('href')))) {
        if (!fs.existsSync(path.join(__dirname, href))) throw Error('Missing destination ' + href);
      }
      if (!result.font || result.outside.length) throw Error(JSON.stringify(result));
      await page.screenshot({ path: path.join(__dirname, name.replace('.svg', '.png')) });
      console.log(name, JSON.stringify(result));
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    for (const [from, to, back] of [
      ['01-selector.svg', '03-ranking.svg', '01-selector.svg'],
      ['02-finish.svg', '08-ranking-from-finish.svg', '02-finish.svg'],
      ['04-future-modes.svg', '05-future-campaign.svg', '04-future-modes.svg'],
      ['04-future-modes.svg', '06-future-second-mode.svg', '04-future-modes.svg'],
    ]) {
      await page.goto('file://' + path.join(__dirname, from));
      await page.locator(`a[href="${to}"]`).click();
      await page.waitForURL('**/' + to);
      await page.locator(`a[href="${back}"]`).first().click();
      await page.waitForURL('**/' + back);
      console.log('Navigation PASS:', from, '→', to, '→', back);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
