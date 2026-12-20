#!/usr/bin/env node
/* node tools/test_core.js — тесты правил + прогон бота (баланс) */
'use strict';
const Core = require('../src/core.js');

function lcg(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

function run(seed, bot, w = 390, h = 844, maxT = 300) {
  const sim = Core.createSim({ w, h, rng: lcg(seed) });
  Core.start(sim);
  const dt = 1 / 60;
  while (sim.state === 'run' && sim.time < maxT) {
    const inp = bot ? Core.botInput(sim) : { x: 0, y: 0 };
    Core.step(sim, dt, inp);
  }
  return { t: sim.time, count: sim.count, score: sim.score, state: sim.state, items: sim.items.length, sim };
}

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

// --- базовые правила ---
{
  const sim = Core.createSim({ w: 390, h: 844, rng: lcg(1) });
  ok('sim starts ready', sim.state === 'ready');
  ok('start switches to run', (Core.start(sim), sim.state === 'run'));
  ok('items spawned initially', sim.items.length >= 1, sim.items.length);
  const b = Core.bounds(sim);
  ok('girl inside bounds', sim.girl.x >= b.l && sim.girl.x <= b.r && sim.girl.y >= b.t && sim.girl.y <= b.b);
  ok('bounds leave HUD space', b.t >= 80 && b.b <= sim.h - 100, JSON.stringify(b));
}

// --- Богдан стоит до grace, потом идёт и разгоняется ---
{
  const sim = Core.createSim({ w: 390, h: 844, rng: lcg(2) });
  Core.start(sim);
  const x0 = sim.chaser.x, y0 = sim.chaser.y;
  for (let i = 0; i < 30; i++) Core.step(sim, 1 / 60, { x: 0, y: 0 });   // 0.5 s < grace
  ok('chaser idle during grace', Math.hypot(sim.chaser.x - x0, sim.chaser.y - y0) < 1);
  const s1 = Core.chaserSpeed(sim);
  for (let i = 0; i < 240; i++) Core.step(sim, 1 / 60, { x: 0, y: 0 });  // +4 s
  const s2 = Core.chaserSpeed(sim);
  ok('chaser speed ramps', s2 > s1 + 10, s1.toFixed(1) + ' -> ' + s2.toFixed(1));
  sim.time = 100;
  ok('chaser speed capped', Core.chaserSpeed(sim) === Core.K.CHASER_CAP);
  ok('cap faster than girl', Core.K.CHASER_CAP > Core.K.GIRL_SPEED);
}

// --- девушка реально бежит от ввода и упирается в границы ---
{
  const sim = Core.createSim({ w: 390, h: 844, rng: lcg(3) });
  Core.start(sim);
  const x0 = sim.girl.x;
  for (let i = 0; i < 60; i++) Core.step(sim, 1 / 60, { x: 1, y: 0 });
  ok('input moves girl', sim.girl.x > x0 + 100, (sim.girl.x - x0).toFixed(1));
  for (let i = 0; i < 400; i++) Core.step(sim, 1 / 60, { x: 1, y: 0 });
  const b = Core.bounds(sim);
  ok('girl clamped to right bound', sim.girl.x <= b.r + 0.01 && sim.girl.x > b.r - 1);
  ok('girl does not leave field top/bottom', sim.girl.y >= b.t - 1 && sim.girl.y <= b.b + 1);
}

// --- препятствия: девушка внутрь круга не входит ---
{
  const sim = Core.createSim({ w: 390, h: 844, rng: lcg(4) });
  Core.start(sim);
  ok('obstacles generated', sim.obstacles.length >= 3, sim.obstacles.length);
  const o = sim.obstacles[0];
  sim.girl.x = o.x + o.r + 30; sim.girl.y = o.y;
  sim.chaser.x = 20; sim.chaser.y = 20;
  for (let i = 0; i < 120; i++) Core.step(sim, 1 / 60, { x: -1, y: 0 });
  const d = Math.hypot(sim.girl.x - o.x, sim.girl.y - o.y);
  ok('girl slides around obstacle (not inside)', d >= o.r + 11.5, d.toFixed(1) + ' vs r=' + o.r);
}

// --- подбор украшений и лимит спавна ---
{
  const sim = Core.createSim({ w: 390, h: 844, rng: lcg(5) });
  // убрать препятствия и Богдана подальше
  sim.obstacles = []; sim.chaser.x = 20; sim.chaser.y = 830; sim.chaser.y = sim.h - 60;
  const it = Core.spawnItem(sim, true) || sim.items[0];
  it.x = sim.girl.x; it.y = sim.girl.y;
  const before = { c: sim.count, s: sim.score, n: sim.items.length };
  Core.start(sim);
  Core.step(sim, 1 / 60, { x: 0, y: 0 });
  ok('collect increments count', sim.count === before.c + 1);
  ok('collect increments score by value', sim.score === before.s + it.value, sim.score + ' vs ' + (before.s + it.value));
  ok('collected item removed', sim.items.length === before.n - 1);
  const coll = sim.events.filter(e => e.type === 'collect');
  ok('collect event pushed', coll.length === 1 && coll[0].value === it.value);
  // лимит
  for (let i = 0; i < 200; i++) Core.spawnItem(sim, false);
  ok('item count capped', sim.items.length <= Core.K.ITEM_MAX, sim.items.length);
  // дистанции спавна
  const it2 = Core.spawnItem(sim, true);
  if (it2) {
    ok('spawn item not on chaser', Math.hypot(it2.x - sim.chaser.x, it2.y - sim.chaser.y) >= Core.K.SPAWN_MIN_CHASER - 0.01);
  } else {
    // поле могло быть забито под завязку — это тоже валидное поведение
    ok('spawn item not on chaser (no free spot)', sim.items.length >= Core.K.ITEM_MAX);
  }
}

// --- поимка ---
{
  const sim = Core.createSim({ w: 390, h: 844, rng: lcg(6) });
  Core.start(sim);
  sim.girl.x = 200; sim.girl.y = 300; sim.chaser.x = 210; sim.chaser.y = 300 + 20;
  Core.step(sim, 1 / 60, { x: 0, y: 0 });
  ok('caught within CATCH_R', sim.state === 'caught' && sim.caughtAt > 0);
  ok('catch line is the joke', sim.chaser.shoutText === 'Попалась, грязнулька!', sim.chaser.shoutText);
  const ev = sim.events.filter(e => e.type === 'caught');
  ok('caught event pushed with line', ev.length === 1 && ev[0].line === 'Попалась, грязнулька!');
  const t = sim.time;
  Core.step(sim, 1 / 60, { x: 1, y: 0 });
  ok('sim frozen after caught', sim.time === t);
}

// --- баланс: стоять = быстро поймали, бот убегает заметно дольше ---
{
  const idle = [1, 2, 3, 4].map(sd => run(sd, false));
  const idleAvg = idle.reduce((a, r) => a + r.t, 0) / idle.length;
  ok('idle girl caught in 3..12 s', idleAvg > 3 && idleAvg < 12, idleAvg.toFixed(2));

  const bots = [11, 22, 33, 44, 55, 66].map(sd => run(sd, true));
  const avg = bots.reduce((a, r) => a + r.t, 0) / bots.length;
  const min = Math.min(...bots.map(r => r.t));
  const max = Math.max(...bots.map(r => r.t));
  console.log('  bot times: ' + bots.map(r => r.t.toFixed(1)).join(', ') + ' s | avg ' + avg.toFixed(1) +
              ' | items ' + bots.map(r => r.count).join(',') + ' | score ' + bots.map(r => r.score).join(','));
  ok('all bot runs end caught', bots.every(r => r.state === 'caught'));
  ok('bot survives > 2.5x idle', avg > idleAvg * 2.5, avg.toFixed(1) + ' vs ' + idleAvg.toFixed(1));
  ok('bot avg survival 15..120 s', avg > 15 && avg < 120, avg.toFixed(1));
  ok('bot min survival > 8 s', min > 8, min.toFixed(1));
  ok('bot collects jewelry', bots.every(r => r.count >= 1), bots.map(r => r.count).join(','));
  ok('bot score grows', bots.some(r => r.score >= 40));
  ok('spread is not degenerate', max - min > 2, max.toFixed(1) + ' - ' + min.toFixed(1));
}

// --- новые украшения: браслет и корона ---
{
  const kinds = Core.ITEMS.map(i => i.kind);
  const val = Object.fromEntries(Core.ITEMS.map(i => [i.kind, i.value]));
  ok('bracelet and crown are in ITEMS', kinds.includes('bracelet') && kinds.includes('crown'), kinds.join(','));
  ok('bracelet worth 20, crown worth 60', val.bracelet === 20 && val.crown === 60, JSON.stringify(val));
  ok('all jewelry values are distinct', new Set(Object.values(val)).size === Core.ITEMS.length, JSON.stringify(val));
  // веса суммарно 1
  const totalW = Core.ITEM_WEIGHTS.reduce((a, b) => a + b, 0);
  ok('item weights sum to 1', Math.abs(totalW - 1) < 1e-6, totalW.toFixed(4));
  // все виды выпадают
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const sim = Core.createSim({ w: 390, h: 844, rng: lcg(1000 + i) });
    sim.obstacles = [];
    const it = Core.spawnItem(sim, true);
    if (it) seen.add(it.kind);
  }
  ok('every jewelry kind can spawn', Core.ITEMS.every(i => seen.has(i.kind)), [...seen].join(','));
}

