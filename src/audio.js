/* audio.js — крошечный синтезатор на WebAudio (без файлов). window.Snd
 * Звуки: подбор украшения (нота по редкости, комбо поднимает тон), корона (арпеджио),
 * крик Богдана (низкий рык), сердцебиение при близости, поимка (удар+бум), рекорд (фанфара).
 */
(function () {
  'use strict';

  var AC = null, master = null, muted = false;
  try { muted = localStorage.getItem('bogdan-mute') === '1'; } catch (e) {}

  function ctx() {
    if (AC) return AC;
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try {
      AC = new C();
      master = AC.createGain();
      master.gain.value = muted ? 0 : 0.26;
      master.connect(AC.destination);
    } catch (e) { AC = null; }
    return AC;
  }

  function tone(f0, f1, dur, type, vol, when) {
    var a = ctx();
    if (!a || muted) return;
    var t0 = a.currentTime + (when || 0);
    var o = a.createOscillator();
    var g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.2), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }

  var noiseBuf = null;
  function noise(dur, vol, freq, q) {
    var a = ctx();
    if (!a || muted) return;
    if (!noiseBuf) {
      noiseBuf = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    var t0 = a.currentTime;
    var src = a.createBufferSource();
    src.buffer = noiseBuf;
    var f = a.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq || 800;
    f.Q.value = q || 1.2;
    var g = a.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // пентатоника по возрастанию (ля минор): чем ценнее украшение / длиннее комбо — тем выше нота
  var PENTA = [440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98];

  var Snd = {
    unlock: function () {
      var a = ctx();
      if (a && a.state === 'suspended') { try { a.resume(); } catch (e) {} }
    },
    isMuted: function () { return muted; },
    toggleMute: function () {
      muted = !muted;
      try { localStorage.setItem('bogdan-mute', muted ? '1' : '0'); } catch (e) {}
      if (master) master.gain.value = muted ? 0 : 0.26;
      return muted;
    },

    collect: function (combo, value) {
      var idx = Math.min(PENTA.length - 1, Math.floor((value || 10) / 12) + Math.min(4, Math.max(0, (combo || 1) - 1)));
      var f = PENTA[idx];
      tone(f, f, 0.14, 'triangle', 0.20, 0);
      tone(f * 2, f * 2, 0.10, 'sine', 0.10, 0.02);
    },
    crown: function () {
      var arp = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      for (var i = 0; i < arp.length; i++) tone(arp[i], arp[i], 0.16, 'triangle', 0.18, i * 0.055);
      tone(1567.98, 1567.98, 0.5, 'sine', 0.09, 0.28);
    },
    shout: function () {
      // низкий рык: пила с падением + шумовый всплеск
      tone(160, 62, 0.34, 'sawtooth', 0.16, 0);
      noise(0.22, 0.10, 260, 0.8);
    },
    thump: function () {
      // сердцебиение при близости
      tone(62, 40, 0.13, 'sine', 0.22, 0);
      tone(54, 36, 0.12, 'sine', 0.15, 0.14);
    },
    caught: function () {
      noise(0.30, 0.22, 500, 0.7);
      tone(220, 46, 0.5, 'sine', 0.30, 0);
      tone(110, 30, 0.6, 'triangle', 0.18, 0.04);
    },
    record: function () {
      var fan = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < fan.length; i++) tone(fan[i], fan[i], 0.22, 'square', 0.10, i * 0.09);
      tone(1318.51, 1318.51, 0.5, 'triangle', 0.14, 0.38);
    }
  };

  window.Snd = Snd;
})();
