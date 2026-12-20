#!/usr/bin/env node
/* node tools/web_check.mjs [--out DIR] — автотест в headless Chrome (390×844, DPR 2):
 *   старт → жест джойстика → поимка → карточка → «Ещё раз» → сбор украшения → resize.
 * Поднимает свой статический сервер на случайном порту. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

function loadPlaywright() {
  const candidates = [
    'playwright-core',
    '/home/skam/.local/lib/node_modules/@playwright/cli/node_modules/playwright-core',
    path.join(path.dirname(fs.realpathSync(process.execPath)), '../lib/node_modules/@playwright/cli/node_modules/playwright-core')
  ];
  for (const c of candidates) {
    try { return require(c); } catch (e) {}
  }
  throw new Error('playwright-core не найден — установи @playwright/cli');
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404); res.end('not found'); return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port }));
  });
}

const args = process.argv.slice(2);
let OUT = path.join(os.tmpdir(), 'bogdan-webcheck');
const oi = args.indexOf('--out');
if (oi >= 0 && args[oi + 1]) OUT = args[oi + 1];
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
};

const { chromium } = loadPlaywright();
const { srv, port } = await startServer();
const browser = await chromium.launch({
  headless: true,
  executablePath: fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
  args: ['--no-sandbox', '--disable-gpu']
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const url = `http://127.0.0.1:${port}/index.html?nosw=1`;
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(700);

// 1. старт
let st = await page.evaluate(() => window.__state());
ok('start screen shown', st.mode === 'ready' && st.startShown === true, JSON.stringify({ mode: st.mode, startShown: st.startShown }));
ok('photo sprite loaded', st.spriteReady === true);
ok('viewport 390x844', st.w === 390 && st.h === 844, st.w + 'x' + st.h);
await page.screenshot({ path: path.join(OUT, '01-start.png') });

// 2. старт игры + жест джойстика одним evaluate
const gesture = await page.evaluate(async () => {
  document.getElementById('btn-start').click();
  await new Promise((r) => setTimeout(r, 250));
  const c = document.getElementById('game');
  const ev = (t, x, y) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch' }));
  const s0 = window.__state();
  ev('pointerdown', 200, 620);
  ev('pointermove', 130, 560);
  await new Promise((r) => setTimeout(r, 600));
  const s1 = window.__state();
  const jy = [];
  for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 60)); jy.push(window.__state().jy); }
  ev('pointermove', 200, 700);
  await new Promise((r) => setTimeout(r, 400));
  const s2 = window.__state();
  return { s0, s1, s2, jy };
});
// 02-run снимаем В ДВИЖЕНИИ (джойстик активен, девушка бежит), до pointerup
await page.screenshot({ path: path.join(OUT, '02-run.png') });
const gestureEnd = await page.evaluate(async () => {
  const c = document.getElementById('game');
  c.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 200, clientY: 700, pointerId: 7, pointerType: 'touch' }));
  await new Promise((r) => setTimeout(r, 420));
  return window.__state();
});
ok('start button starts the run', gesture.s0.mode === 'run' && gesture.s0.startShown === false, gesture.s0.mode);
ok('joystick drag moves the girl', Math.hypot(gesture.s1.girl.x - gesture.s0.girl.x, gesture.s1.girl.y - gesture.s0.girl.y) > 40,
  (gesture.s1.girl.x - gesture.s0.girl.x).toFixed(1) + ',' + (gesture.s1.girl.y - gesture.s0.girl.y).toFixed(1));
ok('girl run cycle is active', gesture.s1.girl.moving === 1);
ok('world is bigger than the screen', gesture.s1.world && gesture.s1.world.w > gesture.s1.w && gesture.s1.world.h > gesture.s1.h,
  JSON.stringify(gesture.s1.world));
ok('camera scrolls after the girl', gesture.s1.cam.x !== gesture.s0.cam.x || gesture.s1.cam.y !== gesture.s0.cam.y,
  JSON.stringify([gesture.s0.cam, gesture.s1.cam]));
ok('bust jiggle spring is alive', gesture.jy.some((v) => Math.abs(v) > 0.8), gesture.jy.map((v) => v.toFixed(2)).join(','));
ok('chaser starts moving after grace', Math.hypot(gesture.s2.chaser.x - gesture.s0.chaser.x, gesture.s2.chaser.y - gesture.s0.chaser.y) > 20,
  Math.hypot(gesture.s2.chaser.x - gesture.s0.chaser.x, gesture.s2.chaser.y - gesture.s0.chaser.y).toFixed(1));
ok('pointerup stops the girl input', gestureEnd.girl.moving === 0 || gestureEnd.mode === 'caught',
  JSON.stringify({ moving: gestureEnd.girl.moving, mode: gestureEnd.mode }));

// 3. сбор украшения + комбо подряд (телепорт на предмет)
const collect = await page.evaluate(async () => {
  const sim = window.__game.sim;
  const K = window.__game.Core.K;
  const before = { c: sim.count, s: sim.score };
  if (sim.state !== 'run') return { skip: true, state: sim.state };
  const it = sim.items[0];
  if (!it) return { skip: true };
  sim.girl.x = it.x; sim.girl.y = it.y;
  await new Promise((r) => setTimeout(r, 150));
  const combo1 = sim.combo;
  const exp1 = Math.round(it.value * (1 + K.COMBO_BONUS * Math.min(combo1 - 1, K.COMBO_MAX)));
  const after1 = { c: sim.count, s: sim.score };
  const before2 = { c: sim.count, s: sim.score };
  // второе украшение прямо под девушкой — подбираем в окне комбо
  sim.items.push({ id: ++sim.nextId, x: sim.girl.x, y: sim.girl.y, kind: 'necklace', value: 25, born: sim.time, ph: 0 });
  await new Promise((r) => setTimeout(r, 180));
  const combo2 = sim.combo;
  const exp2 = Math.round(25 * (1 + K.COMBO_BONUS * Math.min(combo2 - 1, K.COMBO_MAX)));
  const pill = document.getElementById('combo');
  return {
    skip: false, before, after1, value: it.value, kind: it.kind, combo1, exp1,
    before2, after2: { c: sim.count, s: sim.score }, combo2, exp2,
    pillOn: pill ? pill.classList.contains('on') : false,
    pillText: document.getElementById('combo-x') ? document.getElementById('combo-x').textContent : ''
  };
});
if (!collect.skip) {
  ok('jewelry pickup increments count', collect.after1.c === collect.before.c + 1, collect.after1.c + ' vs ' + collect.before.c);
  ok('jewelry pickup adds value (combo-aware)', collect.after1.s === collect.before.s + collect.exp1,
    collect.after1.s + ' vs ' + (collect.before.s + collect.exp1));
  ok('quick second pickup raises combo', collect.combo2 === collect.combo1 + 1 && collect.combo2 >= 2,
    collect.combo1 + ' -> ' + collect.combo2);
  ok('combo adds bonus score', collect.after2.s === collect.before2.s + collect.exp2 && collect.exp2 > 25,
    collect.after2.s + ' vs ' + (collect.before2.s + collect.exp2));
  ok('combo pill lights up in HUD', collect.pillOn === true && collect.pillText.includes(String(collect.combo2)),
    collect.pillOn + ' ' + collect.pillText);
} else {
  console.log('  (collect skipped: ' + JSON.stringify(collect) + ')');
}

// 3b. облачко с фразой не перекрывает девушку (в т.ч. когда Богдан вплотную)
const bubble = await page.evaluate(async () => {
  const sim = window.__game.sim;
  if (sim.state !== 'run') return { skip: true, state: sim.state };
  const ovOf = (st) => {
    const b = st.bubble;
    const gb = { x: st.girl.x - 26, y: st.girl.y - 156, w: 52, h: 164 };
    const ov = !!b && b.x < gb.x + gb.w && b.x + b.w > gb.x && b.y < gb.y + gb.h && b.y + b.h > gb.y;
    return { b, ov };
  };
  sim.girl.x = 195; sim.girl.y = 430; sim.girl.vx = 0; sim.girl.vy = 0;
  sim.chaser.x = 195; sim.chaser.y = 610;
  sim.chaser.shoutText = 'Щас догоню!';
  sim.chaser.shoutT0 = sim.time;
  sim.chaser.shoutUntil = sim.time + 5;
  await new Promise((r) => setTimeout(r, 160));
  const a = ovOf(window.__state());
  sim.chaser.x = 195; sim.chaser.y = 520;
  sim.chaser.shoutUntil = sim.time + 5;
  await new Promise((r) => setTimeout(r, 120));
  const b = ovOf(window.__state());
  return { skip: false, a, b, state: sim.state };
});
if (!bubble.skip) {
  ok('shout bubble is drawn', bubble.a.b !== null && bubble.b.b !== null, JSON.stringify(bubble.a.b));
  ok('bubble does not cover the girl', bubble.a.ov === false && bubble.b.ov === false,
    JSON.stringify({ a: bubble.a, b: bubble.b }));
} else {
  console.log('  (bubble skipped: ' + JSON.stringify(bubble) + ')');
}

// 4. поимка: ставим Богдана вплотную
const caught = await page.evaluate(async () => {
  const sim = window.__game.sim;
  sim.chaser.x = sim.girl.x; sim.chaser.y = sim.girl.y + 20;
  await new Promise((r) => setTimeout(r, 1200));
  return {
    state: window.__state(),
    simCaughtAt: sim.caughtAt, simCount: sim.count, simScore: sim.score,
    title: document.querySelector('#caught h2') ? document.querySelector('#caught h2').textContent.replace(/\s+/g, ' ').trim() : '',
    time: document.getElementById('c-time').textContent,
    count: document.getElementById('c-count').textContent,
    score: document.getElementById('c-score').textContent,
    best: document.getElementById('c-best').textContent.replace(/\s+/g, ' ').trim(),
    bestSub: document.getElementById('c-best-sub').textContent,
    shareHidden: document.getElementById('btn-share').hidden,
    line: sim.chaser.shoutText
  };
});
ok('caught by Bogdan', caught.state.mode === 'caught' && caught.state.caughtShown === true, JSON.stringify({ mode: caught.state.mode, shown: caught.state.caughtShown }));
ok('catch line is «Попалась, грязнулька!»', caught.line === 'Попалась, грязнулька!' && caught.title.includes('ПОПАЛАСЬ') && caught.title.includes('ГРЯЗНУЛЬКА'),
  caught.line + ' / ' + caught.title);
ok('caught card shows stats', /\d:\d\d/.test(caught.time) && caught.count !== '' && caught.score !== '', JSON.stringify([caught.time, caught.count, caught.score]));
{
  const sec = Math.max(0, Math.floor(caught.simCaughtAt));
  const expTime = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  ok('card numbers settled to real stats', caught.time === expTime && caught.count === String(caught.simCount) && caught.score === String(caught.simScore),
    JSON.stringify({ shown: [caught.time, caught.count, caught.score], real: [expTime, caught.simCount, caught.simScore] }));
}
ok('record badge is shown (первый забег или новый рекорд)', /Новый рекорд!|Первый забег!/.test(caught.best), caught.best);
ok('share button is available', caught.shareHidden === false);
await page.screenshot({ path: path.join(OUT, '03-caught.png') });

// 5. «Ещё раз»
const again = await page.evaluate(async () => {
  document.getElementById('btn-again').click();
  await new Promise((r) => setTimeout(r, 250));
  const s = window.__state();
  return { mode: s.mode, caughtShown: s.caughtShown, count: s.count, score: s.score, time: s.time, combo: s.combo };
});
ok('«Ещё раз» restarts clean', again.mode === 'run' && again.caughtShown === false && again.count === 0 && again.score === 0 && again.time < 1,
  JSON.stringify(again));
ok('combo resets on restart', again.combo === 0, again.combo);

// 6. resize (как на iPhone: событие без смены размера)
const rz = await page.evaluate(async () => {
  window.dispatchEvent(new Event('resize'));
  await new Promise((r) => setTimeout(r, 450));
  const s = window.__state();
  const c = document.getElementById('game');
  const cx = c.getContext('2d');
  const d = cx.getImageData(Math.round(195 * devicePixelRatio), Math.round(420 * devicePixelRatio), 1, 1).data;
  return { w: s.w, h: s.h, mode: s.mode, px: [d[0], d[1], d[2]], err: !!document.getElementById('__errbar') };
});
ok('after resize world is still drawn', rz.px[0] + rz.px[1] + rz.px[2] > 60, JSON.stringify(rz.px));
ok('no in-page error overlay', rz.err === false);

// 7. после перезагрузки личный рекорд виден на старте
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(500);
const rec = await page.evaluate(() => {
  const el = document.getElementById('start-best');
  return { hidden: el ? el.hidden : null, text: el ? el.textContent : '', best: localStorage.getItem('bogdan-best'), score: localStorage.getItem('bogdan-best-score') };
});
ok('start screen shows personal record', rec.hidden === false && rec.text.includes('Личный рекорд') && parseFloat(rec.best) > 0,
  JSON.stringify(rec));

ok('no console/page errors', errors.length === 0, errors.join(' | ').slice(0, 300));

await browser.close();
srv.close();
console.log('\n==== ' + pass + ' passed, ' + fail + ' failed ====');
console.log('shots: ' + OUT);
process.exit(fail ? 1 : 0);