// --- комбо за быстрые подборы подряд ---
{
  const sim = Core.createSim({ w: 390, h: 844, rng: lcg(21) });
  sim.obstacles = [];
  sim.chaser.x = 30; sim.chaser.y = 800;
  sim.items = [];
  sim.nextItemAt = 999;   // не спавним новые сами
  Core.start(sim);
  function putAtGirl() {
    const it = { id: ++sim.nextId, x: sim.girl.x, y: sim.girl.y, kind: 'ring', value: 10, born: sim.time, ph: 0 };
    sim.items.push(it);
    return it;
  }
  putAtGirl();
  Core.step(sim, 1 / 60, { x: 0, y: 0 });
  ok('first pickup sets combo=1, no bonus', sim.combo === 1 && sim.score === 10, 'combo ' + sim.combo + ' score ' + sim.score);

  putAtGirl();
  Core.step(sim, 1 / 60, { x: 0, y: 0 });
  ok('second quick pickup combo=2', sim.combo === 2, sim.combo);
  ok('combo multiplies score by 1.1 (10 -> 11)', sim.score === 21, sim.score);
  const last = sim.events.filter(e => e.type === 'collect').pop();
  ok('collect event carries combo and gain', last.combo === 2 && last.gain === 11 && last.bonus === 1, JSON.stringify(last));

  // ещё три подряд → комбо 5, бонус растёт до ×1.4
  for (let k = 0; k < 3; k++) { putAtGirl(); Core.step(sim, 1 / 60, { x: 0, y: 0 }); }
  ok('combo grows to 5 in a row', sim.combo === 5 && sim.comboBest === 5, sim.combo + '/' + sim.comboBest);
  ok('combo score added 10+11+12+13+14', sim.score === 60, sim.score);

  // окно комбо истекло — следующий подбор снова ×1
  sim.time += Core.K.COMBO_WINDOW + 0.2;
  Core.step(sim, 1 / 60, { x: 0, y: 0 });
  ok('combo expires after window', sim.combo === 0, sim.combo);
  putAtGirl();
  Core.step(sim, 1 / 60, { x: 0, y: 0 });
  ok('after expiry pickup gives base value again', sim.score === 70 && sim.combo === 1, sim.score + ' combo ' + sim.combo);
  ok('comboBest remembers the streak', sim.comboBest === 5, sim.comboBest);
}

