/* core.js — DOM-free sim for «Не догонишь, Богдан!» (UMD: node require + browser window.BogdanCore)
 *
 * Игрок — девушка (вектор в girl.js), догоняет Богдан (фотка-вырезка). Девушка бегает по полю,
 * собирает украшения; Богдан идёт напрямик, постепенно разгоняясь. Поймал → state='caught'.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BogdanCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var K = {
    GIRL_SPEED: 238,       // px/s
    GIRL_ACCEL: 15,        // 1/s, сглаживание скорости
    CHASER_GRACE: 0.85,    // сек стоит на старте
    CHASER_BASE: 78,       // px/s
    CHASER_RAMP: 5.0,      // px/s за секунду
    CHASER_CAP: 266,       // px/s
    CATCH_R: 34,           // дистанция поимки (центры)
    ITEM_R: 30,            // радиус подбора
    ITEM_MAX: 5,
    ITEM_EVERY: 0.95,      // сек между спавнами
    SPAWN_MIN_GIRL: 85,
    SPAWN_MIN_CHASER: 120,
    SPAWN_MIN_ITEM: 70,
    SPAWN_TRIES: 40,
    SHOUT_FIRST: 3.0,
    SHOUT_EVERY: 6.5,
    SHOUT_RANGE: 320,
    SHOUT_DUR: 2.3,
    COMBO_WINDOW: 3.0,     // сек между подборами, чтобы комбо не сгорело
    COMBO_BONUS: 0.10,     // +10% к очкам за каждый шаг комбо
    COMBO_MAX: 5,          // максимум шагов бонуса (×1.5)
    EDGE: 26
  };

  var ITEMS = [
    { kind: 'ring',     value: 10 },
    { kind: 'earring',  value: 15 },
    { kind: 'bracelet', value: 20 },
    { kind: 'necklace', value: 25 },
    { kind: 'diamond',  value: 40 },
    { kind: 'crown',    value: 60 }
  ];
  // веса спавна: кольца/серьги/браслеты чаще, корона редко
  var ITEM_WEIGHTS = [0.34, 0.25, 0.15, 0.14, 0.085, 0.035];

  var SHOUTS = [
    'Стой, грязнулька!',
    'Куда же ты, а?',
    'Щас догоню!',
    'Не убежишь!',
    'Далеко не уйдёшь!',
    'Обувь порвёшь!'
  ];
  var CATCH_LINE = 'Попалась, грязнулька!';

  function rngRange(rng, a, b) { return a + (b - a) * rng(); }

  function pickItem(rng) {
    var r = rng(), acc = 0;
    for (var i = 0; i < ITEMS.length; i++) {
      acc += ITEM_WEIGHTS[i];
      if (r <= acc) return ITEMS[i];
    }
    return ITEMS[ITEMS.length - 1];
  }

  function bounds(s) {
    var top = (s.safe.top || 0) + 86 + (s.headPad || 0);
    var bottom = s.h - (s.safe.bottom || 0) - 112;
    if (bottom < top + 140) bottom = top + 140;
    return { l: K.EDGE, r: Math.max(K.EDGE + 60, s.w - K.EDGE), t: top, b: Math.min(s.h - 60, bottom) };
  }

  function clampToBounds(s, p) {
    var b = bounds(s);
    p.x = Math.min(Math.max(p.x, b.l), b.r);
    p.y = Math.min(Math.max(p.y, b.t), b.b);
  }

  // ---- препятствия (клумбы/колонны): круги, детерминированы rng ----
  // сколько препятствий нужно полю: 4 на 390×844, больше — пропорционально площади мира
  function obstaclesNeed(s) {
    return Math.max(4, Math.round(s.w * s.h / (390 * 844) * 4));
  }

  // сколько украшений может лежать одновременно: 5 на 390×844, в большем мире — больше
  function itemMax(s) {
    return Math.max(K.ITEM_MAX, Math.round(K.ITEM_MAX * (s.w * s.h) / (390 * 844)));
  }

  function makeObstacles(s) {
    var b = bounds(s), out = [], need = obstaclesNeed(s);
    var kinds = ['bed', 'column', 'bed', 'column', 'bed'];
    for (var n = 0; n < 150 && out.length < need; n++) {
      var r = rngRange(s.rng, 26, 42);
      var x = rngRange(s.rng, b.l + r + 10, b.r - r - 10);
      var y = rngRange(s.rng, b.t + r + 10, b.b - r - 10);
      if (Math.hypot(x - s.girl.x, y - s.girl.y) < 95 + r) continue;
      if (Math.hypot(x - s.chaser.x, y - s.chaser.y) < 92 + r) continue;
      var ok = true;
      for (var i = 0; i < out.length; i++) {
        if (Math.hypot(x - out[i].x, y - out[i].y) < r + out[i].r + 36) { ok = false; break; }
      }
      if (!ok) continue;
      out.push({ x: x, y: y, r: r, kind: kinds[out.length % kinds.length] });
    }
    return out;
  }

  function pushOutObstacles(s, p, r) {
    var obs = s.obstacles;
    for (var i = 0; i < obs.length; i++) {
      var o = obs[i], dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy), min = o.r + r;
      if (d < min) {
        if (d < 1e-4) { dx = 1; dy = 0; d = 1; }
        p.x = o.x + dx / d * min;
        p.y = o.y + dy / d * min;
      }
    }
  }

  // двигает актора с учётом границ и препятствий; возвращает фактически пройденное
  function moveActor(s, p, dx, dy, r) {
    var ox = p.x, oy = p.y;
    p.x += dx; p.y += dy;
    pushOutObstacles(s, p, r);
    clampToBounds(s, p);
    return Math.hypot(p.x - ox, p.y - oy);
  }

  function chaserSpeed(s) {
    var t = Math.max(0, s.time - K.CHASER_GRACE);
    return Math.min(K.CHASER_CAP, K.CHASER_BASE + K.CHASER_RAMP * t);
  }

  function spawnItem(s, force) {
    if (!force && s.items.length >= itemMax(s)) return null;
    var b = bounds(s), try_ = K.SPAWN_TRIES;
    for (var n = 0; n < try_; n++) {
      var x = rngRange(s.rng, b.l + 14, b.r - 14);
      var y = rngRange(s.rng, b.t + 14, b.b - 14);
      if (Math.hypot(x - s.girl.x, y - s.girl.y) < K.SPAWN_MIN_GIRL) continue;
      if (Math.hypot(x - s.chaser.x, y - s.chaser.y) < K.SPAWN_MIN_CHASER) continue;
      var bad = false;
      for (var i = 0; i < s.items.length; i++) {
        if (Math.hypot(x - s.items[i].x, y - s.items[i].y) < K.SPAWN_MIN_ITEM) { bad = true; break; }
      }
      if (bad) continue;
      for (var j = 0; j < s.obstacles.length; j++) {
        if (Math.hypot(x - s.obstacles[j].x, y - s.obstacles[j].y) < s.obstacles[j].r + 22) { bad = true; break; }
      }
      if (bad) continue;
      var def = pickItem(s.rng);
      var it = { id: ++s.nextId, x: x, y: y, kind: def.kind, value: def.value, born: s.time, ph: s.rng() * 6.283 };
      s.items.push(it);
      return it;
    }
    return null;
  }

  function createSim(opts) {
    opts = opts || {};
    var s = {
      w: opts.w || 390,
      h: opts.h || 844,
      headPad: opts.headPad || 0,
      safe: { top: (opts.safe && opts.safe.top) || 0, bottom: (opts.safe && opts.safe.bottom) || 0 },
      rng: opts.rng || Math.random,
      time: 0,
      state: 'ready',          // ready | run | caught
      started: false,
      caughtAt: 0,
      catchLine: CATCH_LINE,
      nextId: 0,
      girl: { x: 0, y: 0, vx: 0, vy: 0, moving: 0, runT: 0 },
      chaser: { x: 0, y: 0, shoutUntil: 0, shoutText: '', shoutT0: 0 },
      items: [],
      obstacles: [],
      events: [],
      nextItemAt: 0,
      nextShoutAt: 0,
      count: 0,     // собрано украшений (штук)
      score: 0,     // суммарная стоимость
      combo: 0,     // текущее комбо (подряд быстро собранные)
      comboT: 0,    // время последнего подбора
      comboBest: 0  // лучшее комбо за забег
    };
    reset(s);
    return s;
  }

  function reset(s) {
    s.time = 0; s.state = 'ready'; s.started = false; s.caughtAt = 0;
    s.nextId = 0; s.nextItemAt = 0.5; s.nextShoutAt = K.SHOUT_FIRST;
    s.count = 0; s.score = 0; s.items = []; s.events = [];
    s.combo = 0; s.comboT = 0; s.comboBest = 0;
    s.girl.x = s.w / 2; s.girl.y = Math.round(s.h * 0.40);
    s.girl.vx = 0; s.girl.vy = 0; s.girl.moving = 0; s.girl.runT = 0;
    s.chaser.x = s.w / 2;
    // в большом мире Богдан стартует не «в конце мира», а на прежнем отрыве (~360 px ниже девушки)
    s.chaser.y = Math.min(Math.round(s.h * 0.82), s.girl.y + 360);
    s.chaser.shoutUntil = 0; s.chaser.shoutText = ''; s.chaser.shoutT0 = 0;
    s.obstacles = makeObstacles(s);
    // начальные украшения
    spawnItem(s, true); spawnItem(s, true);
  }

  function start(s) {
    if (s.state === 'ready') { s.state = 'run'; s.started = true; }
  }

  function pushEvent(s, ev) {
    ev.t = s.time;
    s.events.push(ev);
    if (s.events.length > 40) s.events.shift();
  }

  function step(s, dt, inp) {
    if (s.state !== 'run') return;
    dt = Math.min(Math.max(dt, 0), 0.05);
    if (dt <= 0) return;
    s.time += dt;

    // --- девушка ---
    var ix = (inp && inp.x) || 0, iy = (inp && inp.y) || 0;
    var m = Math.hypot(ix, iy);
    if (m > 1) { ix /= m; iy /= m; }
    var tx = ix * K.GIRL_SPEED, ty = iy * K.GIRL_SPEED;
    var k = 1 - Math.exp(-K.GIRL_ACCEL * dt);
    var g = s.girl;
    g.vx += (tx - g.vx) * k;
    g.vy += (ty - g.vy) * k;
    g.moving = Math.hypot(g.vx, g.vy) > 24 ? 1 : 0;
    if (g.moving) g.runT += dt;
    moveActor(s, g, g.vx * dt, g.vy * dt, 12);

    // --- Богдан ---
    var c = s.chaser;
    var dx = g.x - c.x, dy = g.y - c.y, dist = Math.hypot(dx, dy);
    if (s.time > K.CHASER_GRACE && dist > 0.001) {
      var sp = chaserSpeed(s);
      var ux = dx / dist, uy = dy / dist;
      var stepLen = sp * dt;
      var moved = moveActor(s, c, ux * stepLen, uy * stepLen, 16);
      // упёрся в препятствие почти лоб в лоб — обходим сбоку
      if (moved < stepLen * 0.45) {
        var side = (Math.sin(s.time * 7.3) >= 0) ? 1 : -1;
        var ax = -uy * side, ay = ux * side;
        moveActor(s, c, ax * stepLen, ay * stepLen, 16);
      }
    }

    // --- украшения ---
    if (s.time >= s.nextItemAt) {
      spawnItem(s, false);
      s.nextItemAt = s.time + K.ITEM_EVERY;
    }
    if (s.combo > 0 && s.time - s.comboT > K.COMBO_WINDOW) {
      s.combo = 0;
      s.comboT = 0;
    }
    for (var i = s.items.length - 1; i >= 0; i--) {
      var it = s.items[i];
      if (Math.hypot(it.x - g.x, it.y - g.y) <= K.ITEM_R) {
        s.items.splice(i, 1);
        if (s.combo > 0 && s.time - s.comboT <= K.COMBO_WINDOW) s.combo++;
        else s.combo = 1;
        s.comboT = s.time;
        if (s.combo > s.comboBest) s.comboBest = s.combo;
        var mult = 1 + K.COMBO_BONUS * Math.min(s.combo - 1, K.COMBO_MAX);
        var gain = Math.round(it.value * mult);
        s.count++;
        s.score += gain;
        pushEvent(s, { type: 'collect', x: it.x, y: it.y, value: it.value, kind: it.kind, combo: s.combo, gain: gain, bonus: gain - it.value });
      }
    }

    // --- крики Богдана ---
    if (s.time >= s.nextShoutAt && dist < K.SHOUT_RANGE) {
      var line = SHOUTS[Math.floor(s.rng() * SHOUTS.length) % SHOUTS.length];
      c.shoutText = line;
      c.shoutT0 = s.time;
      c.shoutUntil = s.time + K.SHOUT_DUR;
      s.nextShoutAt = s.time + K.SHOUT_EVERY + s.rng() * 1.5;
      pushEvent(s, { type: 'shout', text: line });
    }

    // --- поимка ---
    if (dist <= K.CATCH_R) {
      s.state = 'caught';
      s.caughtAt = s.time;
      c.shoutText = CATCH_LINE;
      c.shoutT0 = s.time;
      c.shoutUntil = s.time + 60;
      pushEvent(s, { type: 'caught', line: CATCH_LINE });
    }
  }

  // ---- бот для баланса/тестов: убегает и по пути собирает безопасные украшения ----
  function botInput(s) {
    var g = s.girl, c = s.chaser, b = bounds(s), obs = s.obstacles;
    var best = null, bestScore = -1e9;
    var N = 24, R = 110;
    for (var i = 0; i < N; i++) {
      var a = i / N * Math.PI * 2;
      var dx = Math.cos(a), dy = Math.sin(a);
      // прогноз: шагаем по направлению, упираясь в границы и препятствия
      var px = g.x, py = g.y;
      for (var k = 0; k < 4; k++) {
        px += dx * (R / 4); py += dy * (R / 4);
        for (var j = 0; j < obs.length; j++) {
          var ddx = px - obs[j].x, ddy = py - obs[j].y, dd = Math.hypot(ddx, ddy), mn = obs[j].r + 14;
          if (dd < mn) { if (dd < 1e-3) { ddx = 1; ddy = 0; dd = 1; } px = obs[j].x + ddx / dd * mn; py = obs[j].y + ddy / dd * mn; }
        }
        px = Math.min(Math.max(px, b.l), b.r);
        py = Math.min(Math.max(py, b.t), b.b);
      }
      var d = Math.hypot(px - c.x, py - c.y);
      var moved = Math.hypot(px - g.x, py - g.y);
      var wall = Math.min(px - b.l, b.r - px, py - b.t, b.b - py);
      var sc = d + 0.55 * Math.min(wall, 130) + 0.85 * moved;
      if (d < 170) sc -= 420;
      // не упираться в угол: там некуда бежать
      var corner = Math.min(
        Math.hypot(px - b.l, py - b.t), Math.hypot(px - b.r, py - b.t),
        Math.hypot(px - b.l, py - b.b), Math.hypot(px - b.r, py - b.b));
      if (corner < 110) sc -= (110 - corner) * 0.8;
      // инерция выбора: продолжать текущее направление, иначе бот дёргается на месте
      var vm = Math.hypot(g.vx, g.vy);
      if (vm > 20) sc += 70 * (dx * g.vx + dy * g.vy) / vm;
      for (var j2 = 0; j2 < obs.length; j2++) {
        if (Math.hypot(px - obs[j2].x, py - obs[j2].y) < obs[j2].r + 22) sc -= 40;
      }
      if (sc > bestScore) { bestScore = sc; best = { x: dx, y: dy }; }
    }
    // тянемся к ближайшему украшению, если оно не прямо в пасти у Богдана
    var near = null, nd = 1e9;
    for (var k2 = 0; k2 < s.items.length; k2++) {
      var it = s.items[k2];
      var dg = Math.hypot(it.x - g.x, it.y - g.y);
      var dc = Math.hypot(it.x - c.x, it.y - c.y);
      var gap = Math.hypot(g.x - c.x, g.y - c.y);
      if (dg < nd && dg < 170 && dc > gap + 25) { nd = dg; near = it; }
    }
    if (near) {
      var tx = near.x - g.x, ty = near.y - g.y, tl = Math.hypot(tx, ty) || 1;
      var bx = best.x * 0.45 + tx / tl * 0.55;
      var by = best.y * 0.45 + ty / tl * 0.55;
      var bl = Math.hypot(bx, by) || 1;
      best = { x: bx / bl, y: by / bl };
    }
    return best || { x: 0, y: 0 };
  }

  return {
    K: K, ITEMS: ITEMS, ITEM_WEIGHTS: ITEM_WEIGHTS, SHOUTS: SHOUTS, CATCH_LINE: CATCH_LINE,
    createSim: createSim, reset: reset, start: start, step: step,
    botInput: botInput, bounds: bounds, clampToBounds: clampToBounds,
    chaserSpeed: chaserSpeed, spawnItem: spawnItem,
    obstaclesNeed: obstaclesNeed, itemMax: itemMax
  };
});
