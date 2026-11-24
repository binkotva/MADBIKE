// Opt-in layout regression check; runs only in the isolated browser fixture.
const report = document.createElement('pre');
report.id = 'pixel-check-report';
report.style.cssText = 'position:fixed;top:0;left:0;z-index:100;background:white;color:black;font:12px monospace;white-space:pre-wrap;max-width:100%';
document.body.append(report);
const menu = document.getElementById('level-menu');
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
let assertions = 0;
let titles = 0;
const failures = [];
function check(condition, message) {
  assertions += 1;
  if (!condition) failures.push(message);
}
function size(selector, width, height) {
  const rect = document.querySelector(selector).getBoundingClientRect();
  check(Math.abs(rect.width - width) < 0.1 && Math.abs(rect.height - height) < 0.1, `${selector}: ${rect.width}×${rect.height}, expected ${width}×${height}`);
}
try {
  const deadline = performance.now() + 20000;
  while (menu.hidden || !menu.querySelector('.level-row')) {
    if (performance.now() > deadline) throw new Error('Menu did not become ready');
    await frame();
  }
  await document.fonts.ready;
  await frame();
  const saved = JSON.stringify(Object.entries(sessionStorage).sort());
  check(document.fonts.check('30px Tiny5'), 'Tiny5 loaded');
  const chooseGroup = group => {
    const range = menu.querySelector('#level-range');
    range.value = String(group);
    range.dispatchEvent(new Event('change', { bubbles: true }));
  };
  for (let page = 0; page < 10; page += 1) {
    chooseGroup(page);
    await frame();
    for (const row of menu.querySelectorAll('[data-ranking-track]')) {
      titles += 1;
      const title = row.querySelector('.level-title');
      const time = row.querySelector('.course-own');
      const tr = title.getBoundingClientRect();
      const br = time.getBoundingClientRect();
      const label = `${row.dataset.rankingTrack}: ${title.textContent}`;
      check(title.scrollHeight <= 48, `${label}: more than two lines (${title.scrollHeight}px)`);
      check(title.scrollWidth <= title.clientWidth + 1, `${label}: title horizontal overflow`);
      check(tr.bottom <= br.top + 1 || tr.right <= br.left + 1, `${label}: title overlaps time`);
      check(getComputedStyle(time).justifyContent === 'flex-end', `${label}: personal time right-aligned`);
    }
    check(document.documentElement.scrollWidth === innerWidth, 'No viewport horizontal overflow');
    const range = menu.querySelector('#level-range').getBoundingClientRect();
    check(range.top >= 0 && range.bottom <= innerHeight, 'Group selector inside viewport');
  }
  check(titles === 100, 'All 100 names checked');
  check(saved === JSON.stringify(Object.entries(sessionStorage).sort()), 'Paging preserves isolated storage');
  chooseGroup(0);
  menu.querySelector('[data-ranking-track="1"]').click();
  menu.querySelector('[data-level="0"]').click();
  await frame();
  size('.instrument', innerWidth < 379 ? innerWidth - 16 : 360, 68);
  size('.grip-left', 70, 48);
  size('.grip-right', 70, 48);
  size('.pedal-brake', 56, 76);
  size('.pedal-gas', 56, 76);
  for (const selector of ['#music', '#retry', '#pause']) size(selector, 44, 48);
  const style = getComputedStyle(document.querySelector('.instrument'));
  check(style.borderImageSlice === '6 6 9 fill', `Panel slices: ${style.borderImageSlice}`);
  for (const button of document.querySelectorAll('.ride-control, .switch')) {
    const rect = button.getBoundingClientRect();
    check(rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight, `${button.className}: target outside viewport`);
  }
  report.textContent = `${failures.length ? 'FAIL' : 'PASS'}: ${innerWidth}×${innerHeight} ${document.documentElement.lang}; ${assertions} assertions; ${titles} titles.\n${failures.join('\n')}`;
  report.dataset.status = failures.length ? 'fail' : 'pass';
} catch (error) {
  report.textContent = `FAIL: ${error.message}`;
  report.dataset.status = 'fail';
}
