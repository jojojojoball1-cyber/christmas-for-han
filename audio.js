/**
 * ============================================================
 * 水晶八音盒音频引擎（纯 Web Audio API，零外部音频文件依赖）
 * ============================================================
 * 柔和合成《平安夜 (Silent Night)》循环旋律及克制的交互微音效。
 * 遵循浏览器自动播放策略，必须在用户首次点击回调中调用 start()。
 */
(function () {
  "use strict";

  const NOTE_FREQ = {
    REST: 0,
    C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0
  };

  // 《平安夜 (Silent Night)》简编慢板，6/8 拍感觉，单位为拍（1 拍 ≈ 0.42s）
  const MELODY = [
    // G4. A4 G4 E4. | G4. A4 G4 E4.
    { m: "G4", b: "C3", d: 1.5 }, { m: "A4", b: null, d: 0.5 }, { m: "G4", b: null, d: 1.0 },
    { m: "E4", b: "G3", d: 3.0 },
    { m: "G4", b: "C3", d: 1.5 }, { m: "A4", b: null, d: 0.5 }, { m: "G4", b: null, d: 1.0 },
    { m: "E4", b: "G3", d: 3.0 },

    // D5 D5 B4. | C5 C5 G4.
    { m: "D5", b: "G3", d: 2.0 }, { m: "D5", b: null, d: 1.0 },
    { m: "B4", b: "D3", d: 3.0 },
    { m: "C5", b: "C3", d: 2.0 }, { m: "C5", b: null, d: 1.0 },
    { m: "G4", b: "E3", d: 3.0 },

    // A4 A4 C5. B4 A4 | G4. A4 G4 E4.
    { m: "A4", b: "F3", d: 2.0 }, { m: "A4", b: null, d: 1.0 },
    { m: "C5", b: "F3", d: 1.5 }, { m: "B4", b: null, d: 0.5 }, { m: "A4", b: null, d: 1.0 },
    { m: "G4", b: "C3", d: 1.5 }, { m: "A4", b: null, d: 0.5 }, { m: "G4", b: null, d: 1.0 },
    { m: "E4", b: "G3", d: 3.0 },

    // A4 A4 C5. B4 A4 | G4. A4 G4 E4.
    { m: "A4", b: "F3", d: 2.0 }, { m: "A4", b: null, d: 1.0 },
    { m: "C5", b: "F3", d: 1.5 }, { m: "B4", b: null, d: 0.5 }, { m: "A4", b: null, d: 1.0 },
    { m: "G4", b: "C3", d: 1.5 }, { m: "A4", b: null, d: 0.5 }, { m: "G4", b: null, d: 1.0 },
    { m: "E4", b: "G3", d: 3.0 },

    // D5 D5 F5. D5 B4 | C5. E5.
    { m: "D5", b: "G3", d: 2.0 }, { m: "D5", b: null, d: 1.0 },
    { m: "F5", b: "G3", d: 1.5 }, { m: "D5", b: null, d: 0.5 }, { m: "B4", b: null, d: 1.0 },
    { m: "C5", b: "C3", d: 3.0 },
    { m: "E5", b: "G3", d: 3.0 },

    // C5 G4 E4 | G4. F4 D4 | C4...
    { m: "C5", b: "C3", d: 1.0 }, { m: "G4", b: null, d: 1.0 }, { m: "E4", b: null, d: 1.0 },
    { m: "G4", b: "G3", d: 1.5 }, { m: "F4", b: null, d: 0.5 }, { m: "D4", b: null, d: 1.0 },
    { m: "C4", b: "C3", d: 4.5 },
    { m: "REST", b: null, d: 1.5 }
  ];

  // 五声音阶（温和梦幻，用于打开挂饰的铃音）
  const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

  let ctx = null;
  let masterGain = null;
  let wetInput = null;
  let isPlaying = false;
  let stepIndex = 0;
  let timerId = null;
  let muted = false;

  const BEAT_SEC = 0.48;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      return true;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.34;
      masterGain.connect(ctx.destination);

      // 温暖的轻度空间延迟回声，模拟八音盒木匣共鸣
      const delay = ctx.createDelay(1.0);
      delay.delayTime.value = 0.34;

      const feedback = ctx.createGain();
      feedback.gain.value = 0.28;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 2200;

      const wetGain = ctx.createGain();
      wetGain.gain.value = 0.26;

      wetInput = ctx.createGain();
      wetInput.connect(delay);
      delay.connect(filter);
      filter.connect(feedback);
      feedback.connect(delay);
      filter.connect(wetGain);
      wetGain.connect(masterGain);

      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      return true;
    } catch (_) {
      ctx = null;
      return false;
    }
  }

  /**
   * 合成单颗水晶八音盒拨音
   */
  function playBell(freq, startTime, duration, volume) {
    if (!ctx || !masterGain || freq <= 0) return;

    const now = startTime || ctx.currentTime;
    const dur = duration || 2.1;
    const vol = volume || 0.22;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    const gain2 = ctx.createGain();
    const gain3 = ctx.createGain();
    const env = ctx.createGain();

    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = "sine";
    osc2.frequency.setValueAtTime(freq * 2, now);

    osc3.type = "triangle";
    osc3.frequency.setValueAtTime(freq * 3, now);

    gain1.gain.value = 1.0;
    gain2.gain.value = 0.2;
    gain3.gain.value = 0.06;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(vol, now + 0.012);
    env.gain.exponentialRampToValueAtTime(vol * 0.35, now + 0.32);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc1.connect(gain1);
    osc2.connect(gain2);
    osc3.connect(gain3);
    gain1.connect(env);
    gain2.connect(env);
    gain3.connect(env);

    env.connect(masterGain);
    if (wetInput) env.connect(wetInput);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    osc1.stop(now + dur + 0.06);
    osc2.stop(now + dur + 0.06);
    osc3.stop(now + dur + 0.06);
  }

  /**
   * 极柔的低音铺底
   */
  function playWarmBass(freq, startTime, duration) {
    if (!ctx || !masterGain || freq <= 0) return;
    const now = startTime || ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.09, now + 0.14);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(env);
    env.connect(masterGain);
    if (wetInput) env.connect(wetInput);

    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  function scheduleNext() {
    if (!isPlaying || muted || !ctx) return;

    const note = MELODY[stepIndex % MELODY.length];
    const durSec = note.d * BEAT_SEC;
    const t = ctx.currentTime + 0.02;

    if (note.m && note.m !== "REST" && NOTE_FREQ[note.m]) {
      playBell(NOTE_FREQ[note.m], t, Math.max(1.8, durSec * 1.9), 0.19);
    }
    if (note.b && NOTE_FREQ[note.b]) {
      playWarmBass(NOTE_FREQ[note.b], t, Math.max(2.4, durSec * 2.2));
    }

    stepIndex = (stepIndex + 1) % MELODY.length;
    timerId = window.setTimeout(scheduleNext, Math.max(120, durSec * 1000));
  }

  function start() {
    if (!ensureContext()) return false;
    muted = false;
    if (masterGain && ctx) {
      masterGain.gain.cancelScheduledValues(ctx.currentTime);
      masterGain.gain.linearRampToValueAtTime(0.34, ctx.currentTime + 0.25);
    }
    if (!isPlaying) {
      isPlaying = true;
      scheduleNext();
    }
    return true;
  }

  function pause() {
    isPlaying = false;
    if (timerId) {
      clearTimeout(timerId);
      timerId = null;
    }
    if (masterGain && ctx) {
      masterGain.gain.cancelScheduledValues(ctx.currentTime);
      masterGain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
    }
  }

  function toggle() {
    if (isPlaying) {
      pause();
      return false;
    }
    return start();
  }

  function playIgnite() {
    if (!ensureContext()) return;
    const notes = [261.63, 329.63, 392.0, 493.88, 523.25, 659.25, 783.99, 1046.5];
    const base = ctx.currentTime + 0.05;
    notes.forEach((f, idx) => {
      playBell(f, base + idx * 0.11, 2.5, 0.14 + idx * 0.008);
    });
  }

  function playChime(index) {
    if (!ensureContext()) return;
    const f = PENTATONIC[Math.abs(Number(index) || 0) % PENTATONIC.length];
    const now = ctx.currentTime;
    playBell(f, now, 1.9, 0.17);
    playBell(f * 1.5, now + 0.07, 1.4, 0.06);
  }

  function playWish() {
    if (!ensureContext()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    const base = ctx.currentTime;
    notes.forEach((f, i) => {
      playBell(f, base + i * 0.08, 2.0, 0.11);
    });
  }

  function playSealOpen() {
    if (!ensureContext()) return;
    const now = ctx.currentTime;
    playBell(392.0, now, 2.2, 0.12);
    playBell(587.33, now + 0.12, 2.2, 0.11);
    playBell(783.99, now + 0.24, 2.6, 0.13);
  }

  window.MusicBox = {
    start,
    pause,
    toggle,
    isPlaying: () => isPlaying,
    playIgnite,
    playChime,
    playWish,
    playSealOpen
  };
})();
