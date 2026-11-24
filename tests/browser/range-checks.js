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
function checkPage(page) {
  const picker = menu.querySelector('#level-range');
  check(picker instanceof HTMLSelectElement && picker.options.length === 10, 'One functional picker covers all ten chapters');
  check(Number(picker.value) === page, 'Picker reflects current chapter');
  const label = picker.selectedOptions[0].textContent;
  check(label.includes(String(page * 10 + 1).padStart(2, '0')) && label.includes(String(page * 10 + 10)), 'Range matches current chapter');
  const rows = [...menu.querySelectorAll('[data-ranking-track]')];
  check(rows.length === 10 && rows.every((row, index) => Number(row.dataset.rankingTrack) === page * 10 + index + 1), 'Ten matching course details');
  check(menu.querySelectorAll('.course-own').length === 10, 'Personal times share the same catalogue');
  check(menu.querySelectorAll('[data-level], [data-action="personal"], [data-action="ranking"]').length === 0, 'No competing course actions or duplicate catalogue');
}
async function move(page) {
  const picker = menu.querySelector('#level-range');
  picker.value = String(page);
  picker.dispatchEvent(new Event('change', { bubbles: true }));
  await nextFrame();
  checkPage(page);
  check(document.activeElement === menu.querySelector('#level-range'), 'Picker retains keyboard focus after rendering');
  check(menu.querySelector('.level-list').scrollTop === 0, 'New chapter starts at its first course');
}
try {
  const deadline = performance.now() + 20000;
  while (!menu.querySelector('#level-range') || menu.hidden) {
    if (performance.now() > deadline) throw new Error('Menu did not become ready');
    await nextFrame();
  }
  const saved = JSON.stringify(Object.entries(sessionStorage).filter(([key]) => key.startsWith('mad-bike-update-fixture:')).sort());
  checkPage(0);
  for (let page = 1; page < 10; page += 1) await move(page);
  for (let page = 8; page >= 0; page -= 1) await move(page);
  check(saved === JSON.stringify(Object.entries(sessionStorage).filter(([key]) => key.startsWith('mad-bike-update-fixture:')).sort()), 'Paging preserves isolated progress and preferences');
  report.textContent = `PASS: ${assertions} range assertions; 10 chapters both directions; direct picker, one catalogue, personal times, focus and saves.`;
  report.dataset.status = 'pass';
} catch (error) {
  report.textContent = `FAIL after ${assertions} assertions: ${error.message}`;
  report.dataset.status = 'fail';
}
