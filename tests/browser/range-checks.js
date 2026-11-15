// Opt-in checks against the real menu with the update fixture's isolated saves.
const report = document.createElement('pre');
report.id = 'range-check-report';
report.style.cssText = 'position:fixed;bottom:0;left:0;z-index:100;background:#fff;color:#111;padding:8px;font:12px monospace;white-space:pre-wrap;max-width:100%';
document.body.append(report);
const menu = document.getElementById('level-menu');
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
let assertions = 0;
function check(condition, message) {
  if (!condition) throw new Error(message);
  assertions += 1;
}
function arrow(direction) {
  return menu.querySelector(`[data-page-direction="${direction}"]`);
}
function checkPage(page) {
  const center = menu.querySelector('#level-range');
  check(menu.querySelector('select, [role="combobox"], .range-chevron') === null, 'No selector or dropdown affordance');
  check(center.tagName === 'SPAN' && center.tabIndex === -1 && !center.hasAttribute('role'), 'Center is passive text');
  check(center.textContent.includes(String(page * 10 + 1).padStart(2, '0')) && center.textContent.includes(String(page * 10 + 10)), 'Localized range matches current page');
  const rows = [...menu.querySelectorAll('[data-level]')];
  check(rows.length === 10 && rows.every((row, index) => Number(row.dataset.level) === page * 10 + index), 'Ten matching tracks');
  check(arrow('previous').disabled === (page === 0), 'Previous boundary');
  check(arrow('next').disabled === (page === 9), 'Next boundary');
  const focused = document.activeElement;
  center.focus();
  check(document.activeElement === focused, 'Center cannot receive focus');
  center.click();
  for (const key of ['Enter', ' ']) center.dispatchEvent(new KeyboardEvent('keydown', { key, code: key === ' ' ? 'Space' : key, bubbles: true }));
  check(menu.querySelector('#level-range') === center && !menu.hidden && document.getElementById('overlay').hidden, 'Center activation does not navigate or open UI');
}
async function move(direction, page) {
  const list = menu.querySelector('.level-list');
  menu.scrollTop = 24;
  list.scrollTop = 35;
  const scroll = menu.scrollTop;
  const listScroll = list.scrollTop;
  arrow(direction).click();
  await nextFrame();
  checkPage(page);
  check(menu.scrollTop === scroll && menu.querySelector('.level-list').scrollTop === listScroll, 'Menu and list scroll preserved');
  const expectedFocus = arrow(direction).disabled ? document.getElementById('menu-title') : arrow(direction);
  check(document.activeElement === expectedFocus, 'Arrow focus restored with boundary heading fallback');
  check(menu.nextElementSibling.getAttribute('role') === 'status' && menu.nextElementSibling.textContent === menu.querySelector('#level-range').textContent, 'Current range announced');
}
try {
  const deadline = performance.now() + 20000;
  while (!menu.querySelector('#level-range') || menu.hidden) {
    if (performance.now() > deadline) throw new Error('Menu did not become ready');
    await nextFrame();
  }
  const saved = JSON.stringify(Object.entries(sessionStorage).filter(([key]) => key.startsWith('mad-bike-update-fixture:')).sort());
  checkPage(0);
  arrow('previous').click();
  checkPage(0);
  for (let page = 1; page < 10; page += 1) await move('next', page);
  arrow('next').click();
  checkPage(9);
  for (let page = 8; page >= 0; page -= 1) await move('previous', page);
  check(saved === JSON.stringify(Object.entries(sessionStorage).filter(([key]) => key.startsWith('mad-bike-update-fixture:')).sort()), 'Paging preserves isolated progress and preferences');
  report.textContent = `PASS: ${assertions} range assertions; 10 pages both directions; inert center; boundaries, focus, scroll, announcements, saves.`;
  report.dataset.status = 'pass';
} catch (error) {
  report.textContent = `FAIL after ${assertions} assertions: ${error.message}`;
  report.dataset.status = 'fail';
}