// --- девушка: пружина груди симметрична и не улетает ---
{
  const Girl = require('../src/girl.js');
  const rig = Girl.createRig();
  let mn = 1e9, mx = -1e9;
  for (let i = 0; i < 360; i++) {
    Girl.updateRig(rig, 1 / 60, true, i / 60, 238);
    if (i > 60) { mn = Math.min(mn, rig.jy); mx = Math.max(mx, rig.jy); }
  }
  ok('bust spring swings both ways (min < -0.5)', mn < -0.5, mn.toFixed(2));
  ok('bust spring bounces down (max > 2.5)', mx > 2.5, mx.toFixed(2));
  ok('bust spring stays clamped', Math.abs(rig.jy) <= 9.001, rig.jy.toFixed(2));
  // в покое пружина успокаивается
  for (let i = 0; i < 300; i++) Girl.updateRig(rig, 1 / 60, false, 0, 0);
  ok('bust spring settles when idle', Math.abs(rig.jy) < 1.2, rig.jy.toFixed(2));
}

// --- resize: пересчёт границ не ломает акторов ---
{
  const sim = Core.createSim({ w: 390, h: 844, rng: lcg(7), safe: { top: 47, bottom: 34 } });
  Core.start(sim);
  ok('safe insets shrink play area', Core.bounds(sim).t >= 86 + 47 - 1 && Core.bounds(sim).b <= 844 - 112 - 34 + 1);
  const b = Core.bounds(sim);
  ok('bounds sane with insets', b.b > b.t + 200, JSON.stringify(b));
}

// --- большой мир: масштабирование препятствий/украшений и старт Богдана ---
{
  const big = Core.createSim({ w: 624, h: 1350, rng: lcg(31), headPad: 158 });
  ok('big world generates more obstacles', big.obstacles.length >= 8, big.obstacles.length);
  ok('small world keeps 4 obstacles', Core.createSim({ w: 390, h: 844, rng: lcg(32) }).obstacles.length === 4);
  ok('big world item cap scales with area', Core.itemMax(big) > Core.K.ITEM_MAX, Core.itemMax(big));
  ok('chaser starts ~360 px below girl in big world', Math.abs((big.chaser.y - big.girl.y) - 360) < 1,
    (big.chaser.y - big.girl.y).toFixed(1));
  ok('girl starts mid-world horizontally', Math.abs(big.girl.x - big.w / 2) < 1, big.girl.x);
  const bb = Core.bounds(big);
  ok('big world bounds span the world', bb.b - bb.t > 900 && bb.r - bb.l > 500, JSON.stringify(bb));
}

console.log('\n==== ' + pass + ' passed, ' + fail + ' failed ====');
process.exit(fail ? 1 : 0);
