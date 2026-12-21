/* КВАРЦ — звук: все эффекты и музыка синтезируются на лету (WebAudio), без файлов. */
(function (root) {
  'use strict';
  var AC = root.AudioContext || root.webkitAudioContext;
  var ctx = null, master, sfxBus, musBus, noiseBuf = null, delay, delayGain;
  var cfg = { sfx: true, music: true };
  var A = {};

  function init() {
    if (ctx || !AC) return !!ctx;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.9;
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
      master.connect(comp); comp.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.gain.value = cfg.sfx ? 1 : 0; sfxBus.connect(master);
      musBus = ctx.createGain(); musBus.gain.value = cfg.music ? 0.5 : 0; musBus.connect(master);
      // эхо для музыки
      delay = ctx.createDelay(1.0); delay.delayTime.value = 0.28;
      delayGain = ctx.createGain(); delayGain.gain.value = 0.3;
      var dfb = ctx.createGain(); dfb.gain.value = 0.36;
      var dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2400;
      delay.connect(dlp); dlp.connect(dfb); dfb.connect(delay); dlp.connect(delayGain); delayGain.connect(musBus);
      var len = Math.floor(ctx.sampleRate * 1.2), d;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate); d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
    return !!ctx;
  }
  A.init = init;
  A.resume = function () { if (init() && ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} } };
  A.suspend = function () { if (ctx && ctx.state === 'running') { try { ctx.suspend(); } catch (e) {} } };
  A.setSfx = function (on) { cfg.sfx = !!on; if (ctx) sfxBus.gain.value = on ? 1 : 0; };
  A.setMusic = function (on) {
    cfg.music = !!on;
    if (ctx) musBus.gain.setTargetAtTime(on ? 0.5 : 0, ctx.currentTime, 0.08);
    if (!on) A.musicStop(); else if (mus.want) A.musicStart();
  };

  // ---- кирпичики ----
  function tone(o) {
    if (!ctx) return;
    var t0 = ctx.currentTime + (o.at || 0), osc = ctx.createOscillator(), g = ctx.createGain(), dur = o.dur || 0.1;
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t0 + dur);
    var v = o.v === undefined ? 0.2 : o.v, a = o.a === undefined ? 0.004 : o.a;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(v, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(o.bus || sfxBus);
    if (o.send) g.connect(delay);
    osc.start(t0); osc.stop(t0 + dur + 0.03);
  }
  function noise(o) {
    if (!ctx) return;
    var t0 = ctx.currentTime + (o.at || 0), src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), dur = o.dur || 0.1;
    src.buffer = noiseBuf; src.loop = true;
    f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.7;
    f.frequency.setValueAtTime(o.f, t0);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f2), t0 + dur);
    var v = o.v === undefined ? 0.2 : o.v;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(v, t0 + (o.a || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(o.bus || sfxBus);
    src.start(t0, Math.random()); src.stop(t0 + dur + 0.03);
  }
  function bell(f, at, v, dur) {
    tone({ f: f, type: 'sine', v: v, dur: dur || 0.5, at: at });
    tone({ f: f * 2.01, type: 'sine', v: v * 0.35, dur: (dur || 0.5) * 0.6, at: at });
    tone({ f: f * 3.02, type: 'triangle', v: v * 0.12, dur: (dur || 0.5) * 0.3, at: at });
  }

  var PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  function hz(semi) { return 440 * Math.pow(2, semi / 12); }

  // ---- эффекты ----
  var S = {};
  S.ui = function () { tone({ f: 620, f2: 880, type: 'triangle', v: 0.12, dur: 0.06 }); };
  S.move = function () { tone({ f: 300, f2: 240, type: 'triangle', v: 0.09, dur: 0.035 }); };
  S.rotate = function () { tone({ f: 430, f2: 700, type: 'triangle', v: 0.11, dur: 0.06 }); };
  S.soft = function () { tone({ f: 190, type: 'sine', v: 0.035, dur: 0.02 }); };
  S.lock = function () { tone({ f: 170, f2: 80, type: 'sine', v: 0.3, dur: 0.1 }); noise({ f: 900, f2: 200, v: 0.07, dur: 0.06 }); };
  S.hard = function () { tone({ f: 150, f2: 42, type: 'sine', v: 0.55, dur: 0.17 }); noise({ f: 2200, f2: 180, v: 0.22, dur: 0.11 }); };
  S.hold = function () { tone({ f: 660, f2: 440, type: 'triangle', v: 0.1, dur: 0.06 }); tone({ f: 520, f2: 780, type: 'triangle', v: 0.1, dur: 0.07, at: 0.06 }); };
  S.land = function () { tone({ f: 120, f2: 55, type: 'sine', v: 0.32, dur: 0.14 }); noise({ f: 700, f2: 150, v: 0.08, dur: 0.09 }); };
  S.clear = function (n, chain) {
    var base = -9 + Math.min(chain - 1, 8) * 2, i, cnt = Math.min(6, n + 2);
    for (i = 0; i < cnt; i++) bell(hz(base + PENTA[i + Math.min(n - 1, 3)]), i * 0.05, 0.16, 0.55);
    noise({ f: 5000, f2: 9000, type: 'highpass', v: 0.06, dur: 0.3 });
    if (n >= 3) tone({ f: hz(base - 12), type: 'triangle', v: 0.16, dur: 0.5 });
  };
  S.crystal = function () { bell(hz(27), 0.02, 0.1, 0.7); bell(hz(31), 0.09, 0.08, 0.7); };
  S.streak = function (n) { tone({ f: hz(3 + Math.min(n, 9) * 2), type: 'triangle', v: 0.1, dur: 0.12 }); };
  S.level = function () { var s = [0, 4, 7, 12, 16]; for (var i = 0; i < s.length; i++) { tone({ f: hz(s[i] - 2), type: 'triangle', v: 0.16, dur: 0.22, at: i * 0.075 }); tone({ f: hz(s[i] + 10), type: 'sine', v: 0.07, dur: 0.22, at: i * 0.075 }); } };
  S.energy = function () { bell(hz(19), 0, 0.12, 0.5); bell(hz(26), 0.09, 0.12, 0.6); bell(hz(31), 0.18, 0.1, 0.8); };
  S.meteorOn = function () { noise({ f: 300, f2: 4200, type: 'bandpass', q: 1.4, v: 0.2, dur: 0.42 }); tone({ f: 110, f2: 520, type: 'sawtooth', v: 0.08, dur: 0.4 }); };
  S.blast = function () {
    noise({ f: 5200, f2: 110, v: 0.6, dur: 0.75 });
    tone({ f: 105, f2: 28, type: 'sine', v: 0.7, dur: 0.6 });
    tone({ f: 62, f2: 31, type: 'triangle', v: 0.35, dur: 0.8, at: 0.04 });
    noise({ f: 3000, f2: 6000, type: 'highpass', v: 0.1, dur: 0.5, at: 0.12 });
  };
  S.perfect = function () { var s = [0, 4, 7, 11, 12, 16, 19, 24]; for (var i = 0; i < s.length; i++) bell(hz(s[i] - 2), i * 0.06, 0.13, 0.7); };
  S.over = function () { var s = [7, 3, 0, -5, -9]; for (var i = 0; i < s.length; i++) tone({ f: hz(s[i] - 12), type: 'triangle', v: 0.2, dur: 0.34, at: i * 0.17 }); noise({ f: 1400, f2: 90, v: 0.14, dur: 1.0 }); };
  S.win = function () { var s = [0, 4, 7, 12, 7, 12, 16, 19]; for (var i = 0; i < s.length; i++) bell(hz(s[i] - 2), i * 0.085, 0.14, 0.5); };
  S.wipe = function () { noise({ f: 6000, f2: 300, type: 'bandpass', q: 0.9, v: 0.2, dur: 0.6 }); bell(hz(12), 0.1, 0.1, 0.8); };
  S.count = function (last) { tone({ f: last ? 880 : 520, type: 'triangle', v: 0.14, dur: last ? 0.24 : 0.1 }); };

  A.play = function (name, a, b) {
    if (!ctx || !cfg.sfx || ctx.state !== 'running') return;
    var f = S[name]; if (f) { try { f(a, b); } catch (e) {} }
  };

  // ---- музыка: собственная зацикленная тема, шаги по шестнадцатым ----
  // ре минор: Dm9 – B♭maj7 – Fmaj7 – C(add9), по два такта на аккорд
  // полутоны от ля первой октавы (A4 = 0)
  var CH = [
    { root: -19, notes: [-7, -4, 0, 3, 7] },     // Dm9:   D F A C E
    { root: -23, notes: [-11, -7, -4, 0, 3] },   // B♭maj7: B♭ D F A C
    { root: -16, notes: [-4, 0, 3, 7, 10] },     // Fmaj7: F A C E G
    { root: -21, notes: [-9, -5, -2, 5, 7] }     // Cadd9: C E G D E
  ];
  var ARP = [0, 2, 1, 3, 2, 4, 3, 1, 0, 3, 2, 4, 1, 3, 2, 0];
  var BASS = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0];
  var LEAD = [ // (шаг в 32 шагах двух тактов, индекс ноты, длительность в шагах)
    [[0, 4, 6], [8, 3, 4], [14, 2, 2], [16, 3, 8], [28, 2, 4]],
    [[0, 3, 6], [10, 4, 2], [12, 3, 4], [20, 2, 8]],
    [[0, 2, 4], [6, 3, 2], [8, 4, 8], [22, 3, 2], [24, 2, 6]],
    [[0, 4, 4], [8, 3, 4], [16, 2, 6], [26, 1, 6]]
  ];
  var mus = { on: false, want: false, timer: null, step: 0, next: 0, level: 1 };

  function musStep(step, t) {
    var bar2 = Math.floor(step / 32) % 4, s32 = step % 32, s16 = step % 16, ch = CH[bar2], at = t - ctx.currentTime, lvl = mus.level, i;
    var spb = stepDur();
    // подклад
    if (s32 === 0) {
      for (i = 0; i < 3; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.value = hz(ch.notes[i] - 12) * (i === 1 ? 1.003 : 0.998);
        f.type = 'lowpass'; f.frequency.value = 620 + lvl * 25;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + spb * 6); g.gain.setValueAtTime(0.05, t + spb * 26); g.gain.linearRampToValueAtTime(0.0001, t + spb * 33);
        o.connect(f); f.connect(g); g.connect(musBus); o.start(t); o.stop(t + spb * 34);
      }
    }
    // бас
    if (BASS[s16]) {
      tone({ f: hz(ch.root), type: 'triangle', v: 0.22, dur: spb * 2.6, at: at, bus: musBus });
      tone({ f: hz(ch.root), type: 'sine', v: 0.16, dur: spb * 2.2, at: at, bus: musBus });
    }
    // арпеджио
    var an = ch.notes[ARP[s16] % ch.notes.length] + ((s16 % 8) >= 6 ? 12 : 0);
    if (s16 % 2 === 0 || lvl >= 4) tone({ f: hz(an), type: 'triangle', v: (s16 % 4 === 0 ? 0.075 : 0.05), dur: spb * 1.7, at: at, bus: musBus, send: true });
    // мелодия
    var L = LEAD[bar2];
    for (i = 0; i < L.length; i++) if (L[i][0] === s32) {
      var ln = ch.notes[L[i][1]] + (ch.notes[L[i][1]] < 2 ? 12 : 0);
      tone({ f: hz(ln), type: 'sine', v: 0.085, dur: spb * L[i][2] * 1.1, at: at, a: 0.02, bus: musBus, send: true });
      tone({ f: hz(ln) * 2, type: 'sine', v: 0.02, dur: spb * L[i][2] * 0.7, at: at, bus: musBus });
    }
    // ритм подключается по мере роста уровня
    if (lvl >= 2 && s16 % 8 === 0) tone({ f: 120, f2: 40, type: 'sine', v: 0.3, dur: 0.16, at: at, bus: musBus });
    if (lvl >= 3 && s16 % 4 === 2) noise({ f: 7000, type: 'highpass', v: 0.035, dur: 0.035, at: at, bus: musBus });
    if (lvl >= 5 && s16 % 8 === 4) noise({ f: 1800, type: 'bandpass', q: 0.8, v: 0.09, dur: 0.1, at: at, bus: musBus });
    if (lvl >= 7 && s16 % 2 === 1) noise({ f: 9000, type: 'highpass', v: 0.018, dur: 0.02, at: at, bus: musBus });
  }
  function stepDur() { var bpm = 96 + Math.min(mus.level - 1, 14) * 2.5; return 60 / bpm / 4; }
  function pump() {
    if (!ctx || !mus.on) return;
    if (ctx.state !== 'running') return;
    if (mus.next < ctx.currentTime - 0.3) mus.next = ctx.currentTime + 0.05;
    while (mus.next < ctx.currentTime + 0.18) {
      try { musStep(mus.step, mus.next); } catch (e) {}
      mus.next += stepDur(); mus.step++;
    }
  }
  A.musicStart = function () {
    mus.want = true;
    if (!cfg.music || !init() || mus.on) return;
    mus.on = true; mus.next = ctx.currentTime + 0.08;
    if (delay) delay.delayTime.value = stepDur() * 3;
    mus.timer = setInterval(pump, 40);
  };
  A.musicStop = function (forget) {
    if (forget) mus.want = false;
    mus.on = false;
    if (mus.timer) { clearInterval(mus.timer); mus.timer = null; }
  };
  A.musicRestart = function () { mus.step = 0; };
  A.setLevel = function (l) { mus.level = l || 1; if (ctx && delay) delay.delayTime.setTargetAtTime(stepDur() * 3, ctx.currentTime, 0.2); };
  A.state = function () { return ctx ? ctx.state : 'none'; };

  root.KVAudio = A;
})(typeof self !== 'undefined' ? self : this);
