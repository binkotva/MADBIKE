import type { Art } from './art.ts';
import { tireRadius } from './art.ts';
import { loadCampaignArt } from './campaign-art.ts';
import { Physics, type Body } from './physics.ts';
import { Renderer } from './renderer.ts';
import { heightAt, type Track } from './tracks.ts';

export type AuditPosition = 'start' | 'middle' | 'finish';
const positions: AuditPosition[] = ['start', 'middle', 'finish'];
const positionNames = ['Старт', 'Середина', 'Финиш'];

/** A presentation-only translation. Never steps or changes a solver or course. */
export function auditBodies(track: Track, initial: readonly Body[], position: AuditPosition): readonly Body[] {
  if (position === 'start') return initial.map(body => ({ ...body }));
  const start = track.startX ?? track.spawn.x;
  const x = position === 'middle' ? (start + track.finishX) / 2 : Math.max(start, track.finishX - 8);
  const dx = x - initial[0].x;
  const dy = Math.max(...initial.slice(1, 3).map(wheel => heightAt(track, wheel.x + dx) + tireRadius - wheel.y));
  return initial.map(body => ({ ...body, x: body.x + dx, y: body.y + dy }));
}

type Review = { track: number; position: AuditPosition; width: number; height: number;
  rendered: boolean; review: 'unreviewed' | 'pass' | 'issue'; note: string; x: number; y: number };
type Options = { tracks: readonly Track[]; archive: ArrayBuffer; art: Art;
  gameCanvas: HTMLCanvasElement; onOpen: () => void; onClose: () => void };

