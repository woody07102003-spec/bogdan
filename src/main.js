/* main.js — оболочка игры: canvas, сцена, ввод, HUD, оверлеи, цикл. */
(function () {
  'use strict';

  // ---------- видимая ошибка (на телефоне нет консоли) ----------
  function showErr(msg) {
    var bar = document.getElementById('__errbar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = '__errbar';
      document.body.appendChild(bar);
    }
    bar.textContent = (bar.textContent ? bar.textContent + '\n' : '') + msg;
  }
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && t.tagName) { showErr('resource: ' + (t.src || t.href || t.tagName)); return; }
    showErr((e.message || 'error') + '\n' + (e.filename || '') + ':' + e.lineno + ':' + e.colno +
      (e.error && e.error.stack ? '\n' + String(e.error.stack).split('\n').slice(0, 3).join('\n') : ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    showErr('rejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason));
  });

  var Core = window.BogdanCore;
  var G = window.GirlDraw;
  var K = Core.K;

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var W = 390, H = 844, DPR = 1;
  var safe = { top: 0, bottom: 0 };

  var GIRL_S = 1.02;         // масштаб спрайта девушки (~151 px)
  var BOGDAN_H = 162;        // высота фотки Богдана на экране
  var HEAD_PAD = 158;        // место над ногами девушки (чтобы голова не лезла под HUD)

  var sim = null;
  var rig = G.createRig();
  var particles = [], popups = [];
  var shake = 0;

  var photo = new Image();
  var spriteReady = false;
  photo.onload = function () { spriteReady = true; };
  photo.src = 'assets/bogdan-photo.png';

  // ---------- сцена: лепестки (детерминированно) ----------
  var petals = [];
  function lcg(seed) {
    var a = seed >>> 0;
    return function () { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  }
  function buildDecor() {
    var r = lcg(20261220);
    petals = [];
    for (var i = 0; i < 34; i++) {
      petals.push({
        fx: r(), fy: r(),
        r: 1.6 + r() * 2.2,
        rot: r() * 6.28,
        col: r() < 0.55 ? 'rgba(226, 58, 94, 0.14)' : (r() < 0.5 ? 'rgba(240, 189, 69, 0.20)' : 'rgba(150, 190, 130, 0.24)')
      });
    }
  }
  buildDecor();

  // ---------- размер / safe-area ----------
  function readSafe() {
    var el = document.getElementById('safe-probe');
    if (!el) return { top: 0, bottom: 0 };
    var cs = getComputedStyle(el);
    return { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
  }
  function resize() {
    W = Math.max(300, canvas.clientWidth || window.innerWidth);
    H = Math.max(480, canvas.clientHeight || window.innerHeight);
    DPR = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    safe = readSafe();
    if (sim) {
      sim.w = W; sim.h = H; sim.safe = safe;
      Core.clampToBounds(sim, sim.girl);
      Core.clampToBounds(sim, sim.chaser);
    }
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });

  // ---------- хелперы рисования ----------
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function star(x, y, r, col, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = col;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4;
      var rad = (i % 2 === 0) ? r : r * 0.32;
      var px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ---------- фон ----------
  function drawBackground(t) {
    // базовая тёплая бумага
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f9f2e9');
    g.addColorStop(0.5, '#f6ede2');
    g.addColorStop(1, '#f1e5d7');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // плитка площади
    ctx.save();
    ctx.strokeStyle = 'rgba(150, 115, 85, 0.10)';
    ctx.lineWidth = 1;
    var tile = 74;
    ctx.beginPath();
    for (var x = -tile; x < W + tile; x += tile) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    var row = 0;
    for (var y = -tile; y < H + tile; y += tile) {
      ctx.moveTo(0, y); ctx.lineTo(W, y);
      row++;
    }
    ctx.stroke();
    // ромбики в узлах «через клетку»
    ctx.strokeStyle = 'rgba(150, 115, 85, 0.075)';
    ctx.beginPath();
    for (var yy = 0; yy < H + tile; yy += tile) {
      for (var xx = ((Math.floor(yy / tile) % 2) ? tile / 2 : 0); xx < W + tile; xx += tile) {
        ctx.moveTo(xx, yy + tile / 2 - 8);
        ctx.lineTo(xx + 8, yy + tile / 2);
        ctx.lineTo(xx, yy + tile / 2 + 8);
        ctx.lineTo(xx - 8, yy + tile / 2);
        ctx.closePath();
      }
    }
    ctx.stroke();
    ctx.restore();

    // тёплый свет сверху-слева
    var lg = ctx.createRadialGradient(W * 0.2, H * 0.12, 10, W * 0.3, H * 0.25, Math.max(W, H) * 0.9);
    lg.addColorStop(0, 'rgba(255, 250, 238, 0.75)');
    lg.addColorStop(1, 'rgba(255, 250, 238, 0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, W, H);

    // лепестки
    for (var i = 0; i < petals.length; i++) {
      var p = petals[i];
      ctx.save();
      ctx.translate(p.fx * W, p.fy * H);
      ctx.rotate(p.rot + Math.sin(t * 0.4 + i) * 0.2);
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r * 1.5, p.r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // винье́тка
    var vg = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.85);
    vg.addColorStop(0, 'rgba(120, 85, 55, 0)');
    vg.addColorStop(1, 'rgba(120, 85, 55, 0.13)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  // ---------- препятствия ----------
  function drawObstacles(t) {
    var obs = sim.obstacles;
    for (var i = 0; i < obs.length; i++) {
      var o = obs[i];
      // тень
      ctx.fillStyle = 'rgba(110, 75, 45, 0.16)';
      ctx.beginPath();
      ctx.ellipse(o.x + 4, o.y + 7, o.r * 1.02, o.r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      if (o.kind === 'bed') {
        // клумба
        ctx.fillStyle = '#b9c9a8';
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.2832); ctx.fill();
        var gg = ctx.createRadialGradient(o.x - o.r * 0.3, o.y - o.r * 0.35, 2, o.x, o.y, o.r);
        gg.addColorStop(0, '#dceacb');
        gg.addColorStop(1, '#c3d4b1');
        ctx.fillStyle = gg;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r - 4, 0, 6.2832); ctx.fill();
        // цветочки
        var cols = ['#ffffff', '#ffd166', '#f591ae', '#ffffff', '#ffd166'];
        for (var k = 0; k < 5; k++) {
          var a = k * 1.2566 + i * 0.7;
          var rr2 = o.r * 0.52;
          var fx = o.x + Math.cos(a) * rr2, fy = o.y + Math.sin(a) * rr2;
          var fr = 3 + ((k + i) % 3);
          ctx.fillStyle = cols[(k + i) % cols.length];
          for (var p = 0; p < 5; p++) {
            var pa = p * 1.2566;
            ctx.beginPath();
            ctx.arc(fx + Math.cos(pa) * fr * 0.82, fy + Math.sin(pa) * fr * 0.82, fr * 0.62, 0, 6.2832);
            ctx.fill();
          }
          ctx.fillStyle = '#e8a52e';
          ctx.beginPath(); ctx.arc(fx, fy, fr * 0.5, 0, 6.2832); ctx.fill();
        }
      } else {
        // колонна/подиум
        ctx.fillStyle = '#e2d2bf';
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.2832); ctx.fill();
        ctx.strokeStyle = '#d2b071';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r - 2.5, 0, 6.2832); ctx.stroke();
        var cg = ctx.createRadialGradient(o.x - o.r * 0.32, o.y - o.r * 0.36, 2, o.x, o.y, o.r * 0.8);
        cg.addColorStop(0, '#fff8ee');
        cg.addColorStop(1, '#efe3d2');
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 0.62, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#d2b071';
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 0.16, 0, 6.2832); ctx.fill();
      }
    }
  }

  // ---------- украшения ----------
  function drawItem(it, t) {
    var bob = Math.sin(t * 3.1 + it.ph) * 3.2;
    var x = it.x, y = it.y + bob;
    ctx.save();
    ctx.translate(x, y);

    // мягкое сияние
    var gl = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    gl.addColorStop(0, 'rgba(255, 226, 150, 0.55)');
    gl.addColorStop(1, 'rgba(255, 226, 150, 0)');
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(0, 0, 26, 0, 6.2832); ctx.fill();

    // тень-подложка
    ctx.fillStyle = 'rgba(110, 75, 45, 0.18)';
    ctx.beginPath(); ctx.ellipse(0, 17 - bob * 0.6, 10, 3.4, 0, 0, 6.2832); ctx.fill();

    var kind = it.kind;
    if (kind === 'ring') {
      ctx.strokeStyle = '#e9b23c';
      ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(0, 2.5, 7.6, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 238, 176, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(0, 2.5, 7.6, Math.PI * 1.05, Math.PI * 1.55); ctx.stroke();
      // бриллиант
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -12); ctx.lineTo(5.2, -6.4); ctx.lineTo(0, -1.4); ctx.lineTo(-5.2, -6.4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#bfe8ff';
      ctx.beginPath();
      ctx.moveTo(0, -12); ctx.lineTo(5.2, -6.4); ctx.lineTo(0, -5.2);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#f0bd45'; ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-5.2, -6.4); ctx.lineTo(5.2, -6.4);
      ctx.stroke();
    } else if (kind === 'earring') {
      ctx.strokeStyle = '#e9b23c';
      ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.arc(0, -3.5, 6.4, 0, 6.2832); ctx.stroke();
      var pg = ctx.createRadialGradient(-1.6, 4.6, 0.5, 0, 6.4, 5.6);
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(1, '#d9d2cc');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(0, 6.6, 5.2, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(-1.6, 4.8, 1.5, 0, 6.2832); ctx.fill();
    } else if (kind === 'necklace') {
      ctx.strokeStyle = '#e9b23c';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, -8);
      ctx.quadraticCurveTo(-9, 4, 0, 9);
      ctx.quadraticCurveTo(9, 4, 10, -8);
      ctx.stroke();
      // бусины на концах
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(-10, -8, 2.2, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.arc(10, -8, 2.2, 0, 6.2832); ctx.fill();
      // подвеска — сердечко
      ctx.fillStyle = '#e23a5e';
      ctx.beginPath();
      ctx.moveTo(0, 12.5);
      ctx.bezierCurveTo(-7, 6.5, -4.6, 1.6, 0, 5.0);
      ctx.bezierCurveTo(4.6, 1.6, 7, 6.5, 0, 12.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.ellipse(-2.1, 5.2, 1.3, 0.9, -0.6, 0, 6.2832); ctx.fill();
    } else {
      // diamond
      var dg = ctx.createLinearGradient(0, -12, 0, 13);
      dg.addColorStop(0, '#ffffff');
      dg.addColorStop(0.5, '#d7f0ff');
      dg.addColorStop(1, '#9fd2ee');
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.moveTo(0, -12); ctx.lineTo(9.5, -2.5); ctx.lineTo(0, 13); ctx.lineTo(-9.5, -2.5);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-9.5, -2.5); ctx.lineTo(9.5, -2.5);
      ctx.moveTo(-4.6, -2.5); ctx.lineTo(0, -12); ctx.lineTo(4.6, -2.5);
      ctx.moveTo(-4.6, -2.5); ctx.lineTo(0, 13); ctx.lineTo(4.6, -2.5);
      ctx.stroke();
      ctx.strokeStyle = '#f0bd45';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -12); ctx.lineTo(9.5, -2.5); ctx.lineTo(0, 13); ctx.lineTo(-9.5, -2.5);
      ctx.closePath(); ctx.stroke();
    }

    // искра
    var tw = 0.55 + 0.45 * Math.sin(t * 5.2 + it.ph * 2);
    star(7.5, -10.5, 4.6, '#fff4c8', tw);
    ctx.restore();
  }

  // ---------- Богдан (фотка-вырезка) ----------
  function drawBogdan(t, moved) {
    var c = sim.chaser;
    var hgt = BOGDAN_H;
    var w = spriteReady ? hgt * photo.naturalWidth / photo.naturalHeight : 60;
    var speedK = Math.min(1, Core.chaserSpeed(sim) / K.CHASER_CAP);

    // тень в два слоя
    ctx.fillStyle = 'rgba(110, 75, 45, 0.20)';
    ctx.beginPath(); ctx.ellipse(c.x, c.y + 4, 26, 9, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(90, 60, 40, 0.16)';
    ctx.beginPath(); ctx.ellipse(c.x, c.y + 4, 14, 5, 0, 0, 6.2832); ctx.fill();

    var wob = moved ? Math.sin(t * 11) * (0.045 + 0.02 * speedK) : Math.sin(t * 2.6) * 0.012;
    var sq = moved ? 0.028 * Math.sin(t * 22) : 0;
    var hop = moved ? Math.abs(Math.sin(t * 11)) * (2 + 3 * speedK) : 0;
    ctx.save();
    ctx.translate(c.x, c.y + 6);
    ctx.rotate(wob);
    ctx.scale(1 + sq, 1 - sq);
    if (spriteReady) {
      ctx.drawImage(photo, -w / 2, -hgt - hop, w, hgt);
    } else {
      ctx.fillStyle = '#2b2320';
      rr(-w / 2, -hgt - hop, w, hgt, 12); ctx.fill();
    }
    ctx.restore();
  }

  // облачко с фразой над головой
  function drawBubble(text, cx, cy, alpha) {
    if (!text || alpha <= 0) return;
    var fs = 15;
    ctx.save();
    ctx.font = '800 ' + fs + 'px -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
    var tw = ctx.measureText(text).width;
    var bwc = Math.min(W - 16, tw + 26), bhc = 36;
    var bx = Math.max(8, Math.min(W - bwc - 8, cx - bwc / 2));
    var by = cy - bhc;
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(90, 50, 30, 0.28)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#fffdf9';
    rr(bx, by, bwc, bhc, 13);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    // хвостик
    var tailX = Math.max(bx + 16, Math.min(bx + bwc - 16, cx));
    ctx.beginPath();
    ctx.moveTo(tailX - 8, by + bhc - 1);
    ctx.lineTo(tailX + 2, by + bhc + 10);
    ctx.lineTo(tailX + 8, by + bhc - 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2c1e19';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + bwc / 2, by + bhc / 2 + 0.5);
    ctx.restore();
  }

  // ---------- частицы и всплывашки ----------
  function updateFx(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += 240 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (var j = popups.length - 1; j >= 0; j--) {
      var q = popups[j];
      q.life -= dt;
      if (q.life <= 0) { popups.splice(j, 1); continue; }
      q.y -= 34 * dt;
    }
  }
  function drawFx() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var a = Math.max(0, p.life / p.max);
      ctx.save();
      ctx.globalAlpha = a;
      if (p.star) star(p.x, p.y, p.r, p.col, a);
      else { ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); }
      ctx.restore();
    }
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '800 17px -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
    for (var j = 0; j < popups.length; j++) {
      var q = popups[j];
      ctx.globalAlpha = Math.max(0, Math.min(1, q.life / 0.35));
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(q.text, q.x + 1, q.y + 1);
      ctx.fillStyle = '#c98a12';
      ctx.fillText(q.text, q.x, q.y);
    }
    ctx.restore();
  }
  function burst(x, y, n, col) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.2832;
      var sp = 60 + Math.random() * 150;
      particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 70,
        r: 2.2 + Math.random() * 2.8,
        life: 0.5 + Math.random() * 0.3, max: 0.8,
        col: col || (Math.random() < 0.5 ? '#f0bd45' : '#ffffff'),
        star: Math.random() < 0.45
      });
    }
  }

  // ---------- джойстик ----------
  var joy = { active: false, id: null, bx: 0, by: 0, kx: 0, ky: 0, vx: 0, vy: 0 };
  var JOY_R = 54;
  function drawJoystick() {
    if (!joy.active) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(44, 30, 25, 0.20)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(joy.bx, joy.by, JOY_R, 0, 6.2832); ctx.stroke();
    ctx.fillStyle = 'rgba(44, 30, 25, 0.06)';
    ctx.beginPath(); ctx.arc(joy.bx, joy.by, JOY_R, 0, 6.2832); ctx.fill();
    var kg = ctx.createRadialGradient(joy.kx - 5, joy.ky - 5, 2, joy.kx, joy.ky, 22);
    kg.addColorStop(0, 'rgba(255,255,255,0.95)');
    kg.addColorStop(1, 'rgba(255, 240, 230, 0.8)');
    ctx.fillStyle = kg;
    ctx.beginPath(); ctx.arc(joy.kx, joy.ky, 22, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = 'rgba(226, 58, 94, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(joy.kx, joy.ky, 22, 0, 6.2832); ctx.stroke();
    ctx.restore();
  }

  // ---------- HUD ----------
  var elTime = document.getElementById('t-time');
  var elCount = document.getElementById('t-count');
  var elScore = document.getElementById('t-score');
  var elRage = document.getElementById('rage-fill');
  var elHint = document.getElementById('hint');
  var hudCache = { t: '', c: '', s: '', r: -1 };
  function fmtTime(sec) {
    var s = Math.max(0, Math.floor(sec));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function updateHud() {
    var tt = fmtTime(sim.state === 'caught' ? sim.caughtAt : sim.time);
    if (tt !== hudCache.t) { elTime.textContent = tt; hudCache.t = tt; }
    var c = String(sim.count);
    if (c !== hudCache.c) { elCount.textContent = c; hudCache.c = c; }
    var sc = String(sim.score);
    if (sc !== hudCache.s) { elScore.textContent = sc; hudCache.s = sc; }
    var frac = (Core.chaserSpeed(sim) - K.CHASER_BASE) / (K.CHASER_CAP - K.CHASER_BASE);
    frac = Math.max(0, Math.min(1, sim.state === 'run' ? frac : 0));
    var pct = Math.round(frac * 100);
    if (pct !== hudCache.r) { elRage.style.width = pct + '%'; hudCache.r = pct; }
  }

  // ---------- игровой цикл ----------
  var lastNow = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!sim) return;
    var dt = Math.min(Math.max((now - lastNow) / 1000, 0), 0.05);
    lastNow = now;
    var t = now / 1000;
    if (!frame.t) frame.t = 0;
    frame.t += dt;
    var gt = frame.t;

    if (sim.state === 'run') {
      Core.step(sim, dt, { x: joy.vx, y: joy.vy });
      G.updateRig(rig, dt, !!sim.girl.moving, sim.girl.runT, sim.girl.vx);
      // события сима → эффекты
      while (sim.events.length) {
        var ev = sim.events.shift();
        if (ev.type === 'collect') {
          burst(ev.x, ev.y, 10);
          popups.push({ x: ev.x, y: ev.y - 16, text: '+' + ev.value, life: 0.85 });
        } else if (ev.type === 'caught') {
          shake = 0.28;
          burst(sim.girl.x, sim.girl.y - 60, 18, '#ffd0dc');
        }
      }
      updateFx(dt);
      if (sim.state === 'caught' && !caughtPending) {
        caughtPending = true;
        caughtDelay = 0.45;
      }
    } else if (sim.state === 'ready') {
      G.updateRig(rig, dt, false, 0, 0);
    } else if (sim.state === 'caught') {
      G.updateRig(rig, dt, false, sim.girl.runT, 0);
      updateFx(dt);
      if (caughtPending) {
        caughtDelay -= dt;
        if (caughtDelay <= 0) { caughtPending = false; showCaught(); }
      }
    }
    if (shake > 0) shake = Math.max(0, shake - dt);

    // --- рендер ---
    ctx.save();
    if (shake > 0) {
      var sh = shake / 0.28 * 6;
      ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    }
    drawBackground(gt);
    drawObstacles(gt);

    // украшения
    for (var i = 0; i < sim.items.length; i++) drawItem(sim.items[i], gt);

    // актёры: кто ниже по y — тот ближе к камере
    var actors = [];
    if (sim.state !== 'ready') {
      actors.push({ y: sim.chaser.y, draw: function () { drawBogdan(gt, sim.state === 'run' && gt > 0.85 && !!sim.girl.moving); } });
    }
    actors.push({ y: sim.girl.y, draw: function () {
      G.drawGirl(ctx, sim.girl.x, sim.girl.y, GIRL_S, {
        moving: !!sim.girl.moving && sim.state === 'run',
        runT: sim.girl.runT, time: gt, vx: sim.girl.vx, rig: rig
      });
    } });
    actors.sort(function (a, b) { return a.y - b.y; });
    for (var a = 0; a < actors.length; a++) actors[a].draw();

    // облачко Богдана
    if (sim.chaser.shoutText && sim.time < sim.chaser.shoutUntil) {
      var left = sim.chaser.shoutUntil - sim.time;
      var al = Math.max(0, Math.min(1, left / 0.35));
      drawBubble(sim.chaser.shoutText, sim.chaser.x, sim.chaser.y - BOGDAN_H - 16, al);
    }

    drawFx();
    drawJoystick();
    ctx.restore();

    updateHud();
  }

  var caughtPending = false, caughtDelay = 0;

  // ---------- оверлеи ----------
  var elStart = document.getElementById('start');
  var elCaught = document.getElementById('caught');
  var elHintEl = document.getElementById('hint');
  var btnStart = document.getElementById('btn-start');
  var btnAgain = document.getElementById('btn-again');
  var btnShare = document.getElementById('btn-share');

  var BEST_KEY = 'bogdan-best';

  function startGame() {
    if (sim.state !== 'ready') return;
    elStart.hidden = true;
    document.body.classList.add('playing');
    Core.start(sim);
    rig = G.createRig();
    shake = 0;
  }

  function showCaught() {
    var t = sim.caughtAt;
    var prevBest = parseFloat(localStorage.getItem(BEST_KEY) || '0') || 0;
    var isRecord = t > prevBest;
    if (isRecord) {
      try { localStorage.setItem(BEST_KEY, String(t)); } catch (e) {}
    }
    document.getElementById('c-time').textContent = fmtTime(t);
    document.getElementById('c-count').textContent = String(sim.count);
    document.getElementById('c-score').textContent = String(sim.score);
    document.getElementById('c-best').textContent = isRecord
      ? 'Новый рекорд!'
      : 'Рекорд: ' + fmtTime(prevBest);
    elCaught.hidden = false;
    clearJoy();
    if (navigator.share) {
      btnShare.hidden = false;
      btnShare.onclick = function () {
        navigator.share({
          title: 'Не догонишь, Богдан!',
          text: 'Я продержалась ' + fmtTime(t) + ' с, собрала украшений на ' + sim.score +
                ', а Богдан всё равно сказал: «' + Core.CATCH_LINE + '»!',
          url: location.href
        }).catch(function () {});
      };
    }
  }

  function resetGame() {
    elCaught.hidden = true;
    clearJoy();
    Core.reset(sim);
    sim.w = W; sim.h = H; sim.safe = safe;
    rig = G.createRig();
    particles = []; popups = [];
    // стартуем сразу — кнопку «Ещё раз» нажали осознанно
    Core.start(sim);
    hudCache = { t: '', c: '', s: '', r: -1 };
  }

  btnStart.addEventListener('click', startGame);
  elStart.addEventListener('pointerdown', function (e) {
    // тап в любом месте стартового экрана тоже начинает
    if (e.target === elStart) startGame();
  });
  btnAgain.addEventListener('click', resetGame);

  // ---------- ввод: плавающий джойстик ----------
  function pdown(e) {
    if (sim.state !== 'run') return;
    if (joy.active) return;
    joy.active = true;
    joy.id = e.pointerId;
    joy.bx = e.clientX; joy.by = e.clientY;
    joy.kx = e.clientX; joy.ky = e.clientY;
    joy.vx = 0; joy.vy = 0;
    elHintEl.classList.add('off');
    if (e.cancelable) e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function pmove(e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    var dx = e.clientX - joy.bx, dy = e.clientY - joy.by;
    var len = Math.hypot(dx, dy);
    if (len > JOY_R) { dx = dx / len * JOY_R; dy = dy / len * JOY_R; }
    joy.kx = joy.bx + dx; joy.ky = joy.by + dy;
    joy.vx = dx / JOY_R; joy.vy = dy / JOY_R;
    if (e.cancelable) e.preventDefault();
  }
  function pup(e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    joy.active = false; joy.id = null; joy.vx = 0; joy.vy = 0;
  }
  canvas.addEventListener('pointerdown', pdown, { passive: false });
  canvas.addEventListener('pointermove', pmove, { passive: false });
  canvas.addEventListener('pointerup', pup);
  canvas.addEventListener('pointercancel', pup);

  function clearJoy() {
    joy.active = false; joy.id = null; joy.vx = 0; joy.vy = 0;
  }

  // ---------- init ----------
  resize();
  sim = Core.createSim({ w: W, h: H, safe: safe, headPad: HEAD_PAD });
  elHintEl.textContent = 'Тяни пальцем в любом месте — беги';

  requestAnimationFrame(function (now) {
    lastNow = now;
    requestAnimationFrame(frame);
  });

  // service worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  // ---------- хуки для автотестов ----------
  window.__state = function () {
    return {
      mode: sim.state, time: sim.time, caughtAt: sim.caughtAt,
      count: sim.count, score: sim.score, spriteReady: spriteReady,
      girl: { x: sim.girl.x, y: sim.girl.y, moving: sim.girl.moving },
      chaser: { x: sim.chaser.x, y: sim.chaser.y },
      jy: rig.jy, items: sim.items.length,
      caughtShown: !elCaught.hidden, startShown: !elStart.hidden,
      w: W, h: H
    };
  };
  window.__game = {
    Core: Core, get sim() { return sim; },
    start: startGame, reset: resetGame, showCaught: showCaught
  };
})();
