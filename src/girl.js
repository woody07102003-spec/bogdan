/* girl.js — векторная героиня (по референсу: белая рубашка с воротником, белые брюки, бежевые
 * туфли-пеп-ту на каблуке, длинные волнистые каштановые волосы). Canvas 2D, без картинок.
 * Рисуется как billboard: ноги стоят в (x, y) — на экране это «пол». Плюс физика покачивания груди.
 * UMD: window.GirlDraw / require('./girl.js')
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GirlDraw = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var P = {
    skin: '#f2c8a6', skinSh: '#dda985', skinDk: '#c48f6b',
    blush: 'rgba(226, 110, 122, 0.22)',
    hair: '#5a3824', hairHi: '#7d5236', hairLt: '#a06e48',
    line: 'rgba(18, 12, 34, 0.9)',
    white: '#ffffff', whiteSh: '#d6dcf6', whiteDk: '#b3bce4',
    pants: '#f7f9ff', pantsSh: '#b9c2e8',
    shoe: '#cda27d', shoeSh: '#a67c5b', shoeDk: '#6f5038',
    lips: '#c17a7c', lipsHi: 'rgba(255, 224, 218, 0.65)',
    brow: '#3a2418', eye: '#3b2415',
    shadow: 'rgba(0, 0, 0, 0.45)'
  };

  var RUN_HZ = 1.55;          // цикл шагов в секунду (полный цикл = два шага)
  var A_BOB = 3.8;            // вертикальное покачивание корпуса, px

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smooth(a) { a = clamp(a, 0, 1); return a * a * (3 - 2 * a); }

  function createRig() {
    return { jy: 0, jv: 0, stepIdx: 0, prevP: 0, breath: 0, sway: 0, hair: 0, hx: 0, hv: 0 };
  }

  // шаг физики груди: пружина к цели «вниз, когда корпус пошёл вверх» + толчок на каждом шаге
  function updateRig(rig, dt, moving, runT, vx) {
    if (!(dt > 0)) return rig;
    dt = Math.min(dt, 0.05);
    var p = runT * RUN_HZ * Math.PI * 2;
    var bob = moving ? Math.abs(Math.sin(p)) * A_BOB : Math.sin(rig.breath * 2.1) * 0.6;
    rig.breath += dt;

    // толчок на каждой смене шага
    if (moving) {
      var si = Math.floor(p / Math.PI);
      if (si !== rig.stepIdx) {
        rig.stepIdx = si;
        rig.jv += 95;
      }
    } else {
      rig.stepIdx = Math.floor(p / Math.PI);
    }

    var target = moving ? (bob - A_BOB * 0.65) * 1.8 : Math.sin(rig.breath * 2.1) * 0.35;
    var K = 330, C = 8.0;
    rig.jv += (K * (target - rig.jy) - C * rig.jv) * dt;
    rig.jy += rig.jv * dt;
    if (rig.jy > 9) { rig.jy = 9; rig.jv *= -0.3; }
    if (rig.jy < -9) { rig.jy = -9; rig.jv *= -0.3; }

    // волосы/подол: лёгкое отставание от скорости
    rig.sway += (clamp((vx || 0) / 240, -1, 1) - rig.sway) * Math.min(1, dt * 8);
    rig.hair += (clamp(-(vx || 0) / 240, -1, 1) - rig.hair) * Math.min(1, dt * 6);
    rig.prevP = p;
    return rig;
  }

  function ell(ctx, x, y, rx, ry, rot) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, Math.PI * 2);
  }
  function fill(ctx, col) { ctx.fillStyle = col; ctx.fill(); }

  function capsule(ctx, x0, y0, x1, y1, w, col) {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  function shadow(ctx, x, y, s, spread) {
    var k = spread || 1;
    ctx.save();
    // неоновый ореол от фонарей под ногами
    var gl = ctx.createRadialGradient(x, y + 2 * s, 2, x, y + 2 * s, 30 * s);
    gl.addColorStop(0, 'rgba(120, 230, 255, 0.20)');
    gl.addColorStop(0.6, 'rgba(120, 230, 255, 0.07)');
    gl.addColorStop(1, 'rgba(120, 230, 255, 0)');
    ctx.fillStyle = gl;
    ell(ctx, x, y + 2 * s, 30 * s * k, 14 * s, 0);
    ctx.fill();
    ctx.fillStyle = P.shadow;
    ell(ctx, x, y + 2 * s, 21 * s * k, 7 * s, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ell(ctx, x, y + 2 * s, 12 * s * k, 4 * s, 0);
    ctx.fill();
    ctx.restore();
  }

  /* drawGirl(ctx, x, y, s, look)
   *   x,y — точка опоры (ступни), s — масштаб (1 ≈ 150 px),
   *   look = { moving, runT, time, vx, speed, rig }
   */
  function drawGirl(ctx, x, y, s, look) {
    look = look || {};
    var rig = look.rig || createRig();
    var moving = !!look.moving;
    var time = look.time || 0;
    var runT = look.runT || 0;
    var p = runT * RUN_HZ * Math.PI * 2;
    var vx = look.vx || 0;

    var mv = moving ? 1 : 0;
    var idle = 1 - mv;
    var s1 = Math.sin(p);
    var breathe = Math.sin(time * 1.9);
    var bob = moving ? Math.abs(s1) * A_BOB : breathe * 0.8;
    var lean = clamp(vx / 2100, -0.13, 0.13);
    var idleSway = Math.sin(time * 0.95) * 0.014 * idle;

    shadow(ctx, x, y, s, 1 + 0.08 * mv);

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.rotate(lean * 0.5 + idleSway);

    var jy = rig.jy;
    var hsway = Math.sin(p * 0.5) * 4.2 * mv + rig.sway * 4.5 + Math.sin(time * 1.4) * 1.6 * idle;

    // лёгкий перенос веса в покое + скрутка корпуса в беге
    var shift = Math.sin(time * 1.15) * 1.15 * idle;
    var twist = s1 * 0.9 * mv;
    var hipOffx = shift + twist * 0.45;
    var shOffx = -shift * 0.35 - twist * 0.85;

    var hipY = -73.0 - bob;
    var waistY = -88.5 - bob;
    var headY = -135.0 - bob * 0.94 + jy * 0.02;
    var headOffx = shOffx * 0.28 + Math.sin(time * 0.8) * 0.35 * idle;

    // ---------- волосы сзади: длинные, крупные волны до груди ----------
    ctx.save();
    ctx.fillStyle = P.hair;
    for (var hs = -1; hs <= 1; hs += 2) {
      var side = hs;
      var wv = hsway * 0.6 + Math.sin(p + side * 0.8) * 2.2 * mv + Math.sin(time * 1.2 + side * 0.7) * 1.4 * idle;
      ctx.beginPath();
      ctx.moveTo(headOffx + side * 11.0, headY - 5.0);
      ctx.bezierCurveTo(headOffx + side * 18.6, headY + 6,
        side * (20.6 + wv * 0.4), -110 - bob,
        side * (18.8 + wv * 0.9), -93 - bob);
      // волна у плеча
      ctx.bezierCurveTo(side * (14.8 + wv * 1.0), -88 - bob,
        side * (20.8 + wv * 1.2), -83 - bob,
        side * (15.4 + wv * 1.1), -76 - bob);
      ctx.quadraticCurveTo(side * (11.4 + wv * 0.5), -80 - bob, side * (11.2 + wv * 0.3), -87 - bob);
      ctx.bezierCurveTo(side * 12.4, -102 - bob, side * 11.0, -119 - bob, headOffx + side * 7.4, headY + 3.0);
      ctx.closePath();
      ctx.fill();
      // блик-прядь
      ctx.strokeStyle = P.hairHi;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.moveTo(headOffx + side * 15.2, headY + 6);
      ctx.quadraticCurveTo(side * (19.0 + wv * 0.3), -108 - bob, side * (17.4 + wv * 0.8), -86 - bob);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // локоны, спадающие на плечи (под одеждой, выглядывают по бокам)
    ctx.save();
    ctx.fillStyle = P.hair;
    for (var fs2 = -1; fs2 <= 1; fs2 += 2) {
      var sd = fs2;
      var wv2 = hsway * 0.5 + Math.sin(p + sd) * 1.6 * mv;
      ctx.beginPath();
      ctx.moveTo(headOffx + sd * 10.8, headY + 3.0);
      ctx.bezierCurveTo(headOffx + sd * 13.2, headY + 11,
        sd * (13.8 + wv2 * 0.3), -108 - bob,
        sd * (12.0 + wv2 * 0.7), -93 - bob);
      ctx.quadraticCurveTo(sd * (10.0 + wv2), -90 - bob, sd * (9.4 + wv2 * 0.5), -97 - bob);
      ctx.bezierCurveTo(sd * 9.4, -106 - bob, sd * 9.4, -116 - bob, headOffx + sd * 8.4, headY + 5.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // ---------- ноги: белые брюки (зауженные, укороченные) + бежевые пеп-ту ----------
    function drawLeg(side, lift) {
      lift = smooth(lift);
      var wide = idle * 2.2;                                  // в покое ноги шире
      var hipX = side * 6.0 + hipOffx;
      var hipJY = hipY + 1.4;
      var kneeX = side * (7.2 + lift * 1.6 + wide * 0.35) + hipOffx * 0.55;
      var kneeY = -41.6 - bob * 0.30 - lift * 8.6;
      var ankX = side * (8.2 - lift * 1.4 + wide) + hipOffx * 0.2;
      var ankY = -7.4 - lift * 23.0 - (1 - lift) * bob * 0.10;
      // контур, потом брюки: бедро и зауженная голень
      capsule(ctx, hipX, hipJY, kneeX, kneeY, 15.0, P.line);
      capsule(ctx, kneeX, kneeY, ankX, ankY, 10.6, P.line);
      capsule(ctx, hipX, hipJY, kneeX, kneeY, 13.4, P.pants);
      capsule(ctx, kneeX, kneeY, ankX, ankY, 9.0, P.pants);
      // тень по внутренней стороне
      ctx.save();
      ctx.globalAlpha = 0.55;
      capsule(ctx, hipX - side * 3.6, hipJY, kneeX - side * 3.0, kneeY, 3.0, P.pantsSh);
      capsule(ctx, kneeX - side * 2.4, kneeY, ankX - side * 2.2, ankY, 2.2, P.pantsSh);
      ctx.restore();
      // складка у колена
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = P.pantsSh;
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(kneeX - side * 2.4, kneeY - 0.8);
      ctx.quadraticCurveTo(kneeX, kneeY + 0.6, kneeX + side * 2.2, kneeY - 0.4);
      ctx.stroke();
      ctx.restore();
      // щиколотка (кожа)
      capsule(ctx, ankX, ankY, ankX + side * 0.4, ankY + 4.0, 6.0, P.skin);
      // туфля пеп-ту на платформе с каблуком
      ctx.save();
      ctx.translate(ankX, ankY);
      ctx.rotate(side * (0.05 + lift * 0.32));
      ctx.scale(1.22, 1.22);
      // каблук-шпилька сзади
      ctx.fillStyle = P.shoeDk;
      ctx.beginPath();
      ctx.moveTo(-side * 0.4, 2.0);
      ctx.lineTo(-side * 2.2, 2.0);
      ctx.lineTo(-side * 1.5, 7.8);
      ctx.lineTo(-side * 0.4, 7.8);
      ctx.closePath();
      ctx.fill();
      // платформа-подошва (перед)
      ctx.fillStyle = P.shoeSh;
      ctx.beginPath();
      ctx.ellipse(side * 2.0, 4.9, 7.4, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      // носок-лодочка (вытянутый)
      ctx.fillStyle = P.shoe;
      ctx.beginPath();
      ctx.moveTo(-side * 1.8, 3.2);
      ctx.quadraticCurveTo(-side * 0.4, -0.8, side * 2.8, -0.2);
      ctx.quadraticCurveTo(side * 7.6, 0.4, side * 9.2, 3.0);
      ctx.quadraticCurveTo(side * 8.6, 4.8, side * 4.0, 4.6);
      ctx.quadraticCurveTo(side * 0.6, 4.6, -side * 1.8, 3.2);
      ctx.closePath();
      ctx.fill();
      // пеп-ту: открытый носок с пальцами
      ctx.fillStyle = P.skinSh;
      ctx.beginPath();
      ctx.ellipse(side * 4.8, 3.2, 2.2, 1.4, side * 0.25, 0, Math.PI * 2);
      ctx.fill();
      // блик
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath();
      ctx.ellipse(side * 1.0, 1.0, 2.6, 1.1, side * -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    var liftL = Math.max(0, s1) * mv + 0.10 * idle;
    var liftR = Math.max(0, -s1) * mv + 0.02 * idle;
    drawLeg(-1, liftL);
    drawLeg(1, liftR);

    // ---------- брюки: высокая посадка (пояс) ----------
    ctx.save();
    ctx.fillStyle = P.pants;
    ctx.beginPath();
    ctx.moveTo(hipOffx - 8.8, waistY - 1.2);
    ctx.lineTo(hipOffx + 8.8, waistY - 1.2);
    ctx.quadraticCurveTo(hipOffx + 10.6, -78 - bob, hipOffx + 6.6, hipY + 2);
    ctx.lineTo(hipOffx - 6.6, hipY + 2);
    ctx.quadraticCurveTo(hipOffx - 10.6, -78 - bob, hipOffx - 8.8, waistY - 1.2);
    ctx.closePath();
    ctx.fill();
    // пояс
    ctx.fillStyle = P.pantsSh;
    ctx.beginPath();
    ctx.moveTo(hipOffx - 8.9, waistY - 1.8);
    ctx.lineTo(hipOffx + 8.9, waistY - 1.8);
    ctx.lineTo(hipOffx + 8.8, waistY + 1.4);
    ctx.quadraticCurveTo(hipOffx, waistY + 2.4, hipOffx - 8.8, waistY + 1.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // ---------- блуза: торс (белая, свободная, заправлена) ----------
    ctx.save();
    ctx.fillStyle = P.white;
    ctx.beginPath();
    ctx.moveTo(shOffx - 13.6, -114.4 - bob);
    ctx.bezierCurveTo(shOffx - 12.8, -104 - bob, hipOffx - 10.4, -99 - bob, hipOffx - 8.9, waistY - 1.4);
    ctx.lineTo(hipOffx + 8.9, waistY - 1.4);
    ctx.bezierCurveTo(hipOffx + 10.4, -99 - bob, shOffx + 12.8, -104 - bob, shOffx + 13.6, -114.4 - bob);
    ctx.quadraticCurveTo(shOffx, -120.0 - bob, shOffx - 13.6, -114.4 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = P.line;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // мягкие тени по бокам
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = P.whiteSh;
    ctx.beginPath();
    ctx.moveTo(shOffx - 13.2, -113.4 - bob);
    ctx.bezierCurveTo(shOffx - 12.2, -104 - bob, hipOffx - 9.8, -99 - bob, hipOffx - 8.4, waistY - 1.6);
    ctx.lineTo(hipOffx - 6.6, waistY - 1.6);
    ctx.bezierCurveTo(hipOffx - 7.8, -100 - bob, shOffx - 10.4, -105 - bob, shOffx - 11.2, -113.8 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // V-вырез: кожа у шеи
    ctx.fillStyle = P.skin;
    ctx.beginPath();
    ctx.moveTo(shOffx - 5.0, -118.0 - bob);
    ctx.lineTo(shOffx + 5.0, -118.0 - bob);
    ctx.lineTo(shOffx * 0.25, -105.2 - bob);
    ctx.closePath();
    ctx.fill();

    // воротник: два отложных уголка
    ctx.fillStyle = P.white;
    ctx.strokeStyle = P.whiteDk;
    ctx.lineWidth = 0.9;
    for (var cs = -1; cs <= 1; cs += 2) {
      ctx.beginPath();
      ctx.moveTo(shOffx + cs * 6.6, -119.8 - bob);
      ctx.lineTo(shOffx + cs * 1.2, -117.6 - bob);
      ctx.lineTo(shOffx + cs * 6.0, -109.8 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // грудь под блузой: два эллипса на пружине (jy)
    var bx = 5.9, by = -104.2 - bob;
    function bump(side, dy, rad) {
      var cx = side * bx + side * (twist * 0.35);
      var cy = by + dy;
      var g = ctx.createRadialGradient(cx - 1.8, cy - 2.8, 0.4, cx, cy, rad * 1.18);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.7, '#f8f9fd');
      g.addColorStop(1, '#dfe2ee');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rad, rad * 0.96, side * 0.08, 0, Math.PI * 2);
      ctx.fill();
      // мягкая нижняя тень-складка
      ctx.strokeStyle = 'rgba(150, 155, 184, 0.28)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 0.8, rad * 0.92, rad * 0.84, side * 0.08, 0.42 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
    }
    bump(-1, jy * 1.0, 6.4);
    bump(1, jy * 0.86, 6.6);

    // планка с пуговицами
    ctx.strokeStyle = 'rgba(186, 190, 212, 0.85)';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shOffx * 0.25, -105.4 - bob);
    ctx.lineTo(hipOffx * 0.2, waistY - 1.4);
    ctx.stroke();
    for (var bi = 0; bi < 4; bi++) {
      var btnY = -101.2 + bi * 4.4 - bob * (1 - bi * 0.1);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(168, 172, 196, 0.95)';
      ctx.beginPath();
      ctx.arc(hipOffx * 0.2 * (bi / 3), btnY, 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // нижняя кромка блузы над поясом
    ctx.strokeStyle = P.whiteDk;
    ctx.lineWidth = 1.0;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(hipOffx - 8.9, waistY - 1.5);
    ctx.quadraticCurveTo(hipOffx, waistY - 0.4, hipOffx + 8.9, waistY - 1.5);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();

    // ---------- руки: белые рукава с подвёрнутыми манжетами ----------
    function drawArm(side, u) {
      var shX = side * 12.6 + shOffx;
      var shY = -112.8 - bob;
      var elX, elY, wrX, wrY;
      if (moving) {
        var fwd = smooth(Math.max(0, u));
        var back = smooth(Math.max(0, -u));
        elX = shX + side * (3.0 + back * 1.2 - fwd * 0.3);
        elY = -96.0 - bob + back * 1.4 - fwd * 1.2;
        wrX = shX + side * (1.4 + back * 2.8 - fwd * 0.1);
        wrY = -86.4 - bob + back * 4.4 - fwd * 16.2;
      } else if (side === 1) {
        // покой (как на фото): правая рука поднята, кисть у плеча
        elX = shX + 5.0;
        elY = -100.4 - bob;
        wrX = shX + 4.4;
        wrY = -115.4 - bob + Math.sin(time * 1.1) * 0.5;
      } else {
        // левая рука согнута и лежит поперёк, на уровне талии
        elX = shX - 4.6;
        elY = -98.6 - bob;
        wrX = 1.0 + hipOffx;
        wrY = -95.2 - bob + Math.sin(time * 1.1) * 0.4;
      }
      // контур рукава
      capsule(ctx, shX, shY, elX, elY, 9.0, P.line);
      capsule(ctx, elX, elY, elX + (wrX - elX) * 0.45, elY + (wrY - elY) * 0.45, 7.4, P.line);
      // рукав: плечо → локоть
      capsule(ctx, shX, shY, elX, elY, 7.6, P.white);
      // предплечье: рукав до 45%, потом открытая кожа
      var cut = 0.45;
      var mx = elX + (wrX - elX) * cut, my = elY + (wrY - elY) * cut;
      capsule(ctx, elX, elY, mx, my, 6.2, P.white);
      // манжета (подвёрнутый рукав)
      capsule(ctx, mx - (wrX - elX) * 0.10, my - (wrY - elY) * 0.10,
        mx + (wrX - elX) * 0.08, my + (wrY - elY) * 0.08, 7.4, P.whiteSh);
      // предплечье и ладонь
      capsule(ctx, mx, my, wrX, wrY, 4.6, P.skin);
      // тень на рукаве
      ctx.save();
      ctx.globalAlpha = 0.35;
      capsule(ctx, shX + side * 1.9, shY + 1.2, elX + side * 1.5, elY + 0.6, 2.2, P.whiteSh);
      ctx.restore();
      // кисть
      ctx.fillStyle = P.skin;
      ctx.beginPath();
      ctx.arc(wrX, wrY - 1.4, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }
    var swingL = moving ? -s1 * 0.95 : 0;
    var swingR = moving ? s1 * 0.95 : 0;
    drawArm(-1, swingL);
    drawArm(1, swingR);

    // ---------- шея и голова ----------
    ctx.fillStyle = P.skinSh;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-3.2 + headOffx * 0.5, -124.4 - bob, 6.4, 10.2, 2.4);
    else ctx.rect(-3.2 + headOffx * 0.5, -124.4 - bob, 6.4, 10.2);
    ctx.fill();
    ctx.fillStyle = P.skin;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-2.8 + headOffx * 0.5, -124.8 - bob, 5.6, 9.8, 2.2);
    else ctx.rect(-2.8 + headOffx * 0.5, -124.8 - bob, 5.6, 9.8);
    ctx.fill();

    // волосы: шапка (за лицом)
    ctx.fillStyle = P.hair;
    ell(ctx, headOffx, headY - 2.6, 13.8, 13.2, 0);
    ctx.fill();

    // уши
    ctx.fillStyle = P.skinSh;
    ell(ctx, headOffx - 10.0, headY + 2.6, 1.9, 2.5, 0); ctx.fill();
    ell(ctx, headOffx + 10.0, headY + 2.6, 1.9, 2.5, 0); ctx.fill();

    // лицо + подбородок
    ctx.fillStyle = P.skin;
    ell(ctx, headOffx, headY + 1.8, 10.0, 11.2, 0);
    ctx.fill();
    ell(ctx, headOffx, headY + 6.8, 6.4, 5.8, 0);
    ctx.fill();
    // мягкая тень по краям лица (объём)
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = P.skinSh;
    ell(ctx, headOffx + 7.2, headY + 3.4, 2.6, 7.4, 0.18);
    ctx.fill();
    ctx.restore();

    // румянец
    ctx.fillStyle = P.blush;
    ell(ctx, headOffx - 6.6, headY + 5.6, 2.5, 1.35, 0); ctx.fill();
    ell(ctx, headOffx + 6.6, headY + 5.6, 2.5, 1.35, 0); ctx.fill();

    // носик
    ctx.strokeStyle = P.skinDk;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(headOffx + 0.1, headY + 3.2);
    ctx.quadraticCurveTo(headOffx + 1.0, headY + 4.4, headOffx + 0.1, headY + 4.9);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // губы: бантик + блик (розово-нюдовые)
    var ly = headY + 7.2;
    ctx.fillStyle = P.lips;
    ctx.beginPath();
    ctx.moveTo(headOffx - 3.5, ly + 0.5);
    ctx.quadraticCurveTo(headOffx - 1.9, ly - 0.7, headOffx - 0.4, ly - 0.1);
    ctx.quadraticCurveTo(headOffx, ly + 0.2, headOffx + 0.4, ly - 0.1);
    ctx.quadraticCurveTo(headOffx + 1.9, ly - 0.7, headOffx + 3.5, ly + 0.5);
    ctx.quadraticCurveTo(headOffx + 2.0, ly + 3.7, headOffx, ly + 3.9);
    ctx.quadraticCurveTo(headOffx - 2.0, ly + 3.7, headOffx - 3.5, ly + 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = P.lipsHi;
    ell(ctx, headOffx + 0.2, ly + 2.2, 1.35, 0.65, 0);
    ctx.fill();

    // глаза (карие), ресницы, брови
    var eyeY = headY + 1.4;
    for (var es = -1; es <= 1; es += 2) {
      var exx = headOffx + es * 4.5;
      // белок
      ctx.fillStyle = '#ffffff';
      ell(ctx, exx, eyeY, 2.5, 1.55, es * 0.08); ctx.fill();
      // радужка
      ctx.fillStyle = P.eye;
      ell(ctx, exx, eyeY + 0.15, 1.5, 1.5, 0); ctx.fill();
      // зрачок и блик
      ctx.fillStyle = '#1a100a';
      ell(ctx, exx, eyeY + 0.2, 0.72, 0.72, 0); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ell(ctx, exx - 0.55, eyeY - 0.35, 0.45, 0.45, 0); ctx.fill();
      // верхнее веко / ресницы
      ctx.strokeStyle = P.brow;
      ctx.lineWidth = 1.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(exx - es * 2.5, eyeY - 1.1);
      ctx.quadraticCurveTo(exx, eyeY - 2.3, exx + es * 2.7, eyeY - 1.3);
      ctx.stroke();
      // бровь
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(exx - es * 2.8, eyeY - 4.6);
      ctx.quadraticCurveTo(exx, eyeY - 5.9, exx + es * 2.9, eyeY - 5.0);
      ctx.stroke();
    }

    // ---------- волосы спереди: пробор, пряди у лица + локоны на плечах ----------
    ctx.fillStyle = P.hair;
    for (var fs = -1; fs <= 1; fs += 2) {
      var fside = fs;
      // «занавеска» от пробора к вискам
      ctx.beginPath();
      ctx.moveTo(headOffx + fside * 0.3, headY - 12.8);
      ctx.quadraticCurveTo(headOffx + fside * 13.0, headY - 12.2, headOffx + fside * 14.8, headY - 1.8);
      ctx.quadraticCurveTo(headOffx + fside * 15.0, headY + 5.0, headOffx + fside * 12.2, headY + 10.0);
      ctx.quadraticCurveTo(headOffx + fside * 10.2, headY + 4.0, headOffx + fside * 9.8, headY - 1.0);
      ctx.quadraticCurveTo(headOffx + fside * 6.8, headY - 8.8, headOffx + fside * 0.3, headY - 12.8);
      ctx.closePath();
      ctx.fill();
    }
    // блик на макушке (от пробора)
    ctx.strokeStyle = P.hairHi;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(headOffx - 5.6, headY - 10.6);
    ctx.quadraticCurveTo(headOffx - 1.6, headY - 13.2, headOffx + 2.0, headY - 12.4);
    ctx.stroke();
    ctx.strokeStyle = P.hairLt;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(headOffx + 3.4, headY - 11.4);
    ctx.quadraticCurveTo(headOffx + 7.2, headY - 10.4, headOffx + 10.2, headY - 6.8);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  return {
    P: P, RUN_HZ: RUN_HZ, A_BOB: A_BOB,
    createRig: createRig, updateRig: updateRig, drawGirl: drawGirl, shadow: shadow
  };
});