/** Import only behind MODE === 'stage' and an isolated QA entry in main.ts. */
export function mountStageAudit(options: Options): () => void {
  const root = document.createElement('section');
  root.id = 'stage-visual-audit';
  root.innerHTML = `<style>
#stage-visual-audit{font:14px/1.35 monospace;color:#f5efd7}#stage-visual-audit button,#stage-visual-audit select,#stage-visual-audit input{font:inherit;padding:8px;color:#f5efd7;background:#213747;border:1px solid #b5aa86;border-radius:3px;min-height:40px}#stage-visual-audit button:focus-visible,#stage-visual-audit select:focus-visible{outline:3px solid #ffce6d}#stage-visual-audit .audit-launch{position:fixed;left:8px;top:150px;z-index:220}#stage-visual-audit .audit-panel{position:fixed;inset:0;background:#0c1822;z-index:300;overflow:auto;padding:8px}#stage-visual-audit .audit-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px}#stage-visual-audit .audit-canvas-wrap{overflow:auto;max-width:100%}#stage-visual-audit canvas{display:block;max-width:none!important;max-height:none!important;position:static!important;image-rendering:pixelated}#stage-visual-audit .audit-gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:8px}#stage-visual-audit .audit-gallery img{width:100%;height:auto}#stage-visual-audit [hidden]{display:none!important}#stage-visual-audit .audit-record{position:fixed;top:8px;right:8px;z-index:350}
</style><button class="audit-launch">Осмотр 100 трасс · QA</button><div class="audit-panel" hidden>
<div class="audit-bar"><strong>Визуальный осмотр · не прохождение</strong><button data-action="close">Вернуться в игру</button></div>
<p>Настоящие трассы и рендерер. В середине и у финиша байк только перенесён; физика, управление и достижимость здесь не проверяются. Размер — размер кадра, а не доказательство проверки устройства.</p>
<div class="audit-bar"><label>Трасса <select data-field="track"></select></label><label>Точка <select data-field="position"><option value="start">Старт</option><option value="middle">Середина</option><option value="finish">Финиш</option></select></label><label>Кадр <select data-field="size"><option value="1280x720">1280 × 720</option><option value="1440x900">1440 × 900</option><option value="820x1180">820 × 1180</option><option value="390x844">390 × 844</option><option value="566x694">566 × 694</option><option value="844x390">844 × 390</option></select></label><button data-action="previous">←</button><button data-action="next">Следующий кадр →</button></div>
<div class="audit-bar"><button data-action="png">PNG кадра</button><button data-action="batch">Собрать 300 кадров</button><button data-action="cancel" hidden>Остановить сборку</button><button data-action="html">Скачать галерею HTML</button><button data-action="json">Отчёт JSON</button></div>
<div class="audit-bar"><button data-action="pass">Осмотрено: без замечаний</button><button data-action="issue">Есть замечание</button><input data-field="note" aria-label="Замечание к кадру" placeholder="Замечание к кадру"><button data-action="motion">Движение окружения: выкл.</button><button data-action="video-audit">Видео окружения</button><button data-action="video-game">Запись настоящего заезда</button></div>
<a data-field="recording" style="color:inherit" hidden>Скачать последнюю запись</a><p data-field="status" role="status"></p><div class="audit-canvas-wrap"><canvas aria-label="Визуальный образец трассы"></canvas></div><div class="audit-gallery"></div></div><button class="audit-record" hidden>Остановить и скачать видео</button>`;
  document.body.append(root);
  const find = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const button = (action: string) => find<HTMLButtonElement>(`[data-action="${action}"]`);
  const panel = find<HTMLDivElement>('.audit-panel');
  const canvas = find<HTMLCanvasElement>('canvas');
  const trackChoice = find<HTMLSelectElement>('[data-field="track"]');
  const positionChoice = find<HTMLSelectElement>('[data-field="position"]');
  const sizeChoice = find<HTMLSelectElement>('[data-field="size"]');
  const note = find<HTMLInputElement>('[data-field="note"]');
  const status = find<HTMLParagraphElement>('[data-field="status"]');
  const gallery = find<HTMLDivElement>('.audit-gallery');
  const stopVideo = find<HTMLButtonElement>('.audit-record');
  const recordingLink = find<HTMLAnchorElement>('[data-field="recording"]');
  options.tracks.forEach(track => { const item = new Option(`${track.id}. ${track.name}`, String(track.id)); trackChoice.add(item); });
  let renderer: Renderer | undefined;
  let preparation: Promise<void> | undefined;
  let buildIdentity: unknown = null;
  let frame: { track: Track; bodies: readonly Body[] } | undefined;
  let disposed = false;
  let batching = false;
  let cancel = false;
  let generation = 0;
  let moving = false;
  let animation = 0;
  let lastTime = 0;
  let recorder: MediaRecorder | undefined;
  let recordingTimer: ReturnType<typeof setTimeout> | undefined;
  const reports = new Map<string, Review>();
  const sheets: { chapter: number; url: string }[] = [];
  const dimensions = () => sizeChoice.value.split('x').map(Number);
  const key = (track: number, position: AuditPosition) => `${track}:${position}:${sizeChoice.value}`;
  function report() {
    return { version: 1, kind: 'visual-inspection-only', url: location.href, createdAt: new Date().toISOString(),
      buildIdentity,
      userAgent: navigator.userAgent, devicePixelRatio, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      method: 'Native start bodies; translated middle and finish bodies; reset camera; frozen animation time=0. No simulated finish.',
      tracks: options.tracks.map(track => ({ id: track.id, name: track.name, sourceHash: track.sourceHash,
        sourceGroup: track.group, sourceIndex: track.index, samplesExpectedPerViewport: 3,
        samplesRendered: [...reports.values()].filter(sample => sample.track === track.id).length,
        samplesReviewed: [...reports.values()].filter(sample => sample.track === track.id && sample.review !== 'unreviewed').length })),
      samples: [...reports.values()] };
  }
  function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function prepare() {
    preparation ??= Promise.all([loadCampaignArt(options.art), fetch(new URL('build-info.json', location.href))
      .then(response => response.ok ? response.json() : null).catch(() => null)])
      .then(([art, identity]) => { if (!disposed) { renderer = new Renderer(canvas, options.art, art); buildIdentity = identity; } });
    try { await preparation; } catch (error) { preparation = undefined; throw error; }
  }
  async function draw() {
    const selectedGeneration = ++generation;
    status.textContent = 'Загрузка окружения…';
    await prepare();
    if (disposed || selectedGeneration !== generation) return;
    const track = options.tracks.find(item => item.id === Number(trackChoice.value))!;
    const position = positionChoice.value as AuditPosition;
    const [width, height] = dimensions();
    canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
    const initial = new Physics(options.archive, track).bodies;
    frame = { track, bodies: auditBodies(track, initial, position) };
    renderer!.reset(); renderer!.draw(track, frame.bodies, 0);
    const id = key(track.id, position);
    if (!reports.has(id)) reports.set(id, { track: track.id, position, width, height, rendered: true,
      review: 'unreviewed', note: '', x: frame.bodies[0].x, y: frame.bodies[0].y });
    note.value = reports.get(id)!.note;
    status.textContent = `${track.id}. ${track.name} · ${positionNames[positions.indexOf(position)]} · ${width}×${height} · ${reports.get(id)!.review}`;
  }
  function run(task: () => Promise<void>) { void task().catch(error => { status.textContent = `Ошибка: ${String(error)}`; }); }
  function setReview(review: Review['review']) {
    if (batching || !frame) return;
    const entry = reports.get(key(frame.track.id, positionChoice.value as AuditPosition));
    if (entry) { entry.review = review; entry.note = note.value; status.textContent = `${entry.track} · ${entry.position} · ${review}`; }
  }
  function animate(now: number) {
    if (disposed) return;
    if (moving && !batching && !panel.hidden && renderer && frame) {
      renderer.advance(lastTime ? now - lastTime : 0, true); renderer.draw(frame.track, frame.bodies, 0);
    }
    lastTime = now; animation = requestAnimationFrame(animate);
  }
  async function open() { options.onOpen(); panel.hidden = false; await draw(); }
  function close() { cancel = true; moving = false; panel.hidden = true; options.onClose(); }
  find<HTMLButtonElement>('.audit-launch').onclick = () => run(open);
  button('close').onclick = close;
  for (const select of [trackChoice, positionChoice, sizeChoice]) select.onchange = () => run(draw);
  for (const [action, direction] of [['previous', -1], ['next', 1]] as const) button(action).onclick = () => {
    const index = trackChoice.selectedIndex * 3 + positionChoice.selectedIndex;
    const next = Math.max(0, Math.min(options.tracks.length * 3 - 1, index + direction));
    trackChoice.selectedIndex = Math.floor(next / 3); positionChoice.selectedIndex = next % 3; run(draw);
  };
  button('pass').onclick = () => setReview('pass'); button('issue').onclick = () => setReview('issue');
  note.onchange = () => { const entry = reports.get(key(Number(trackChoice.value), positionChoice.value as AuditPosition)); if (entry) entry.note = note.value; };
  button('png').onclick = () => canvas.toBlob(blob => { if (blob) download(blob, `madbike-${trackChoice.value}-${positionChoice.value}-${sizeChoice.value}.png`); });
  button('json').onclick = () => download(new Blob([JSON.stringify(report(), null, 2)], { type: 'application/json' }), 'madbike-visual-audit.json');
  button('motion').onclick = () => { moving = !moving; button('motion').textContent = `Движение окружения: ${moving ? 'вкл.' : 'выкл.'}`; if (!moving) run(draw); };
  button('cancel').onclick = () => { cancel = true; };
  button('batch').onclick = () => run(async () => {
    if (batching) return;
    batching = true; cancel = false; moving = false; sheets.length = 0; gallery.replaceChildren();
    const controls = [...root.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>('.audit-panel button,.audit-panel select,.audit-panel input')];
    controls.forEach(control => { control.disabled = true; }); button('cancel').disabled = false; button('cancel').hidden = false;
    const selected = [trackChoice.selectedIndex, positionChoice.selectedIndex];
    try {
      const [width, height] = dimensions();
      const thumbWidth = width > height ? 320 : 195, thumbHeight = Math.round(thumbWidth * height / width);
      for (let chapter = 0; chapter < 10 && !cancel; chapter++) {
        const sheet = document.createElement('canvas'); sheet.width = thumbWidth * 3; sheet.height = (thumbHeight + 24) * 10;
        const ctx = sheet.getContext('2d')!; ctx.fillStyle = '#0c1822'; ctx.fillRect(0, 0, sheet.width, sheet.height);
        for (let row = 0; row < 10 && !cancel; row++) {
          const index = chapter * 10 + row; if (!options.tracks[index]) break;
          for (let column = 0; column < 3 && !cancel; column++) {
            trackChoice.selectedIndex = index; positionChoice.selectedIndex = column; await draw();
            ctx.drawImage(canvas, column * thumbWidth, row * (thumbHeight + 24) + 24, thumbWidth, thumbHeight);
            ctx.fillStyle = '#f5efd7'; ctx.font = '12px monospace';
            ctx.fillText(`${options.tracks[index].id} · ${positionNames[column]}`, column * thumbWidth + 4, row * (thumbHeight + 24) + 17);
            status.textContent = `Отрисовано ${index * 3 + column + 1}/${options.tracks.length * 3}. Это ещё не оценка качества.`;
            await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          }
        }
        if (!cancel) { const url = sheet.toDataURL('image/png'); sheets.push({ chapter: chapter + 1, url });
          const image = new Image(); image.src = url; image.alt = `Глава ${chapter + 1}: старт, середина, финиш`; gallery.append(image); }
      }
    } finally {
      batching = false; controls.forEach(control => { control.disabled = false; }); button('cancel').hidden = true;
      trackChoice.selectedIndex = selected[0]; positionChoice.selectedIndex = selected[1]; await draw();
      status.textContent = `Готово глав: ${sheets.length}/10. Кадров в отчёте: ${reports.size}. Осмотр и замечания отмечаются отдельно.`;
    }
  });
  button('html').onclick = () => {
    if (!sheets.length) { status.textContent = 'Сначала соберите кадры.'; return; }
    const html = `<!doctype html><meta charset="utf-8"><title>Mad Bike · визуальный осмотр</title><style>body{background:#0c1822;color:#fff;font:16px monospace}img{max-width:100%}</style><h1>Визуальный осмотр — не прохождение</h1><p>${sizeChoice.value}; исходный рендерер; перенесённые тела; время анимации 0.</p>${sheets.map(sheet => `<h2>Глава ${sheet.chapter}</h2><img src="${sheet.url}" alt="Старт, середина и финиш десяти трасс">`).join('')}`;
    download(new Blob([html], { type: 'text/html' }), 'madbike-100-visual-gallery.html');
  };
  function record(source: HTMLCanvasElement, actualRide: boolean) {
    if (recorder?.state === 'recording') { status.textContent = 'Запись уже идёт.'; return; }
    if (!source.captureStream || typeof MediaRecorder === 'undefined') { status.textContent = 'MediaRecorder недоступен в этом браузере.'; return; }
    let stream: MediaStream | undefined;
    try {
      stream = source.captureStream(60);
      const captured = stream;
      const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      const current = new MediaRecorder(stream, mimeType ? { mimeType } : undefined); recorder = current;
      const chunks: Blob[] = [];
      current.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      current.onstop = () => {
        clearTimeout(recordingTimer); captured.getTracks().forEach(track => track.stop()); stopVideo.hidden = true;
        if (disposed) return;
        if (recordingLink.href) URL.revokeObjectURL(recordingLink.href);
        recordingLink.href = URL.createObjectURL(new Blob(chunks, { type: current.mimeType }));
        recordingLink.download = `madbike-${actualRide ? 'actual-ride' : 'environment-preview'}-${Date.now()}.${current.mimeType.includes('mp4') ? 'mp4' : 'webm'}`;
        recordingLink.hidden = false;
        recordingLink.click();
      };
      current.onerror = () => { status.textContent = 'Ошибка записи видео'; captured.getTracks().forEach(track => track.stop());
        clearTimeout(recordingTimer); stopVideo.hidden = true; };
      current.start(1000); stopVideo.hidden = false;
      recordingTimer = setTimeout(() => { if (current.state === 'recording') current.stop(); }, 120000);
      if (actualRide) close(); else { moving = true; button('motion').textContent = 'Движение окружения: вкл.'; }
    } catch (error) { stream?.getTracks().forEach(track => track.stop()); status.textContent = `Запись недоступна: ${String(error)}`; }
  }
  button('video-audit').onclick = () => record(canvas, false);
  button('video-game').onclick = () => record(options.gameCanvas, true);
  stopVideo.onclick = () => { if (recorder?.state === 'recording') recorder.stop(); };
  animation = requestAnimationFrame(animate);
  return () => { disposed = true; cancel = true; ++generation; cancelAnimationFrame(animation); clearTimeout(recordingTimer);
    if (recordingLink.href) URL.revokeObjectURL(recordingLink.href);
    if (recorder?.state === 'recording') recorder.stop(); root.remove(); };
}
