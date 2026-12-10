const { chromium } = require('playwright');
(async () => {
  const dir = process.argv[2], FPS = 60, DUR = 45; const b = await chromium.launch(); const errs = [];
  const pg = await b.newPage({ viewport: { width: 1080, height: 1080 } }); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file://' + dir + '/mg.html'); await pg.evaluate(() => window.ready);
  for (let f = 0; f < FPS * DUR; f++) {
    await pg.evaluate((t) => window.render(t), f / FPS);
    await pg.screenshot({ path: `${dir}/mgf/f${String(f).padStart(5, '0')}.png` });
  }
  console.log(errs.join('\n') || 'frames ok'); await b.close();
})();
