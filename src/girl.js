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
    hair: '#2a1a17', hairHi: '#4b2f27',
    top: '#ffffff', topSh: '#e3d6d1',
    skirt: '#e23a5e', skirtSh: '#b62b4a', skirtHi: '#ff5f80',
    shoe: '#ffffff', shoeSh: '#d9cfcb', sole: '#33292a',
    glass: '#17171c', glassHi: 'rgba(255,255,255,0.5)',
    lips: '#d81f47', gold: '#f0bd45', goldHi: '#ffe9a8',
    shadow: 'rgba(90, 60, 40, 0.16)'
  };

  var RUN_HZ = 1.55;          // цикл шагов в секунду (полный цикл = два шага)
  var A_BOB = 3.6;            // вертикальное покачивание корпуса, px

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
        rig.jv += 78;
      }
    } else {
      rig.stepIdx = Math.floor(p / Math.PI);
    }

    var target = (bob - A_BOB * 0.55) * 1.4;
    var K = 330, C = 8.5;
    rig.jv += (K * (target - rig.jy) - C * rig.jv) * dt;
    rig.jy += rig.jv * dt;
    if (rig.jy > 9) { rig.jy = 9; rig.jv *= -0.3; }
    if (rig.jy < -9) { rig.jy = -9; rig.jv *= -0.3; }

    // волосы/подол: лёгкое отставания от скорости
    rig.sway += (Math.max(-1, Math.min(1, (vx || 0) / 240)) - rig.sway) * Math.min(1, dt * 8);
    rig.hair += (Math.max(-1, Math.min(1, -(vx || 0) / 240)) - rig.hair) * Math.min(1, dt * 6);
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

  // «висящая» линия-косая (волосы): толстая к центру, тонкая к кончику
  // (оставлено на будущее; сейчас хвост рисуется путём в drawGirl)
  /* function tail(...) { ... } */

  function shadow(ctx, x, y, s) {
    ctx.save();
    ctx.fillStyle = P.shadow;
    ell(ctx, x, y + 2 * s, 21 * s, 7 * s, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(70, 45, 30, 0.12)';
    ell(ctx, x, y + 2 * s, 12 * s, 4 * s, 0);
    ctx.fill();
    ctx.restore();
  }

  /* drawGirl(ctx, x, y, s, look)
   *   x,y — точка опоры (ступни), s — масштаб (1 ≈ 150 px), look = { moving, runT, time, vx, rig }
   */
  function drawGirl(ctx, x, y, s, look) {
    look = look || {};
    var rig = look.rig || createRig();
    var moving = !!look.moving;
    var time = look.time || 0;
    var runT = look.runT || 0;
    var p = runT * RUN_HZ * Math.PI * 2;
    var vx = look.vx || 0;

    shadow(ctx, x, y, s);

    // корпус качается (bob) и слегка наклоняется по скорости
    var bob = moving ? Math.abs(Math.sin(p)) * A_BOB : Math.sin(time * 2.1) * 0.7;
    var lean = Math.max(-0.12, Math.min(0.12, vx / 2200));

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.rotate(lean * 0.5);

    var jy = rig.jy;                          // покачивание груди (px вниз+)
    var sway = rig.sway;                      // наклон подола/волос по скорости
    var stepL = Math.max(0, Math.sin(p));     // левая нога вверх
    var stepR = Math.max(0, -Math.sin(p));    // правая нога вверх
    var liftL = Math.pow(stepL, 1.25);
    var liftR = Math.pow(stepR, 1.25);
    var hipY = -74 - bob;
    var waistY = -88 - bob;
    var bustY = -103.5 - bob + jy * 0.18;     // лёгкий вклад в сам корпус

    // ---------- волосы сзади ----------
    var hsway = Math.sin(p * 0.5) * 5 * (moving ? 1 : 0.25) + sway * 5 + rig.hair * 4;
    ctx.save();
    ctx.fillStyle = P.hair;
    // длинные пряди за спиной
    ctx.beginPath();
    ctx.moveTo(-13, -136 - bob);
    ctx.quadraticCurveTo(-22 - hsway * 0.4, -110 - bob, -19 - hsway, -78 - bob);
    ctx.quadraticCurveTo(-14 - hsway, -72 - bob, -10, -80 - bob);
    ctx.quadraticCurveTo(-11, -108 - bob, -8, -132 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(13, -136 - bob);
    ctx.quadraticCurveTo(22 - hsway * 0.4, -110 - bob, 19 - hsway, -78 - bob);
    ctx.quadraticCurveTo(14 - hsway, -72 - bob, 10, -80 - bob);
    ctx.quadraticCurveTo(11, -108 - bob, 8, -132 - bob);
    ctx.closePath();
    ctx.fill();
    // хвост-пони: свисает справа за плечом и качается
    var pTail = Math.sin(p + 0.6) * 4.2 * (moving ? 1 : 0.3) - hsway * 0.9;
    ctx.beginPath();
    ctx.moveTo(9.4, -143.6 - bob);
    ctx.quadraticCurveTo(20.5 + pTail * 0.45, -136 - bob, 20.0 + pTail, -112 - bob);
    ctx.quadraticCurveTo(19.4 + pTail, -100 - bob, 14.6 + pTail * 0.8, -93 - bob);
    ctx.quadraticCurveTo(12.6 + pTail * 0.5, -104 - bob, 14.6 + pTail * 0.35, -116 - bob);
    ctx.quadraticCurveTo(15.4 + pTail * 0.2, -130 - bob, 7.2, -138.6 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = P.gold;
    ell(ctx, 11.6, -141.6 - bob, 2.1, 2.1, 0);
    ctx.fill();
    ctx.restore();

    // ---------- ноги ----------
    function leg(side, lift) {
      var hipX = side * 7.6;
      var kneeX = side * (7.6 + lift * 2.6);
      var kneeY = -41.5 - bob - lift * 9;
      var ankX = side * (8.4 + lift * 1.2);
      var ankY = -7.5 - lift * 29 - (1 - lift) * bob * 0.25;
      // бедро
      capsule(ctx, hipX, hipY, kneeX, kneeY, 12.6, P.skin);
      // голень (тоньше)
      capsule(ctx, kneeX, kneeY, ankX, ankY, 8.8, P.skin);
      // тень на внутренней стороне бедра — читается как объём
      ctx.save();
      ctx.globalAlpha = 0.28;
      capsule(ctx, hipX - side * 3.6, hipY, kneeX - side * 3.2, kneeY, 4.2, P.skinSh);
      ctx.restore();
      // кроссовок
      ctx.save();
      ctx.translate(ankX, ankY);
      ctx.rotate(side * (0.06 + lift * 0.35));
      ctx.fillStyle = P.shoe;
      ctx.beginPath();
      ctx.ellipse(side * 1.4, 2.4, 7.4, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.shoeSh;
      ctx.beginPath();
      ctx.ellipse(side * 1.4, 4.4, 7.4, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.sole;
      ctx.beginPath();
      ctx.ellipse(side * 1.4, 6.2, 7.0, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.skirt;
      ctx.beginPath();
      ctx.ellipse(side * 1.4, 1.6, 3.0, 1.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    leg(-1, liftL);
    leg(1, liftR);

    // ---------- юбка ----------
    var hemSway = -hsway * 0.45 + Math.sin(p) * 1.3 * (moving ? 1 : 0);
    ctx.save();
    ctx.fillStyle = P.skirt;
    ctx.beginPath();
    ctx.moveTo(-8.6, waistY + 1);
    ctx.quadraticCurveTo(-12.2, -77 - bob, -16.2 + hemSway, -61.5 - bob);
    ctx.quadraticCurveTo(-7 + hemSway * 0.5, -58.6 - bob, hemSway * 0.4, -58.2 - bob);
    ctx.quadraticCurveTo(7 + hemSway * 0.5, -58.6 - bob, 16.2 + hemSway, -61.5 - bob);
    ctx.quadraticCurveTo(12.2, -77 - bob, 8.6, waistY + 1);
    ctx.closePath();
    ctx.fill();
    // складки
    ctx.strokeStyle = P.skirtSh;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(-4.6, waistY + 3); ctx.quadraticCurveTo(-6.6, -74 - bob, -8.4 + hemSway * 0.6, -60.4 - bob);
    ctx.moveTo(0.2, waistY + 3); ctx.quadraticCurveTo(0.4, -74 - bob, hemSway * 0.5, -59.4 - bob);
    ctx.moveTo(5.0, waistY + 3); ctx.quadraticCurveTo(6.8, -74 - bob, 8.6 + hemSway * 0.6, -60.4 - bob);
    ctx.stroke();
    // блик по подолу
    ctx.strokeStyle = P.skirtHi;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-14.2 + hemSway * 0.8, -63 - bob);
    ctx.quadraticCurveTo(-7 + hemSway * 0.5, -60.6 - bob, 0 + hemSway * 0.4, -60.2 - bob);
    ctx.stroke();
    ctx.restore();

    // ---------- торс (песочные часы) ----------
    ctx.save();
    ctx.fillStyle = P.skin;
    ctx.beginPath();
    ctx.moveTo(-13.4, -114.5 - bob);
    ctx.bezierCurveTo(-11.6, -106 - bob, -8.0, -99 - bob, -7.8, waistY);
    ctx.lineTo(7.8, waistY);
    ctx.bezierCurveTo(8.0, -99 - bob, 11.6, -106 - bob, 13.4, -114.5 - bob);
    ctx.quadraticCurveTo(0, -119.4 - bob, -13.4, -114.5 - bob);
    ctx.closePath();
    ctx.fill();
    // тенюшка под грудью и по бокам талии
    ctx.fillStyle = P.skinSh;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(-7.8, waistY + 0.6);
    ctx.quadraticCurveTo(-4.6, -84 - bob, 0, -84 - bob);
    ctx.quadraticCurveTo(4.6, -84 - bob, 7.8, waistY + 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();

    // ---------- рукава-руки ----------
    function arm(side, swing) {
      var shX = side * 13.2, shY = -113.6 - bob;
      var elX = side * (18.4 + swing * 1.0), elY = -95.5 - bob + swing * 2.6;
      var wrX = side * (18.4 + swing * 3.2), wrY = -79.5 - bob - swing * 8.4;
      capsule(ctx, shX, shY, elX, elY, 7.8, P.skin);
      capsule(ctx, elX, elY, wrX, wrY, 6.4, P.skin);
      // ладонь
      ctx.fillStyle = P.skin;
      ctx.beginPath(); ctx.arc(wrX, wrY - 1.6, 3.5, 0, Math.PI * 2); ctx.fill();
      // браслет
      ctx.strokeStyle = P.gold; ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(wrX - side * 2.8, wrY + 1.4);
      ctx.lineTo(wrX + side * 2.8, wrY - 0.2);
      ctx.stroke();
    }
    var swingL = Math.sin(p) * 0.95 * (moving ? 1 : 0);
    var swingR = -Math.sin(p) * 0.95 * (moving ? 1 : 0);
    arm(-1, swingL);
    arm(1, swingR);

    // ---------- топ и грудь ----------
    ctx.save();
    // основа топа: от плеч до подгрудья
    ctx.fillStyle = P.top;
    ctx.beginPath();
    ctx.moveTo(-13.1, -114.2 - bob);
    ctx.quadraticCurveTo(-12.6, -100 - bob, -8.4, -93.6 - bob);
    ctx.quadraticCurveTo(0, -89.6 - bob, 8.4, -93.6 - bob);
    ctx.quadraticCurveTo(12.6, -100 - bob, 13.1, -114.2 - bob);
    ctx.quadraticCurveTo(0, -119 - bob, -13.1, -114.2 - bob);
    ctx.closePath();
    ctx.fill();
    // лямки-бретельки (тонкие)
    ctx.strokeStyle = P.top;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6.6, -115.8 - bob); ctx.lineTo(-7.2, -120.2 - bob);
    ctx.moveTo(6.6, -115.8 - bob); ctx.lineTo(7.2, -120.2 - bob);
    ctx.stroke();

    // грудь: два шара на пружине
    var bx = 6.0, by = bustY + 3.4;
    function breast(side, dy, rad) {
      var cx = side * bx + side * 0.4, cy = by + dy;
      var g = ctx.createRadialGradient(cx - 2.4, cy - 3.0, 0.6, cx, cy, rad * 1.12);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#fbf1ec');
      g.addColorStop(1, '#dfc8c0');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rad, rad * 0.93, side * 0.08, 0, Math.PI * 2);
      ctx.fill();
      // нижняя тень-складка
      ctx.strokeStyle = 'rgba(184, 132, 112, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 0.8, rad * 0.94, rad * 0.86, side * 0.08, 0.35 * Math.PI, 0.92 * Math.PI);
      ctx.stroke();
    }
    breast(-1, rig.jy * 1.0, 6.4);
    breast(1, rig.jy * 0.86, 6.6);
    // ложбинка
    ctx.strokeStyle = 'rgba(190, 140, 120, 0.35)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, by - 4.0 + rig.jy * 0.5);
    ctx.lineTo(0, by + 1.2 + rig.jy * 0.95);
    ctx.stroke();
    // нижняя кромка топа
    ctx.strokeStyle = P.topSh;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-8.2, -93.2 - bob + 0.8);
    ctx.quadraticCurveTo(0, -89.3 - bob, 8.2, -93.2 - bob + 0.8);
    ctx.stroke();
    ctx.restore();

    // ---------- шея, голова ----------
    ctx.fillStyle = P.skinSh;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-3.2, -123.5 - bob, 6.4, 9, 2.4) : ctx.rect(-3.2, -123.5 - bob, 6.4, 9);
    ctx.fill();
    ctx.fillStyle = P.skin;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-2.9, -123.9 - bob, 5.8, 9, 2.2) : ctx.rect(-2.9, -123.9 - bob, 5.8, 9);
    ctx.fill();

    var headY = -134.4 - bob + rig.jy * 0.02;
    // волосы: шапка
    ctx.fillStyle = P.hair;
    ell(ctx, 0, headY - 2.0, 14.2, 13.6, 0);
    ctx.fill();
    // лицо
    ctx.fillStyle = P.skin;
    ell(ctx, 0, headY + 2.2, 10.8, 11.8, 0);
    ctx.fill();
    // подбородок-свечка (сужаем низ)
    ell(ctx, 0, headY + 7.0, 7.6, 7.2, 0);
    ctx.fill();

    // чёлка (косая, на левую сторону)
    ctx.fillStyle = P.hair;
    ctx.beginPath();
    ctx.moveTo(-12.6, headY - 2.0);
    ctx.quadraticCurveTo(-11.0, headY - 11.6, 0.4, headY - 11.8);
    ctx.quadraticCurveTo(10.2, headY - 11.6, 12.4, headY - 3.4);
    ctx.quadraticCurveTo(6.2, headY - 8.0, 1.6, headY - 6.0);
    ctx.quadraticCurveTo(-5.2, headY - 4.4, -12.6, headY - 2.0);
    ctx.closePath();
    ctx.fill();
    // блик на волосах
    ctx.strokeStyle = P.hairHi;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4.6, headY - 10.0);
    ctx.quadraticCurveTo(2.4, headY - 11.4, 8.4, headY - 7.6);
    ctx.stroke();

    // очки
    var gy = headY + 0.8;
    ctx.fillStyle = P.glass;
    // линзы
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-11.2, gy - 4.4, 9.6, 7.4, 2.6) : ctx.rect(-11.2, gy - 4.4, 9.6, 7.4);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(1.6, gy - 4.4, 9.6, 7.4, 2.6) : ctx.rect(1.6, gy - 4.4, 9.6, 7.4);
    ctx.fill();
    // перемычка и дужки
    ctx.strokeStyle = P.glass;
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-1.6, gy - 1.4); ctx.lineTo(1.6, gy - 1.4);
    ctx.moveTo(-11.2, gy - 2.2); ctx.lineTo(-13.0, gy - 2.8);
    ctx.moveTo(11.2, gy - 2.2); ctx.lineTo(13.0, gy - 2.8);
    ctx.stroke();
    // блики на линзах
    ctx.strokeStyle = P.glassHi;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-9.2, gy - 2.8); ctx.lineTo(-6.6, gy - 3.4);
    ctx.moveTo(3.6, gy - 2.8); ctx.lineTo(6.2, gy - 3.4);
    ctx.stroke();

    // губы
    ctx.fillStyle = P.lips;
    ctx.beginPath();
    ctx.moveTo(-3.4, gy + 8.6);
    ctx.quadraticCurveTo(-1.6, gy + 7.0, 0, gy + 7.8);
    ctx.quadraticCurveTo(1.6, gy + 7.0, 3.4, gy + 8.6);
    ctx.quadraticCurveTo(0, gy + 11.2, -3.4, gy + 8.6);
    ctx.closePath();
    ctx.fill();

    // серьги-гвоздики (золотые точки)
    ctx.fillStyle = P.gold;
    ell(ctx, -11.6, gy + 5.2, 1.5, 1.5, 0);
    ctx.fill();
    ell(ctx, 11.6, gy + 5.2, 1.5, 1.5, 0);
    ctx.fill();

    ctx.restore();
  }

  return {
    P: P, RUN_HZ: RUN_HZ, A_BOB: A_BOB,
    createRig: createRig, updateRig: updateRig, drawGirl: drawGirl, shadow: shadow
  };
});
