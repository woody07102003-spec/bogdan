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
  var WORLD_SCALE = 1.6;      // мир в 1.6 раза больше экрана в каждую сторону (площадь ×2.56)
  var WW = 624, WH = 1350;    // размеры мира в «мировых» пикселях
  var cam = { x: 0, y: 0 };   // левый верхний угол видимой области (камера ходит за девушкой)
  var safe = { top: 0, bottom: 0 };

  var GIRL_S = 1.1;          // масштаб спрайта девушки (~163 px); Богдан ~205 px (не больше 1.35×)
  var BOGDAN_H = 128;        // высота фотки Богдана на экране (стикер ~205 px в полный рост)
  var HEAD_PAD = 158;        // место над ногами девушки (чтобы голова не лезла под HUD)

  var sim = null;
  var rig = G.createRig();
  var particles = [], popups = [];
  var shake = 0, stopT = 0;
  var dustT = 0, thumpT = 0;

  var photo = new Image();
  var spriteReady = false;
  // силуэты-стикеры для обводки фото (белая кайма + неоновый ореол); сам файл фото не меняется
  var silhWhite = null, silhGlow = null;
  function makeSil(img, col) {
    try {
      var c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      var g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = col;
      g.fillRect(0, 0, c.width, c.height);
      return c;
    } catch (e) { return null; }
  }
  photo.onload = function () {
    spriteReady = true;
    silhWhite = makeSil(photo, '#f7f3ff');
    silhGlow = makeSil(photo, '#ff4d8d');
  };
  photo.src = 'assets/bogdan-photo.png';

  // ---------- сцена: декор поля (детерминированно) ----------
  var petals = [], tufts = [], daisies = [], lamps = [], sparks = [];
  function lcg(seed) {
    var a = seed >>> 0;
    return function () { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  }
  function buildDecor() {
    var r = lcg(20261220);
    petals = [];
    for (var i = 0; i < 26; i++) {
      petals.push({
        fx: r(), fy: r(),
        r: 1.2 + r() * 1.7,
        rot: r() * 6.28,
        col: r() < 0.45 ? 'rgba(255, 46, 126, 0.35)' : (r() < 0.5 ? 'rgba(34, 230, 255, 0.30)' : 'rgba(255, 194, 74, 0.32)')
      });
    }
    tufts = [];
    for (var j = 0; j < 64; j++) {
      tufts.push({
        fx: r(), fy: r(),
        s: 0.8 + r() * 0.8,
        rot: (r() - 0.5) * 0.5,
        a: 0.28 + r() * 0.25
      });
    }
    daisies = [];
    for (var k = 0; k < 30; k++) {
      daisies.push({
        fx: r(), fy: r(),
        r: 1.2 + r() * 1.4,
        col: r() < 0.45 ? 'rgba(255, 210, 140, 0.85)' : (r() < 0.5 ? 'rgba(120, 235, 255, 0.8)' : 'rgba(255, 130, 190, 0.8)')
      });
    }
    lamps = [];
    for (var l = 0; l < 8; l++) {
      lamps.push({
        fx: 0.08 + r() * 0.84, fy: 0.06 + r() * 0.88,
        rad: 70 + r() * 60,
        hue: r() < 0.28 ? 1 : 0
      });
    }
    sparks = [];
    for (var s = 0; s < 16; s++) {
      sparks.push({
        fx: r(), fy: r(), r: 1 + r() * 1.5, ph: r() * 6.28, sp: 0.4 + r() * 0.8,
        col: r() < 0.45 ? '255,214,120' : (r() < 0.5 ? '120,235,255' : '255,110,170')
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
    WW = Math.round(W * WORLD_SCALE);
    WH = Math.round(H * WORLD_SCALE);
    DPR = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    bgCanvas = null;                      // пересобрать фон под новый размер
    safe = readSafe();
    if (sim) {
      sim.w = WW; sim.h = WH; sim.safe = { top: 0, bottom: 0 };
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
  function capsule(x0, y0, x1, y1, w, col) {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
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

  // ---------- фон: уютный парк (лужайки, дорожки, трава, лепестки) ----------
  var bgCanvas = null;
  function parkPath(g, kind) {
    g.beginPath();
    if (kind === 'h') {
      g.moveTo(-30, WH * 0.28);
      g.bezierCurveTo(WW * 0.30, WH * 0.34, WW * 0.64, WH * 0.52, WW + 30, WH * 0.60);
    } else {
      g.moveTo(WW * 0.68, -30);
      g.bezierCurveTo(WW * 0.58, WH * 0.34, WW * 0.30, WH * 0.62, WW * 0.34, WH + 30);
    }
  }
  function strokeParkPath(g, width, col) {
    g.lineWidth = width;
    g.strokeStyle = col;
    g.stroke();
  }
  // фон статичный — рисуем один раз в offscreen и пересобираем на resize
  function buildBackground() {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(WW * DPR));
    c.height = Math.max(1, Math.round(WH * DPR));
    var g = c.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);

    // ночной парк: вертикальный градиент
    var bgGrad = g.createLinearGradient(0, 0, 0, WH);
    bgGrad.addColorStop(0, '#070b1c');
    bgGrad.addColorStop(0.45, '#0d1530');
    bgGrad.addColorStop(1, '#1a0f2e');
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, WW, WH);

    // тёмные лужайки (объём поля)
    var lawn = [
      [0.18, 0.30, 0.55, 'rgba(16, 74, 62, 0.55)'],
      [0.86, 0.60, 0.52, 'rgba(14, 64, 72, 0.5)'],
      [0.46, 0.92, 0.55, 'rgba(20, 58, 74, 0.45)'],
      [0.72, 0.10, 0.42, 'rgba(40, 24, 76, 0.55)']
    ];
    var R = Math.max(WW, WH);
    for (var li = 0; li < lawn.length; li++) {
      var L = lawn[li];
      var lg0 = g.createRadialGradient(L[0] * WW, L[1] * WH, 4, L[0] * WW, L[1] * WH, L[2] * R);
      lg0.addColorStop(0, L[3]);
      lg0.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lg0;
      g.fillRect(0, 0, WW, WH);
    }

    // две пересекающиеся дорожки: тёмный асфальт, кромка, разметка, мокрые блики
    for (var pk = 0; pk < 2; pk++) {
      parkPath(g, pk === 0 ? 'h' : 'v');
      g.lineCap = 'round';
      strokeParkPath(g, 64, 'rgba(96, 118, 180, 0.6)');
      strokeParkPath(g, 56, '#1b2440');
      strokeParkPath(g, 46, '#222c4c');
      g.save();
      g.setLineDash([14, 18]);
      strokeParkPath(g, 2.6, 'rgba(130, 150, 220, 0.35)');
      g.restore();
      g.save();
      g.setLineDash([26, 110]);
      strokeParkPath(g, 4.5, 'rgba(150, 200, 255, 0.10)');
      g.restore();
    }

    // трава-пучки (тёмная мята) и светящиеся точки
    g.save();
    g.lineCap = 'round';
    for (var ti = 0; ti < tufts.length; ti++) {
      var tf = tufts[ti];
      g.save();
      g.translate(tf.fx * WW, tf.fy * WH);
      g.rotate(tf.rot);
      g.strokeStyle = 'rgba(70, 150, 130, ' + tf.a.toFixed(3) + ')';
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(0, 0); g.quadraticCurveTo(-1.6 * tf.s, -4 * tf.s, -2.6 * tf.s, -6.4 * tf.s);
      g.moveTo(0, 0); g.quadraticCurveTo(0.2 * tf.s, -4.4 * tf.s, 0.4 * tf.s, -7.4 * tf.s);
      g.moveTo(0, 0); g.quadraticCurveTo(1.8 * tf.s, -3.8 * tf.s, 2.8 * tf.s, -6 * tf.s);
      g.stroke();
      g.restore();
    }
    for (var di = 0; di < daisies.length; di++) {
      var df = daisies[di];
      g.save();
      g.shadowColor = df.col;
      g.shadowBlur = 6;
      g.fillStyle = df.col;
      g.beginPath();
      g.arc(df.fx * WW, df.fy * WH, df.r, 0, 6.2832);
      g.fill();
      g.restore();
    }
    g.restore();

    // неоновые лепестки
    for (var i = 0; i < petals.length; i++) {
      var p = petals[i];
      g.save();
      g.translate(p.fx * WW, p.fy * WH);
      g.rotate(p.rot);
      g.fillStyle = p.col;
      g.beginPath();
      g.ellipse(0, 0, p.r * 1.5, p.r * 0.8, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    // фонари: пятно света на земле + светящийся фонарь
    for (var li2 = 0; li2 < lamps.length; li2++) {
      var lp = lamps[li2];
      var lx = lp.fx * WW, ly = lp.fy * WH;
      var col = lp.hue ? '120, 230, 255' : '255, 190, 110';
      var pool = g.createRadialGradient(lx, ly, 4, lx, ly, lp.rad);
      pool.addColorStop(0, 'rgba(' + col + ', 0.20)');
      pool.addColorStop(0.5, 'rgba(' + col + ', 0.08)');
      pool.addColorStop(1, 'rgba(' + col + ', 0)');
      g.fillStyle = pool;
      g.beginPath(); g.arc(lx, ly, lp.rad, 0, 6.2832); g.fill();
      g.save();
      g.shadowColor = 'rgba(' + col + ', 0.95)';
      g.shadowBlur = 14;
      g.fillStyle = 'rgba(255, 250, 235, 0.95)';
      g.beginPath(); g.arc(lx, ly, 3.2, 0, 6.2832); g.fill();
      g.restore();
    }

    // лёгкий шум-гранж
    var gr = lcg(777);
    g.fillStyle = 'rgba(255, 255, 255, 0.03)';
    for (var gi = 0; gi < 900; gi++) {
      g.fillRect(gr() * WW, gr() * WH, 1.2, 1.2);
    }

    // виньетка
    var vg = g.createRadialGradient(WW / 2, WH * 0.45, Math.min(WW, WH) * 0.28, WW / 2, WH * 0.5, Math.max(WW, WH) * 0.75);
    vg.addColorStop(0, 'rgba(2, 3, 14, 0)');
    vg.addColorStop(0.7, 'rgba(2, 3, 14, 0.30)');
    vg.addColorStop(1, 'rgba(2, 3, 14, 0.72)');
    g.fillStyle = vg;
    g.fillRect(0, 0, WW, WH);

    return c;
  }
  // фон + светлячки поверх (анимация)
  function drawBackground(t) {
    if (!bgCanvas) bgCanvas = buildBackground();
    ctx.drawImage(bgCanvas, 0, 0, WW, WH);
    for (var i = 0; i < sparks.length; i++) {
      var s = sparks[i];
      var x = s.fx * WW + Math.sin(t * s.sp + s.ph) * 34;
      var y = s.fy * WH + Math.cos(t * s.sp * 0.8 + s.ph * 1.3) * 26;
      var a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.2 + s.ph * 2));
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(' + s.col + ', 1)';
      ctx.shadowColor = 'rgba(' + s.col + ', 0.9)';
      ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(x, y, s.r, 0, 6.2832); ctx.fill();
      ctx.restore();
    }
  }

  // ---------- препятствия: матовые тёмные объекты с тонким тёплым кантом (свет = только украшения) ----------
  function drawObstacles(t) {
    var obs = sim.obstacles;
    for (var i = 0; i < obs.length; i++) {
      var o = obs[i];
      var isBed = o.kind === 'bed';

      // слабое тёплое пятно + контактная тень (без цветного неона)
      var pool = ctx.createRadialGradient(o.x, o.y, o.r * 0.35, o.x, o.y, o.r * 1.5);
      pool.addColorStop(0, 'rgba(255, 210, 150, 0.06)');
      pool.addColorStop(1, 'rgba(255, 210, 150, 0)');
      ctx.fillStyle = pool;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 1.5, 0, 6.2832); ctx.fill();

      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.beginPath();
      ctx.ellipse(o.x + 3, o.y + 6, o.r * 1.0, o.r * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();

      // единый предупреждающий кант: тёплый, тонкий, без блума
      var RIM = 'rgba(255, 205, 140, 0.5)';

      if (isBed) {
        // клумба-куст: матовая тёмная зелень
        var bodyG = ctx.createRadialGradient(o.x - o.r * 0.35, o.y - o.r * 0.4, 2, o.x, o.y, o.r);
        bodyG.addColorStop(0, '#22332f');
        bodyG.addColorStop(0.55, '#132120');
        bodyG.addColorStop(1, '#081113');
        ctx.fillStyle = bodyG;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.2832); ctx.fill();

        for (var lv = 0; lv < 5; lv++) {
          var la = lv * 1.2566 + i * 0.7 + 0.3;
          var lr = o.r * (0.42 + 0.1 * Math.sin(lv * 2.3 + i));
          var bx = o.x + Math.cos(la) * (o.r - 15), by = o.y + Math.sin(la) * (o.r - 15);
          ctx.fillStyle = 'rgba(38, 62, 54, 0.9)';
          ctx.beginPath(); ctx.ellipse(bx, by, lr * 0.62, lr * 0.46, la, 0, 6.2832); ctx.fill();
        }
        // блик сверху-слева
        ctx.strokeStyle = 'rgba(190, 220, 255, 0.16)';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r - 5, Math.PI * 1.05, Math.PI * 1.48); ctx.stroke();
        // тёплый кант
        ctx.strokeStyle = RIM;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r - 1.0, 0, 6.2832); ctx.stroke();

        // блёклые цветы (не светятся)
        var cols = ['#d98fa8', '#d9c48a', '#9cc4d2', '#d98fa8', '#d9c48a'];
        for (var k = 0; k < 5; k++) {
          var fk = k * 1.2566 + i * 0.7 + 0.35;
          var rr2 = o.r * 0.5;
          var fx = o.x + Math.cos(fk) * rr2, fy = o.y + Math.sin(fk) * rr2;
          var fr = 2.2 + ((k + i) % 3) * 0.5;
          ctx.fillStyle = cols[(k + i) % cols.length];
          ctx.beginPath(); ctx.arc(fx, fy, fr, 0, 6.2832); ctx.fill();
          ctx.fillStyle = 'rgba(240, 230, 200, 0.7)';
          ctx.beginPath(); ctx.arc(fx - fr * 0.2, fy - fr * 0.2, fr * 0.35, 0, 6.2832); ctx.fill();
        }
      } else {
        // тумба: матовый тёмный камень
        var cg2 = ctx.createRadialGradient(o.x - o.r * 0.34, o.y - o.r * 0.38, 2, o.x, o.y, o.r);
        cg2.addColorStop(0, '#3a425c');
        cg2.addColorStop(0.55, '#1d2439');
        cg2.addColorStop(1, '#0d1224');
        ctx.fillStyle = cg2;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.2832); ctx.fill();

        var cg = ctx.createRadialGradient(o.x - o.r * 0.25, o.y - o.r * 0.28, 1, o.x, o.y, o.r * 0.62);
        cg.addColorStop(0, '#39425f');
        cg.addColorStop(1, '#151b30');
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 0.62, 0, 6.2832); ctx.fill();
        ctx.strokeStyle = 'rgba(255, 205, 140, 0.22)';
        ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 0.62, 0, 6.2832); ctx.stroke();

        // блик сверху-слева
        ctx.strokeStyle = 'rgba(200, 225, 255, 0.32)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r - 5.5, Math.PI * 1.05, Math.PI * 1.48); ctx.stroke();

        // тёплый кант
        ctx.strokeStyle = RIM;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r - 1.0, 0, 6.2832); ctx.stroke();

        // тусклая сердцевина
        ctx.fillStyle = 'rgba(255, 205, 140, 0.55)';
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 0.13, 0, 6.2832); ctx.fill();
      }
    }
  }

  // ---------- украшения ----------
  function drawItem(it, t) {
    var bob = Math.sin(t * 3.1 + it.ph) * 3.2;
    var x = it.x, y = it.y + bob;
    ctx.save();
    ctx.translate(x, y);

    // мягкое золотое сияние (светятся только украшения; радиус ≤16 px)
    var gl = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
    gl.addColorStop(0, 'rgba(255, 214, 130, 0.5)');
    gl.addColorStop(0.55, 'rgba(255, 214, 130, 0.16)');
    gl.addColorStop(1, 'rgba(255, 214, 130, 0)');
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(0, 0, 16, 0, 6.2832); ctx.fill();

    // тень-подложка
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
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
    } else if (kind === 'bracelet') {
      // золотой браслет-цепочка с бусинами и сердечком
      ctx.save();
      ctx.rotate(-0.24);
      ctx.strokeStyle = '#e9b23c';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.ellipse(0, 1.6, 10.2, 6.2, 0, 0, 6.2832); ctx.stroke();
      var beads = [[-10.2, 1.6], [-7.2, 6.0], [0, 7.8], [7.2, 6.0], [10.2, 1.6]];
      for (var bi = 0; bi < beads.length; bi++) {
        ctx.fillStyle = '#fff0bf';
        ctx.beginPath(); ctx.arc(beads[bi][0], beads[bi][1], 2.2, 0, 6.2832); ctx.fill();
        ctx.strokeStyle = '#d19a26';
        ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.arc(beads[bi][0], beads[bi][1], 2.2, 0, 6.2832); ctx.stroke();
      }
      // подвеска-сердечко
      ctx.fillStyle = '#e23a5e';
      ctx.beginPath();
      ctx.moveTo(0, 13.8);
      ctx.bezierCurveTo(-5.2, 10.0, -3.2, 5.8, 0, 8.6);
      ctx.bezierCurveTo(3.2, 5.8, 5.2, 10.0, 0, 13.8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.ellipse(-1.4, 8.8, 0.9, 0.6, -0.6, 0, 6.2832); ctx.fill();
      ctx.restore();
    } else if (kind === 'crown') {
      // корона с жемчужинами и рубином
      var cg2 = ctx.createLinearGradient(0, -13, 0, 10);
      cg2.addColorStop(0, '#ffe9a8');
      cg2.addColorStop(0.55, '#f0bd45');
      cg2.addColorStop(1, '#cf9624');
      ctx.fillStyle = cg2;
      ctx.beginPath();
      ctx.moveTo(-11, 8);
      ctx.lineTo(-12.6, -6);
      ctx.lineTo(-6.2, -1.6);
      ctx.lineTo(0, -12.6);
      ctx.lineTo(6.2, -1.6);
      ctx.lineTo(12.6, -6);
      ctx.lineTo(11, 8);
      ctx.closePath();
      ctx.fill();
      // ободок
      ctx.fillStyle = '#c98f1f';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-11.6, 6.0, 23.2, 4.4, 2.1); else ctx.rect(-11.6, 6.0, 23.2, 4.4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 238, 176, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10.2, -4.4); ctx.lineTo(-6.6, -0.9);
      ctx.moveTo(10.2, -4.4); ctx.lineTo(6.6, -0.9);
      ctx.moveTo(-1.8, -9.4); ctx.lineTo(1.8, -9.4);
      ctx.stroke();
      // жемчужины на зубцах
      var pearls = [[-12.6, -6], [0, -12.6], [12.6, -6]];
      for (var pi = 0; pi < pearls.length; pi++) {
        ctx.fillStyle = '#fff6dc';
        ctx.beginPath(); ctx.arc(pearls[pi][0], pearls[pi][1], 2.2, 0, 6.2832); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath(); ctx.arc(pearls[pi][0] - 0.7, pearls[pi][1] - 0.7, 0.8, 0, 6.2832); ctx.fill();
      }
      // рубин
      ctx.fillStyle = '#e23a5e';
      ctx.beginPath();
      ctx.moveTo(0, -2.2); ctx.lineTo(3.3, 1.2); ctx.lineTo(0, 4.7); ctx.lineTo(-3.3, 1.2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(-0.9, 0.5, 0.9, 0, 6.2832); ctx.fill();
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

  // ---------- Богдан (фотка-вырезка + дорисованные ноги): бег-подпрыгивание, ускоряется вблизи ----------
  var bog = { phase: 0, close: 0 };
  var bubbleInfo = null;
  var BOGDAN_LEGS = 85;                  // дорисованные ноги ниже вырезки (брюки + ботинки)
  var BOGDAN_TOTAL = BOGDAN_H + BOGDAN_LEGS;

  // ноги: тёмные брюки (продолжение штанин с фото) + ботинки; в беге по очереди поднимают колено
  function drawBogdanLegs(ph, moving, outline) {
    var LG = 92, k = BOGDAN_LEGS / LG;         // геометрия ног нарисована под 92 px, масштабируем под BOGDAN_LEGS
    ctx.save();
    ctx.scale(k, k);
    // Палитра тёплая тёмная (не сине-серая); у среза фото — почти чёрный, как штанины на фото.
    var C_PANT_HI = '#4d3c2f', C_PANT_SH = '#030202';
    var C_BOOT = '#15100d', C_BOOT_HI = '#5e4a39', C_SOLE = '#6e5843', C_CUFF = '#2b211a';
    var CX = 1.1;                              // центр фигуры на фото чуть смещён вправо

    function leg(side, lift) {
      lift = moving ? Math.max(0, Math.min(1, lift)) : 0;
      // Срез фото (y=-92) приходится на бёдра: продолжаем штанины фото (центры ±19.5, полуширина ~10.8),
      // ниже колени сходятся к щиколоткам — симметрично относительно CX.
      var hipX = CX + side * 19.5;
      var hipY = -LG - 2.0;                     // верх уходит под фото — стык не виден
      var hipW = 10.8;
      var kneeX = CX + side * (17.3 + lift * 3.2);
      var kneeY = -53.0 - lift * 17.0;
      var kneeW = 8.8 + lift * 2.4;
      var ankX = CX + side * (15.4 - lift * 3.0);
      var ankY = -15.0 - lift * 16.0;
      var ankW = 6.8;

      var bTop = ankY + 2.0;
      var bBot = ankY + 16.0;
      var bInTop = ankX - side * 6.6;
      var bOutTop = ankX + side * 6.4;
      var toe = ankX + side * 14.0;

      function pantPath() {
        ctx.beginPath();
        ctx.moveTo(hipX + side * hipW, hipY);
        ctx.quadraticCurveTo(kneeX + side * kneeW, kneeY - 16, kneeX + side * kneeW, kneeY);
        ctx.quadraticCurveTo(ankX + side * (ankW + 0.9), kneeY + 17, ankX + side * ankW, ankY - 1);
        ctx.lineTo(ankX - side * ankW, ankY - 1);
        ctx.quadraticCurveTo(kneeX - side * (kneeW + 0.2), kneeY + 17, kneeX - side * kneeW, kneeY);
        ctx.quadraticCurveTo(kneeX - side * kneeW, kneeY - 16, hipX - side * hipW, hipY);
        ctx.closePath();
      }
      function bootPath() {
        ctx.beginPath();
        ctx.moveTo(bInTop, bTop);
        ctx.lineTo(bInTop - side * 0.6, ankY + 9.6);
        ctx.quadraticCurveTo(ankX - side * 7.6, bBot, ankX - side * 2.8, bBot);
        ctx.lineTo(ankX + side * 7.6, bBot);
        ctx.quadraticCurveTo(toe + side * 0.4, bBot - 0.2, toe, ankY + 11.0);
        ctx.quadraticCurveTo(toe + side * 0.4, ankY + 7.2, ankX + side * 9.0, ankY + 6.2);
        ctx.lineTo(bOutTop, bTop);
        ctx.closePath();
      }

      if (outline) {
        // белая кайма стикера вокруг ног (как у фото-части) — рисуется ПОД обычными ногами
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#eceae6';
        ctx.lineWidth = 3.0;
        pantPath();
        ctx.stroke();
        ctx.save();
        ctx.translate(ankX, ankY);
        ctx.rotate(side * lift * 0.32);
        ctx.translate(-ankX, -ankY);
        bootPath();
        ctx.stroke();
        ctx.restore();
        ctx.restore();
        return;
      }

      // Штанина: широкая у бедра, сужается через колено к щиколотке.
      var pg = ctx.createLinearGradient(0, -LG, 0, -10);
      pg.addColorStop(0, '#030303');
      pg.addColorStop(0.18, '#0b0908');
      pg.addColorStop(0.55, '#1c1613');
      pg.addColorStop(1, '#15110e');
      ctx.fillStyle = pg;
      pantPath();
      ctx.fill();

      // Тень по внутреннему шву, тёплый блик по внешней стороне и короткая складка под коленом.
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = C_PANT_SH;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(kneeX - side * (kneeW - 1.6), kneeY + 5);
      ctx.quadraticCurveTo(ankX - side * (ankW - 1.7), kneeY + 21, ankX - side * (ankW - 1.7), ankY);
      ctx.stroke();
      ctx.strokeStyle = C_PANT_HI;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.moveTo(hipX + side * 4.2, -76);
      ctx.quadraticCurveTo(kneeX + side * 3.6, kneeY - 16, kneeX + side * 3.8, kneeY - 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(kneeX + side * 3.0, kneeY + 10);
      ctx.quadraticCurveTo(ankX + side * 2.6, kneeY + 22, ankX + side * 2.4, ankY + 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.globalAlpha = 0.55 + 0.45 * lift;
      ctx.lineWidth = 1.8 + 0.4 * lift;
      ctx.beginPath();
      ctx.moveTo(kneeX - side * (kneeW * 0.75), kneeY + 4.6);
      ctx.quadraticCurveTo(kneeX + side * 0.6, kneeY + 8.4, kneeX + side * (kneeW * 0.75), kneeY + 4.2);
      ctx.stroke();
      ctx.restore();

      // Ботинок + манжета: в беге стопа слегка «провисает» носком вниз.
      ctx.save();
      ctx.translate(ankX, ankY);
      ctx.rotate(side * lift * 0.32);
      ctx.translate(-ankX, -ankY);

      ctx.fillStyle = C_BOOT;
      bootPath();
      ctx.fill();
      ctx.save();
      // блик по верху носка
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = C_BOOT_HI;
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ankX + side * 2.4, ankY + 5.2);
      ctx.quadraticCurveTo(ankX + side * 8.6, ankY + 6.2, ankX + side * 11.6, ankY + 9.2);
      ctx.stroke();
      // шнуровка / складка на подъёме
      ctx.strokeStyle = '#4a3a2d';
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(ankX - side * 3.6, ankY + 5.0);
      ctx.lineTo(ankX + side * 3.8, ankY + 4.4);
      ctx.moveTo(ankX - side * 3.4, ankY + 7.2);
      ctx.lineTo(ankX + side * 4.4, ankY + 6.8);
      ctx.stroke();
      ctx.restore();
      // подошва по всей длине стопы + тонкая тень снизу
      ctx.strokeStyle = C_SOLE;
      ctx.lineCap = 'round';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(ankX - side * 4.6, bBot - 1.2);
      ctx.lineTo(ankX + side * 8.2, bBot - 1.2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ankX - side * 4.6, bBot + 0.6);
      ctx.lineTo(ankX + side * 8.0, bBot + 0.6);
      ctx.stroke();
      // манжета брюк поверх голенища
      ctx.fillStyle = C_CUFF;
      rr(ankX - (ankW + 0.9), ankY - 1.8, (ankW + 0.9) * 2, 5.6, 2.2);
      ctx.fill();
      // тонкая тень под манжетой отделяет её от ботинка
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ankX - (ankW + 0.4), ankY + 3.6);
      ctx.lineTo(ankX + (ankW + 0.4), ankY + 3.6);
      ctx.stroke();
      ctx.restore();
    }
    leg(-1, Math.sin(ph));
    leg(1, -Math.sin(ph));
    ctx.restore();
  }

  function drawBogdan(t, moved) {
    var c = sim.chaser;
    var hgt = BOGDAN_H;
    var w = spriteReady ? hgt * photo.naturalWidth / photo.naturalHeight : 60;
    var speedK = Math.min(1, Core.chaserSpeed(sim) / K.CHASER_CAP);
    var ph = bog.phase, close = bog.close;
    var hop = moved ? Math.abs(Math.sin(ph)) * (3.4 + 4.4 * close + 1.2 * speedK) : 0;
    var wob = moved ? Math.sin(ph) * (0.026 + 0.016 * close) : Math.sin(t * 2.6) * 0.012;
    var sq = moved ? Math.sin(ph * 2) * (0.026 + 0.014 * close) : 0;

    // лёгкий наклон корпуса к девушке (≈5°) — поза «настигает», а не позирует
    var leanK = Math.max(-1, Math.min(1, (sim.girl.x - c.x) / 220));
    wob += leanK * 0.085;

    // тень в два слоя (в прыжке чуть сжимается); сдвигается в сторону наклона
    var shK = 1 - hop / 36;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath(); ctx.ellipse(c.x + 2 - leanK * 6, c.y + 4, 30 * shK, 9 * shK, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath(); ctx.ellipse(c.x + 1 - leanK * 4, c.y + 4, 17 * shK, 5 * shK, 0, 0, 6.2832); ctx.fill();

    ctx.save();
    ctx.translate(c.x, c.y + 6 - hop);
    ctx.rotate(wob);
    ctx.scale(1 + sq, 1 - sq);
    if (spriteReady) {
      var oy = -hgt - BOGDAN_LEGS;
      drawBogdanLegs(ph, moved, true);     // тонкий светлый кант и вокруг ног (под фото-силуэтом)
      // тонкая светлая кайма по альфа-силуэту: офсетная дилатация (без масштаба — щели не заливаются)
      if (silhWhite) {
        var dd = 1.3;
        var offs = [[0, 0], [dd, 0], [-dd, 0], [0, dd], [0, -dd], [dd, dd], [dd, -dd], [-dd, dd], [-dd, -dd]];
        for (var kk = 0; kk < offs.length; kk++) {
          ctx.drawImage(silhWhite, -w / 2 + offs[kk][0], oy + offs[kk][1], w, hgt);
        }
      }
      drawBogdanLegs(ph, moved);          // ноги поверх нижней каймы — без белой полосы-«обрыва»
      ctx.drawImage(photo, -w / 2, oy, w, hgt);
    } else {
      drawBogdanLegs(ph, moved);
      ctx.fillStyle = '#2b2320';
      rr(-w / 2, -hgt - BOGDAN_LEGS, w, hgt, 12); ctx.fill();
    }
    ctx.restore();
  }

  // облачко с фразой: подбираем сторону, чтобы не перекрывать девушку
  var GIRL_BOX_H = 156, GIRL_BOX_W = 52;
  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }
  function placeBubble(text) {
    ctx.save();
    ctx.font = '800 15px "Avenir Next Condensed", "Avenir Next", "Helvetica Neue", system-ui, sans-serif';
    var tw = ctx.measureText(text).width;
    ctx.restore();
    var bwc = Math.min(W - 16, tw + 26), bhc = 36;
    var ch = sim.chaser, g = sim.girl;
    var gb = { x: g.x - GIRL_BOX_W / 2, y: g.y - GIRL_BOX_H, w: GIRL_BOX_W, h: GIRL_BOX_H + 8 };
    // кандидаты — в мировых координатах, но обязаны попасть в видимую область (камера)
    var vx0 = cam.x + 8, vx1 = cam.x + W - 8;
    var vy0 = cam.y + 8, vy1 = cam.y + H - bhc - 8;
    var midY = ch.y - BOGDAN_TOTAL * 0.55;
    var cands = [
      { x: ch.x - bwc / 2, y: ch.y - BOGDAN_TOTAL - 18 - bhc, tail: 'bottom' }, // над головой
      { x: ch.x - bwc / 2, y: ch.y + 44, tail: 'top' },                         // под ногами
      { x: ch.x + 34, y: midY - bhc / 2, tail: 'left' },                        // справа
      { x: ch.x - 34 - bwc, y: midY - bhc / 2, tail: 'right' }                  // слева
    ];
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (c.x < vx0 || c.x + bwc > vx1 || c.y < vy0 || c.y > vy1) continue;
      var body = { x: c.x - 3, y: c.y - 3, w: bwc + 6, h: bhc + 6 };
      if (rectsOverlap(body, gb)) continue;
      return { x: c.x, y: c.y, w: bwc, h: bhc, tail: c.tail };
    }
    // запасной вариант: сверху, прижато к видимой области и подальше от девушки
    var c0 = cands[0];
    var fx = Math.max(vx0, Math.min(vx1 - bwc, c0.x));
    var fy = Math.max(vy0, Math.min(vy1, c0.y));
    return { x: fx, y: fy, w: bwc, h: bhc, tail: 'bottom' };
  }
  function drawBubble(r, text, alpha) {
    if (!r || !text || alpha <= 0) return;
    var ch = sim.chaser;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#fffdf9';
    rr(r.x, r.y, r.w, r.h, 13);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(12, 12, 30, 0.88)';
    ctx.lineWidth = 2;
    rr(r.x, r.y, r.w, r.h, 13);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(12, 12, 30, 0.88)';
    ctx.lineWidth = 2;
    // хвостик в сторону Богдана
    var tailX = Math.max(r.x + 16, Math.min(r.x + r.w - 16, ch.x));
    var tailY = Math.max(r.y + 16, Math.min(r.y + r.h - 16, ch.y - BOGDAN_TOTAL * 0.5));
    ctx.beginPath();
    if (r.tail === 'bottom') {
      ctx.moveTo(tailX - 8, r.y + r.h - 1);
      ctx.lineTo(tailX + 2, r.y + r.h + 10);
      ctx.lineTo(tailX + 8, r.y + r.h - 1);
    } else if (r.tail === 'top') {
      ctx.moveTo(tailX - 8, r.y + 1);
      ctx.lineTo(tailX + 2, r.y - 10);
      ctx.lineTo(tailX + 8, r.y + 1);
    } else if (r.tail === 'left') {
      ctx.moveTo(r.x + 1, tailY - 8);
      ctx.lineTo(r.x - 10, tailY + 2);
      ctx.lineTo(r.x + 1, tailY + 8);
    } else {
      ctx.moveTo(r.x + r.w - 1, tailY - 8);
      ctx.lineTo(r.x + r.w + 10, tailY + 2);
      ctx.lineTo(r.x + r.w - 1, tailY + 8);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(12, 12, 30, 0.88)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#1a1730';
    ctx.font = '800 15px "Avenir Next Condensed", "Avenir Next", "Helvetica Neue", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 0.5);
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
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = a;
      if (p.star) star(p.x, p.y, p.r, p.col, a);
      else { ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); }
      ctx.restore();
    }
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '800 19px "Avenir Next Condensed", "Avenir Next", "Helvetica Neue", system-ui, sans-serif';
    ctx.lineJoin = 'round';
    for (var j = 0; j < popups.length; j++) {
      var q = popups[j];
      ctx.globalAlpha = Math.max(0, Math.min(1, q.life / 0.35));
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(6, 8, 20, 0.92)';
      ctx.strokeText(q.text, q.x, q.y);
      ctx.fillStyle = q.combo ? '#ff8fc0' : '#ffd166';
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
    ctx.strokeStyle = 'rgba(235, 240, 255, 0.35)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(joy.bx, joy.by, JOY_R, 0, 6.2832); ctx.stroke();
    ctx.fillStyle = 'rgba(235, 240, 255, 0.05)';
    ctx.beginPath(); ctx.arc(joy.bx, joy.by, JOY_R, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = 'rgba(235, 240, 255, 0.22)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(joy.bx, joy.by); ctx.lineTo(joy.kx, joy.ky); ctx.stroke();
    var kg = ctx.createRadialGradient(joy.kx - 5, joy.ky - 5, 2, joy.kx, joy.ky, 22);
    kg.addColorStop(0, 'rgba(255,255,255,0.95)');
    kg.addColorStop(1, 'rgba(214, 220, 240, 0.85)');
    ctx.fillStyle = kg;
    ctx.beginPath(); ctx.arc(joy.kx, joy.ky, 22, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = 'rgba(235, 240, 255, 0.6)';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(joy.kx, joy.ky, 22, 0, 6.2832); ctx.stroke();
    ctx.restore();
  }

  // угроза: пульс виньетки при близости + маячок у края экрана, если Богдан вне кадра
  function drawThreat(gt) {
    if (sim.state !== 'run') return;
    var g = sim.girl, ch = sim.chaser;
    var d = Math.hypot(ch.x - g.x, ch.y - g.y);
    var closeK = Math.max(0, Math.min(1, 1 - (d - 130) / 200));
    var sx = ch.x - cam.x, sy = ch.y - cam.y - BOGDAN_TOTAL * 0.5;
    var inView = sx > 26 && sx < W - 26 && sy > 26 && sy < H - 26;
    if (closeK > 0.02) {
      var pulse = 0.55 + 0.45 * Math.sin(gt * (4 + 6 * closeK));
      var a = 0.36 * closeK * pulse;
      var vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.30, W / 2, H / 2, Math.max(W, H) * 0.62);
      vg.addColorStop(0, 'rgba(255, 30, 70, 0)');
      vg.addColorStop(1, 'rgba(255, 30, 70, ' + a.toFixed(3) + ')');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }
    if (!inView) {
      var cx0 = g.x - cam.x, cy0 = g.y - cam.y - 80;
      var dx = sx - cx0, dy = sy - cy0;
      var tx = dx === 0 ? 1e9 : ((dx > 0 ? W - 36 : 36) - cx0) / dx;
      var ty = dy === 0 ? 1e9 : ((dy > 0 ? H - 36 : 36) - cy0) / dy;
      var t = Math.min(tx, ty);
      var ax = cx0 + dx * t, ay = cy0 + dy * t;
      var ang = Math.atan2(dy, dx);
      var p2 = 0.55 + 0.45 * Math.sin(gt * 7);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.globalAlpha = p2;
      ctx.fillStyle = '#ff4468';
      ctx.shadowColor = 'rgba(255, 60, 100, 0.9)';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(15, 0); ctx.lineTo(-9, -10); ctx.lineTo(-4, 0); ctx.lineTo(-9, 10);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  // ---------- HUD ----------
  var elTime = document.getElementById('t-time');
  var elCount = document.getElementById('t-count');
  var elScore = document.getElementById('t-score');
  var elRage = document.getElementById('rage-fill');
  var elHint = document.getElementById('hint');
  var elCombo = document.getElementById('combo');
  var elComboX = document.getElementById('combo-x');
  var hudCache = { t: '', c: '', s: '', r: -1, combo: '' };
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
    var comboOn = sim.state === 'run' && sim.combo >= 2 && (sim.time - sim.comboT <= K.COMBO_WINDOW);
    var ckey = comboOn ? 'on:' + sim.combo : 'off';
    if (ckey !== hudCache.combo) {
      hudCache.combo = ckey;
      if (comboOn) { elComboX.textContent = '×' + sim.combo; elCombo.classList.add('on'); }
      else { elCombo.classList.remove('on'); }
    }
  }

  // ---------- игровой цикл ----------
  var lastNow = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!sim) return;
    var dtRaw = Math.min(Math.max((now - lastNow) / 1000, 0), 0.05);
    lastNow = now;
    var dt = dtRaw;
    if (stopT > 0) { stopT = Math.max(0, stopT - dtRaw); dt = 0; }   // hit-stop: короткая заморозка симуляции
    var t = now / 1000;
    if (!frame.t) frame.t = 0;
    frame.t += dt;
    var gt = frame.t;

    if (sim.state === 'run') {
      Core.step(sim, dt, { x: joy.vx, y: joy.vy });
      G.updateRig(rig, dt, !!sim.girl.moving, sim.girl.runT, sim.girl.vx);
      // бег Богдана: фаза ускоряется от скорости и близости к девушке
      var gdist = Math.hypot(sim.girl.x - sim.chaser.x, sim.girl.y - sim.chaser.y);
      var closeK = Math.max(0, Math.min(1, 1 - (gdist - K.CATCH_R) / 240));
      bog.close += (closeK - bog.close) * Math.min(1, dt * 6);
      var spK = Math.min(1, Core.chaserSpeed(sim) / K.CHASER_CAP);
      if (sim.time > K.CHASER_GRACE) bog.phase += dt * (8.5 + 4.0 * spK + 5.5 * closeK);
      // пыль из-под ног при беге
      if (sim.girl.moving) {
        dustT -= dt;
        if (dustT <= 0) {
          dustT = 0.09;
          particles.push({
            x: sim.girl.x + (Math.random() - 0.5) * 16, y: sim.girl.y - 3,
            vx: -sim.girl.vx * 0.10 + (Math.random() - 0.5) * 18,
            vy: -10 - Math.random() * 16,
            r: 1.6 + Math.random() * 2.0,
            life: 0.32, max: 0.32,
            col: 'rgba(170, 190, 235, 0.45)', star: false
          });
        }
      }
      // сердцебиение при близости (учащается при сближении)
      if (gdist < 320) {
        thumpT -= dt * (gdist < 170 ? 1.8 : 1.0);
        if (thumpT <= 0) { thumpT = 0.8; if (window.Snd) Snd.thump(); }
      } else { thumpT = 0.1; }
      // события сима → эффекты
      while (sim.events.length) {
        var ev = sim.events.shift();
        if (ev.type === 'collect') {
          var big = ev.kind === 'crown' || ev.kind === 'diamond';
          burst(ev.x, ev.y, big ? 20 : 10, ev.kind === 'diamond' ? '#9fe8ff' : (ev.kind === 'crown' ? '#ffe28a' : null));
          shake = Math.min(1, shake + (ev.kind === 'crown' ? 0.38 : (big ? 0.2 : 0.07)));
          if (big) stopT = Math.max(stopT, 0.035);
          if (window.Snd) { if (ev.kind === 'crown') Snd.crown(); else Snd.collect(ev.combo, ev.value); }
          popups.push({
            x: ev.x, y: ev.y - 16,
            text: '+' + ev.gain + (ev.combo >= 2 ? ' ×' + ev.combo : ''),
            life: 0.85, combo: ev.combo >= 2
          });
        } else if (ev.type === 'shout') {
          if (window.Snd) Snd.shout();
        } else if (ev.type === 'caught') {
          shake = 1;
          stopT = Math.max(stopT, 0.07);
          if (window.Snd) Snd.caught();
          burst(sim.girl.x, sim.girl.y - 60, 22, '#ffd0dc');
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
    if (shake > 0) shake = Math.max(0, shake - dtRaw * 1.5);

    // камера: держим девушку в центре экрана, не выходя за границы мира
    cam.x = Math.max(0, Math.min(WW - W, sim.girl.x - W / 2));
    cam.y = Math.max(0, Math.min(WH - H, sim.girl.y - H / 2));

    // --- рендер ---
    ctx.save();
    if (shake > 0) {
      var sh = shake * shake * 10;                 // trauma²: слабые подборы почти не трясут
      ctx.translate(Math.sin(gt * 67) * sh, Math.cos(gt * 53) * sh);
    }
    ctx.translate(-cam.x, -cam.y);
    drawBackground(gt);
    drawObstacles(gt);

    // украшения
    for (var i = 0; i < sim.items.length; i++) drawItem(sim.items[i], gt);

    // актёры: кто ниже по y — тот ближе к камере
    var actors = [];
    if (sim.state === 'ready') {
      // на старте Богдан стоит рядом — шутка читается до тапа
      actors.push({ y: sim.girl.y + 150, draw: function () {
        var ocx = sim.chaser.x, ocy = sim.chaser.y;
        sim.chaser.x = sim.girl.x + 112; sim.chaser.y = sim.girl.y + 150;
        drawBogdan(gt, false);
        sim.chaser.x = ocx; sim.chaser.y = ocy;
      } });
    } else {
      actors.push({ y: sim.chaser.y, draw: function () {
        drawBogdan(gt, sim.state === 'run' && sim.time > K.CHASER_GRACE);
      } });
    }
    actors.push({ y: sim.girl.y, draw: function () {
      G.drawGirl(ctx, sim.girl.x, sim.girl.y, GIRL_S, {
        moving: !!sim.girl.moving && sim.state === 'run',
        runT: sim.girl.runT, time: gt, vx: sim.girl.vx,
        speed: Math.hypot(sim.girl.vx, sim.girl.vy), rig: rig
      });
    } });
    actors.sort(function (a, b) { return a.y - b.y; });
    for (var a = 0; a < actors.length; a++) actors[a].draw();

    // облачко Богдана (не перекрывает девушку)
    bubbleInfo = null;
    if (sim.chaser.shoutText && sim.time < sim.chaser.shoutUntil) {
      var left = sim.chaser.shoutUntil - sim.time;
      var al = Math.max(0, Math.min(1, left / 0.35));
      bubbleInfo = placeBubble(sim.chaser.shoutText);
      drawBubble(bubbleInfo, sim.chaser.shoutText, al);
    }

    drawFx();
    ctx.restore();
    drawJoystick();
    drawThreat(gt);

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
  var BEST_SCORE_KEY = 'bogdan-best-score';
  var elCTime = document.getElementById('c-time');
  var elCCount = document.getElementById('c-count');
  var elCScore = document.getElementById('c-score');
  var elCBest = document.getElementById('c-best');
  var elCBestSub = document.getElementById('c-best-sub');

  function readNum(key) {
    try {
      var v = parseFloat(localStorage.getItem(key) || '0');
      return isFinite(v) && v > 0 ? v : 0;
    } catch (e) { return 0; }
  }
  function writeNum(key, v) {
    try { localStorage.setItem(key, String(v)); } catch (e) {}
  }
  function showStartBest() {
    var el = document.getElementById('start-best');
    if (!el) return;
    var bt = readNum(BEST_KEY), bs = readNum(BEST_SCORE_KEY);
    if (bt > 0) {
      el.textContent = 'Личный рекорд: ' + (bs > 0 ? Math.round(bs) + ' очков' : fmtTime(bt)) +
        (bs > 0 && bt > 0 ? ' · ' + fmtTime(bt) : '');
      el.hidden = false;
    } else {
      el.hidden = true;
    }
  }
  // цифры на карточке «набегают» до финального значения
  function animateValue(el, to, fmt, dur) {
    if (!el) return;
    el._animToken = (el._animToken || 0) + 1;
    var token = el._animToken;
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    el.textContent = fmt(0);
    function tick(now) {
      if (el._animToken !== token) return;
      var u = Math.min(1, (now - t0) / dur);
      var e = 1 - Math.pow(1 - u, 3);
      el.textContent = fmt(to * e);
      if (u < 1) requestAnimationFrame(tick);
      else el.textContent = fmt(to);
    }
    requestAnimationFrame(tick);
    setTimeout(function () { if (el._animToken === token) el.textContent = fmt(to); }, dur + 80);
  }

  function startGame() {
    if (sim.state !== 'ready') return;
    if (window.Snd) Snd.unlock();
    elStart.hidden = true;
    document.body.classList.add('playing');
    Core.start(sim);
    rig = G.createRig();
    shake = 0;
    bog.phase = 0; bog.close = 0; bubbleInfo = null;
  }

  function showCaught() {
    var t = sim.caughtAt;
    var prevBest = readNum(BEST_KEY);
    var prevScore = readNum(BEST_SCORE_KEY);
    var firstRun = prevBest === 0 && prevScore === 0;
    var isRecord = !firstRun && t > prevBest;
    var isScoreRecord = !firstRun && sim.score > prevScore && sim.score > 0;
    if (firstRun || isRecord) writeNum(BEST_KEY, t);
    if (firstRun || isScoreRecord) writeNum(BEST_SCORE_KEY, sim.score);

    animateValue(elCTime, t, fmtTime, 320);
    animateValue(elCCount, sim.count, function (v) { return String(Math.round(v)); }, 320);
    animateValue(elCScore, sim.score, function (v) { return String(Math.round(v)); }, 320);

    if (firstRun) {
      elCBest.innerHTML = '<span class="badge">Первый забег!</span>';
    } else if (isRecord || isScoreRecord) {
      if (window.Snd) Snd.record();
      elCBest.innerHTML = '<span class="badge">Новый рекорд!</span>' +
        (prevScore > 0 ? '<span class="prev">было ' + Math.round(prevScore) + ' оч.</span>' : '');
    } else {
      elCBest.textContent = prevScore > 0
        ? 'Рекорд: ' + Math.round(prevScore) + ' очков · ' + fmtTime(prevBest > 0 ? prevBest : t)
        : 'Рекорд: ' + fmtTime(prevBest > 0 ? prevBest : t);
    }
    var sub = [];
    if (firstRun) sub.push('рекорд: ' + fmtTime(t) + ' · ' + sim.score + ' очков');
    else if (isScoreRecord) sub.push('очки: ' + sim.score);
    else if (prevScore > 0) sub.push('лучший счёт: ' + Math.round(prevScore));
    if (sim.comboBest >= 2) sub.push('лучшее комбо ×' + sim.comboBest);
    elCBestSub.textContent = sub.join(' · ');

    elCaught.hidden = false;
    elCombo.classList.remove('on');
    hudCache.combo = 'off';
    clearJoy();

    btnShare.hidden = false;
    btnShare.textContent = 'Поделиться';
    btnShare.onclick = function () { shareResult(t); };
  }

  function shareResult(t) {
    var text = 'Я продержалась ' + fmtTime(t) + ', собрала украшений на ' + sim.score +
      (sim.comboBest >= 2 ? ' (комбо ×' + sim.comboBest + ')' : '') +
      ', а Богдан всё равно сказал: «' + Core.CATCH_LINE + '»!';
    var url = location.href;
    if (navigator.share) {
      navigator.share({ title: 'Не догонишь, Богдан!', text: text, url: url }).catch(function () {});
      return;
    }
    var done = function () {
      btnShare.textContent = 'Скопировано ✓';
      setTimeout(function () { btnShare.textContent = 'Поделиться'; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text + ' ' + url).then(done).catch(function () {});
      return;
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text + ' ' + url;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      done();
    } catch (err) {}
  }

  function resetGame() {
    elCaught.hidden = true;
    clearJoy();
    Core.reset(sim);
    sim.w = WW; sim.h = WH;
    rig = G.createRig();
    particles = []; popups = [];
    shake = 0; bog.phase = 0; bog.close = 0; bubbleInfo = null;
    elCombo.classList.remove('on');
    // стартуем сразу — кнопку «Ещё раз» нажали осознанно
    Core.start(sim);
    hudCache = { t: '', c: '', s: '', r: -1, combo: '' };
  }

  var elMute = document.getElementById('mute');
  if (elMute && window.Snd) {
    elMute.classList.toggle('off', Snd.isMuted());
    elMute.textContent = Snd.isMuted() ? '×' : '♪';
    elMute.addEventListener('click', function () {
      Snd.unlock();
      var mm = Snd.toggleMute();
      elMute.classList.toggle('off', mm);
      elMute.textContent = mm ? '×' : '♪';
    });
  }
  btnStart.addEventListener('click', startGame);
  elStart.addEventListener('pointerdown', function (e) {
    // тап в любом месте стартового экрана тоже начинает
    if (e.target === elStart) startGame();
  });
  btnAgain.addEventListener('click', resetGame);

  // ---------- ввод: плавающий джойстик ----------
  function pdown(e) {
    if (window.Snd) Snd.unlock();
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
  sim = Core.createSim({ w: WW, h: WH, safe: { top: 0, bottom: 0 }, headPad: HEAD_PAD });
  elHintEl.textContent = 'Касайся экрана в любом месте — девушка бежит за пальцем';
  showStartBest();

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
      combo: sim.combo, comboBest: sim.comboBest,
      girl: { x: sim.girl.x, y: sim.girl.y, moving: sim.girl.moving },
      chaser: { x: sim.chaser.x, y: sim.chaser.y },
      jy: rig.jy, items: sim.items.length,
      bubble: bubbleInfo ? { x: bubbleInfo.x, y: bubbleInfo.y, w: bubbleInfo.w, h: bubbleInfo.h } : null,
      bogdan: { phase: bog.phase, close: bog.close },
      caughtShown: !elCaught.hidden, startShown: !elStart.hidden,
      w: W, h: H,
      world: { w: WW, h: WH, scale: WORLD_SCALE },
      cam: { x: cam.x, y: cam.y }
    };
  };
  window.__game = {
    Core: Core, get sim() { return sim; },
    start: startGame, reset: resetGame, showCaught: showCaught
  };
})();
