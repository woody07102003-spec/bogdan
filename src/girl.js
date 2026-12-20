/* girl.js — векторная героиня («худая современная красотка»): Canvas 2D, без картинок.
 * Рисуется как billboard: ноги стоят в (x, y) — на экране это «пол». Плюс физика покачивания груди.
 * UMD: window.GirlDraw / require('./girl.js')
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GirlDraw = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var P = {
    skin: '#f3c6a3', skinSh: '#dfa984', skinDk: '#c7906c',
    blush: 'rgba(226, 90, 110, 0.24)',
    hair: '#2a1a17', hairHi: '#4b2f27', hairLt: '#6b4338',
    top: '#ffffff', topSh: '#e3d6d1', topGlow: '#fffdfb',
    skirt: '#e23a5e', skirtSh: '#b62b4a', skirtHi: '#ff6f8e',
    shoe: '#ffffff', shoeSh: '#d9cfcb', sole: '#33292a',
    glass: '#17171c', glassHi: 'rgba(255,255,255,0.45)',
    lips: '#d81f47', lipsHi: 'rgba(255, 190, 205, 0.65)', gold: '#f0bd45', goldHi: '#ffe9a8',
    shadow: 'rgba(90, 60, 40, 0.16)'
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
    ctx.fillStyle = P.shadow;
    ell(ctx, x, y + 2 * s, 21 * s * k, 7 * s, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(70, 45, 30, 0.12)';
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
    var speed = Math.abs(look.speed !== undefined ? look.speed : vx);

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

    // ---------- волосы сзади ----------
    ctx.save();
    ctx.fillStyle = P.hair;
    for (var hs = -1; hs <= 1; hs += 2) {
      var side = hs;
      var wave = hsway * 0.55 + Math.sin(p + side * 0.8) * 2.2 * mv;
      ctx.beginPath();
      ctx.moveTo(side * 11.4, headY - 3.2);
      ctx.bezierCurveTo(side * (18.6 + wave * 0.2), headY + 11, side * (20.8 + wave * 0.5), -106 - bob, side * (18.2 + hsway), -79 - bob);
      ctx.quadraticCurveTo(side * (14.4 + hsway), -73.5 - bob, side * (11.2 + hsway * 0.45), -82 - bob);
      ctx.bezierCurveTo(side * 12.2, -100 - bob, side * 11.2, -117 - bob, side * 7.8, headY + 4);
      ctx.closePath();
      ctx.fill();
      // блик-прядь
      ctx.strokeStyle = P.hairHi;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.moveTo(side * 15.2, headY + 8);
      ctx.quadraticCurveTo(side * (18.2 + hsway * 0.3), -106 - bob, side * (16.6 + hsway * 0.8), -84 - bob);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // хвост-пони: свисает справа за плечом и качается с фазой
    var pTail = Math.sin(p + 0.9) * 5.2 * mv + Math.sin(time * 1.3) * 2.2 * idle - hsway * 0.75;
    ctx.beginPath();
    ctx.moveTo(10.4, headY - 7.6);
    ctx.bezierCurveTo(19.6 + pTail * 0.4, headY - 1.4, 23.8 + pTail * 0.8, -124 - bob, 21.8 + pTail, -104 - bob);
    ctx.quadraticCurveTo(20.6 + pTail, -95 - bob, 16.0 + pTail * 0.85, -91 - bob);
    ctx.quadraticCurveTo(14.2 + pTail * 0.5, -103 - bob, 14.6 + pTail * 0.35, -120 - bob);
    ctx.bezierCurveTo(14.6 + pTail * 0.2, -128 - bob, 11.6, headY - 6.0, 8.6, headY - 8.8);
    ctx.closePath();
    ctx.fill();
    // резинка-заколка
    ctx.fillStyle = P.gold;
    ell(ctx, 12.2, headY - 7.8, 1.9, 1.9, 0);
    ctx.fill();
    ctx.fillStyle = P.goldHi;
    ell(ctx, 11.6, headY - 8.3, 0.75, 0.75, 0);
    ctx.fill();
    ctx.restore();

    // ---------- ноги ----------
    function drawLeg(side, lift) {
      lift = smooth(lift);
      var hipX = side * 5.4 + hipOffx;
      var hipJY = hipY + 1.6;
      var kneeX = side * (6.3 + lift * 1.6) + hipOffx * 0.55;
      var kneeY = -41.6 - bob * 0.30 - lift * 8.6;
      var ankX = side * (7.3 - lift * 1.5) + hipOffx * 0.2;
      var ankY = -7.2 - lift * 25.0 - (1 - lift) * bob * 0.10;
      // бедро
      capsule(ctx, hipX, hipJY, kneeX, kneeY, 11.4, P.skin);
      // голень (тоньше)
      capsule(ctx, kneeX, kneeY, ankX, ankY, 8.2, P.skin);
      // тень на внутренней стороне бедра
      ctx.save();
      ctx.globalAlpha = 0.26;
      capsule(ctx, hipX - side * 3.2, hipJY, kneeX - side * 2.8, kneeY, 3.6, P.skinSh);
      ctx.restore();
      // колено-блик
      ctx.save();
      ctx.globalAlpha = 0.55;
      ell(ctx, kneeX + side * 1.0, kneeY - 0.4, 2.0, 2.4, 0);
      fill(ctx, P.skin);
      ctx.restore();
      // кроссовок
      ctx.save();
      ctx.translate(ankX, ankY);
      ctx.rotate(side * (0.05 + lift * 0.34));
      ctx.fillStyle = P.shoe;
      ctx.beginPath();
      ctx.ellipse(side * 1.7, 2.2, 7.2, 5.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.shoeSh;
      ctx.beginPath();
      ctx.ellipse(side * 1.7, 4.1, 7.2, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.sole;
      ctx.beginPath();
      ctx.ellipse(side * 1.7, 5.8, 6.8, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // красная полоска-язычок
      ctx.fillStyle = P.skirt;
      ctx.beginPath();
      ctx.ellipse(side * 1.7, 1.3, 3.0, 1.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    var liftL = Math.max(0, s1) * mv + 0.10 * idle;
    var liftR = Math.max(0, -s1) * mv + 0.02 * idle;
    drawLeg(-1, liftL);
    drawLeg(1, liftR);

    // ---------- юбка ----------
    var hemSway = -hsway * 0.5 + Math.sin(p + 0.7) * 2.0 * mv;
    var hemLift = Math.max(0, Math.sin(p * 2 + 0.5)) * 1.5 * mv;
    ctx.save();
    ctx.fillStyle = P.skirt;
    ctx.beginPath();
    ctx.moveTo(hipOffx - 8.2, waistY - 1.0);
    ctx.quadraticCurveTo(hipOffx - 12.4, -76 - bob, -16.4 + hemSway, -61.5 - bob * 0.2 - hemLift);
    ctx.quadraticCurveTo(-8 + hemSway * 0.5, -58.6 - bob * 0.2 - hemLift * 0.5, hemSway * 0.4, -58.2 - bob * 0.2);
    ctx.quadraticCurveTo(8 + hemSway * 0.5, -58.6 - bob * 0.2 - hemLift * 0.5, 16.4 + hemSway, -61.5 - bob * 0.2 - hemLift);
    ctx.quadraticCurveTo(hipOffx + 12.4, -76 - bob, hipOffx + 8.2, waistY - 1.0);
    ctx.closePath();
    ctx.fill();
    // складки
    ctx.strokeStyle = P.skirtSh;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(hipOffx - 4.4, waistY + 2.6); ctx.quadraticCurveTo(-6.6, -74 - bob, -8.4 + hemSway * 0.6, -60.6 - bob * 0.2 - hemLift * 0.6);
    ctx.moveTo(hipOffx + 0.1, waistY + 2.6); ctx.quadraticCurveTo(0.4, -74 - bob, hemSway * 0.5, -59.6 - bob * 0.2 - hemLift * 0.3);
    ctx.moveTo(hipOffx + 4.6, waistY + 2.6); ctx.quadraticCurveTo(6.8, -74 - bob, 8.6 + hemSway * 0.6, -60.6 - bob * 0.2 - hemLift * 0.6);
    ctx.stroke();
    // блик по подолу
    ctx.strokeStyle = P.skirtHi;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-14.2 + hemSway * 0.8, -63 - bob * 0.2 - hemLift);
    ctx.quadraticCurveTo(-7 + hemSway * 0.5, -60.6 - bob * 0.2 - hemLift * 0.5, hemSway * 0.4, -60.2 - bob * 0.2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // поясок
    ctx.fillStyle = P.skirtSh;
    ctx.beginPath();
    ctx.moveTo(hipOffx - 8.3, waistY - 1.6);
    ctx.lineTo(hipOffx + 8.3, waistY - 1.6);
    ctx.lineTo(hipOffx + 8.0, waistY + 1.9);
    ctx.quadraticCurveTo(hipOffx, waistY + 3.0, hipOffx - 8.0, waistY + 1.9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // ---------- торс (песочные часы) ----------
    ctx.save();
    ctx.fillStyle = P.skin;
    ctx.beginPath();
    ctx.moveTo(shOffx - 13.0, -114.4 - bob);
    ctx.bezierCurveTo(shOffx - 11.4, -106 - bob, hipOffx - 8.4, -100 - bob, hipOffx - 7.4, waistY);
    ctx.lineTo(hipOffx + 7.4, waistY);
    ctx.bezierCurveTo(hipOffx + 8.4, -100 - bob, shOffx + 11.4, -106 - bob, shOffx + 13.0, -114.4 - bob);
    ctx.quadraticCurveTo(shOffx, -119.4 - bob, shOffx - 13.0, -114.4 - bob);
    ctx.closePath();
    ctx.fill();
    // тени по бокам талии и под грудью
    ctx.fillStyle = P.skinSh;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.moveTo(hipOffx - 7.6, waistY + 0.6);
    ctx.quadraticCurveTo(-4.6, -84 - bob, 0, -84 - bob);
    ctx.quadraticCurveTo(4.6, -84 - bob, hipOffx + 7.6, waistY + 0.6);
    ctx.closePath();
    ctx.fill();
    // ключицы
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = P.skinSh;
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shOffx - 7.2, -113.4 - bob); ctx.quadraticCurveTo(shOffx - 4.4, -112.0 - bob, shOffx - 2.6, -113.2 - bob);
    ctx.moveTo(shOffx + 7.2, -113.4 - bob); ctx.quadraticCurveTo(shOffx + 4.4, -112.0 - bob, shOffx + 2.6, -113.2 - bob);
    ctx.stroke();
    ctx.restore();

    // ---------- топ ----------
    ctx.save();
    ctx.fillStyle = P.top;
    ctx.beginPath();
    ctx.moveTo(shOffx - 13.1, -114.2 - bob);
    ctx.quadraticCurveTo(shOffx - 12.6, -101 - bob, hipOffx - 8.4, -93.4 - bob);
    ctx.quadraticCurveTo(0, -89.4 - bob, hipOffx + 8.4, -93.4 - bob);
    ctx.quadraticCurveTo(shOffx + 12.6, -101 - bob, shOffx + 13.1, -114.2 - bob);
    ctx.quadraticCurveTo(shOffx, -118.8 - bob, shOffx - 13.1, -114.2 - bob);
    ctx.closePath();
    ctx.fill();
    // лямки-бретельки
    ctx.strokeStyle = P.top;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shOffx - 6.4, -116.0 - bob); ctx.lineTo(shOffx - 7.0, -121.4 - bob);
    ctx.moveTo(shOffx + 6.4, -116.0 - bob); ctx.lineTo(shOffx + 7.0, -121.4 - bob);
    ctx.stroke();

    // грудь: два эллипса на пружине (r ~6.5), двигаются чуть по-разному
    var bx = 5.9, by = -104.2 - bob;
    // мягкая тень на коже под ними (следует за прыжком)
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = P.skinSh;
    ell(ctx, -bx, by + 6.4 + jy * 0.8, 5.4, 2.1, 0); ctx.fill();
    ell(ctx, bx, by + 6.4 + jy * 0.74, 5.4, 2.1, 0); ctx.fill();
    ctx.restore();
    function breast(side, dy, rad) {
      var cx = side * bx + highSide(side), cy = by + dy;
      var g = ctx.createRadialGradient(cx - 1.8, cy - 2.8, 0.4, cx, cy, rad * 1.18);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.72, '#fdf8f5');
      g.addColorStop(1, '#f3e6e0');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rad, rad * 0.96, side * 0.08, 0, Math.PI * 2);
      ctx.fill();
      // мягкая нижняя тень-складка
      ctx.strokeStyle = 'rgba(184, 132, 112, 0.22)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 0.8, rad * 0.92, rad * 0.84, side * 0.08, 0.42 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
    }
    function highSide(side) { return side * (twist * 0.35); }
    breast(-1, jy * 1.0, 6.4);
    breast(1, jy * 0.86, 6.6);
    // ложбинка
    ctx.strokeStyle = 'rgba(190, 140, 120, 0.3)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(0, by - 4.0 + jy * 0.5);
    ctx.lineTo(0, by + 1.0 + jy * 0.94);
    ctx.stroke();
    // нижняя кромка топа
    ctx.strokeStyle = P.topSh;
    ctx.lineWidth = 1.0;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.moveTo(hipOffx - 8.2, -93.0 - bob + jy * 0.12);
    ctx.quadraticCurveTo(0, -89.2 - bob + jy * 0.12, hipOffx + 8.2, -93.0 - bob + jy * 0.12);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();

    // ---------- руки ----------
    function drawArm(side, u) {
      var out = 0.9 * idle;
      var shX = side * 12.0 + shOffx;
      var shY = -112.6 - bob;
      var elX, elY, wrX, wrY;
      if (moving) {
        var fwd = smooth(Math.max(0, u));
        var back = smooth(Math.max(0, -u));
        elX = shX + side * (3.0 + back * 1.2 - fwd * 0.3);
        elY = -96.0 - bob + back * 1.4 - fwd * 1.2;
        wrX = shX + side * (1.4 + back * 2.8 - fwd * 0.1);
        wrY = -86.4 - bob + back * 4.4 - fwd * 16.2;
      } else if (side === 1) {
        // покой: правая рука на бедре — лёгкая поза с характером
        elX = shX + 4.8;
        elY = -94.6 - bob;
        wrX = 9.4 + hipOffx;
        wrY = -85.8 - bob;
      } else {
        // левая рука свободно опущена
        var br = Math.sin(time * 1.1) * 0.6;
        elX = shX + side * (3.4 + out);
        elY = -95.8 - bob + br * 0.4;
        wrX = shX + side * (2.6 + out);
        wrY = -81.8 - bob + br;
      }
      // плечо
      capsule(ctx, shX, shY, elX, elY, 6.6, P.skin);
      // предплечье
      capsule(ctx, elX, elY, wrX, wrY, 5.4, P.skin);
      // тень на плече
      ctx.save();
      ctx.globalAlpha = 0.22;
      capsule(ctx, shX + side * 1.6, shY + 1.2, elX + side * 1.4, elY + 0.6, 2.2, P.skinSh);
      ctx.restore();
      // ладонь
      ctx.fillStyle = P.skin;
      ctx.beginPath();
      ctx.arc(wrX, wrY - 1.4, 3.2, 0, Math.PI * 2);
      ctx.fill();
      // браслет
      ctx.strokeStyle = P.gold;
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(wrX - side * 2.6, wrY + 1.6);
      ctx.lineTo(wrX + side * 2.6, wrY + 0.2);
      ctx.stroke();
    }
    var swingL = moving ? -s1 * 0.95 : Math.sin(time * 1.1) * 0.06;
    var swingR = moving ? s1 * 0.95 : Math.sin(time * 1.1 + 0.6) * 0.06;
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
    ell(ctx, headOffx, headY - 2.6, 13.6, 13.0, 0);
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

    // губы: бантик + блик
    var gy = headY + 0.9;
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

    // очки-«кошачий глаз»
    ctx.fillStyle = P.glass;
    function lens(side) {
      ctx.beginPath();
      ctx.moveTo(headOffx + side * 2.1, gy - 2.2);
      ctx.bezierCurveTo(headOffx + side * 4.6, gy - 4.3, headOffx + side * 8.4, gy - 4.6, headOffx + side * 11.2, gy - 4.2);
      ctx.lineTo(headOffx + side * 12.1, gy - 3.0);
      ctx.quadraticCurveTo(headOffx + side * 11.3, gy + 2.0, headOffx + side * 7.8, gy + 2.9);
      ctx.quadraticCurveTo(headOffx + side * 3.6, gy + 3.2, headOffx + side * 2.1, gy - 2.2);
      ctx.closePath();
      ctx.fill();
    }
    lens(-1);
    lens(1);
    // перемычка и дужки
    ctx.strokeStyle = P.glass;
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(headOffx - 2.2, gy - 1.9); ctx.lineTo(headOffx + 2.2, gy - 1.9);
    ctx.moveTo(headOffx - 11.4, gy - 2.4); ctx.lineTo(headOffx - 12.6, gy - 2.9);
    ctx.moveTo(headOffx + 11.4, gy - 2.4); ctx.lineTo(headOffx + 12.6, gy - 2.9);
    ctx.stroke();
    // блики на линзах
    ctx.strokeStyle = P.glassHi;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(headOffx - 9.4, gy - 1.6); ctx.lineTo(headOffx - 6.8, gy - 2.4);
    ctx.moveTo(headOffx - 8.6, gy + 0.6); ctx.lineTo(headOffx - 7.0, gy + 0.1);
    ctx.moveTo(headOffx + 4.2, gy - 1.6); ctx.lineTo(headOffx + 6.8, gy - 2.4);
    ctx.moveTo(headOffx + 5.0, gy + 0.6); ctx.lineTo(headOffx + 6.6, gy + 0.1);
    ctx.stroke();

    // серьги-гвоздики
    ctx.fillStyle = P.gold;
    ell(ctx, headOffx - 10.2, headY + 6.6, 1.5, 1.5, 0); ctx.fill();
    ell(ctx, headOffx + 10.2, headY + 6.6, 1.5, 1.5, 0); ctx.fill();
    ctx.fillStyle = P.goldHi;
    ell(ctx, headOffx - 10.5, headY + 6.3, 0.6, 0.6, 0); ctx.fill();
    ell(ctx, headOffx + 9.9, headY + 6.3, 0.6, 0.6, 0); ctx.fill();

    // чёлка (косая, на левую сторону) + блик
    ctx.fillStyle = P.hair;
    ctx.beginPath();
    ctx.moveTo(headOffx - 12.8, headY - 1.6);
    ctx.quadraticCurveTo(headOffx - 11.4, headY - 11.8, headOffx + 0.2, headY - 12.0);
    ctx.quadraticCurveTo(headOffx + 10.4, headY - 11.8, headOffx + 12.6, headY - 3.2);
    ctx.quadraticCurveTo(headOffx + 6.4, headY - 7.8, headOffx + 1.6, headY - 5.8);
    ctx.quadraticCurveTo(headOffx - 5.0, headY - 4.2, headOffx - 12.8, headY - 1.6);
    ctx.closePath();
    ctx.fill();
    // боковые пряди, обрамляющие лицо
    ctx.beginPath();
    ctx.moveTo(headOffx - 12.4, headY - 3.4);
    ctx.quadraticCurveTo(headOffx - 13.6, headY + 6.0, headOffx - 10.6, headY + 13.0);
    ctx.quadraticCurveTo(headOffx - 9.2, headY + 5.0, headOffx - 9.6, headY - 2.6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(headOffx + 12.4, headY - 3.6);
    ctx.quadraticCurveTo(headOffx + 13.4, headY + 5.0, headOffx + 11.0, headY + 11.6);
    ctx.quadraticCurveTo(headOffx + 9.4, headY + 4.6, headOffx + 9.8, headY - 3.0);
    ctx.closePath();
    ctx.fill();
    // блик на волосах
    ctx.strokeStyle = P.hairHi;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(headOffx - 4.8, headY - 10.2);
    ctx.quadraticCurveTo(headOffx + 2.4, headY - 11.6, headOffx + 8.6, headY - 7.8);
    ctx.stroke();
    ctx.strokeStyle = P.hairLt;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(headOffx - 2.0, headY - 9.0);
    ctx.quadraticCurveTo(headOffx + 3.2, headY - 9.8, headOffx + 6.4, headY - 7.2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  return {
    P: P, RUN_HZ: RUN_HZ, A_BOB: A_BOB,
    createRig: createRig, updateRig: updateRig, drawGirl: drawGirl, shadow: shadow
  };
});
