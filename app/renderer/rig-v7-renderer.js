/**
 * Agy v6 Complete-Layer 4-Action Animation Engine (`idle`, `happy`, `thinking`, `sleep`).
 *
 * Every action stacks 100% solid, uninterrupted layers (`hair_back` is a single fully painted
 * back-hair curtain with ZERO body/skirt/arm holes) deformed via smooth adaptive-height vertical
 * ribbons (zero vertical split seams, zero horizontal stripes, zero quad overlap grid).
 * Open-eye states (`idle`, `thinking`) drive smooth continuous `blink in [0, 1]` by clipping the
 * aperture downward along the moving eyelash to expose native underlying skin (`delta RGB = 0`).
 */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap01 = (u) => ((u % 1) + 1) % 1;
  const smoothstep = (e0, e1, x) => {
    const sp = e1 - e0;
    const t = clamp((x - e0) / (Math.abs(sp) < 1e-5 ? 1e-5 : sp), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const ACTIONS = {
    idle: {
      id: 'idle',
      label: '1. 元气待机 (idle)',
      duration: 3.6,
      desc: '完整无洞后发底层 · 柔缓呼吸与二段袖随动 · 双瞳巡视 + 连续 clip() 零色差眨眼 · 单次极轻耳尖微抖',
    },
    happy: {
      id: 'happy',
      label: '2. 举手欢呼 (happy)',
      duration: 1.2,
      desc: '完整无洞后发底层 · 100% 保留原生笑眼与衣褶 · 双小臂欢快挥舞 · 弹性双跳与滞后落发物理',
    },
    thinking: {
      id: 'thinking',
      label: '3. 摸下巴思考 (thinking)',
      duration: 2.8,
      desc: '完整无洞后发底层 · 原生左折耳轻颤 · 食指轻点软颊微节奏 · 双瞳右上游移 + 零色差眨眼 · 漂浮问号',
    },
    sleep: {
      id: 'sleep',
      assetState: 'sleep',
      label: '4. 乖巧打盹 (sleep)',
      duration: 3.2,
      desc: '完整无洞后发底层 · 精确贴合交叠双手与完整围裙星尖 · 慢呼吸点头与飞机耳轻伏 · 嘴角睡眠泡泡与 Zzz',
    },
    spin: {
      id: 'spin',
      assetState: 'happy',
      label: '5. 转圈圈 (spin)',
      duration: 1.85,
      desc: '原生骨架轻蹲蓄力 -> 8 方位真手绘 360° 立体跃起转身与 60fps 离心丝带随动 -> 落地回接原生骨架惯性刹车',
    },
  };

  function continuousBlink(u, center, halfWidth = 0.048) {
    const d = Math.abs(wrap01(u - center + 0.5) - 0.5);
    if (d >= halfWidth) return 0;
    return smoothstep(0, 0.72, 1 - d / halfWidth);
  }

  function gentleEarFlick(u, start, span = 0.085, ampDeg = -4.6) {
    const t = (u - start) / span;
    if (t <= 0 || t >= 1) return 0;
    const s = Math.sin(t * Math.PI);
    return ampDeg * s * s;
  }

  function saccadeWave(u, stops) {
    // stops: array of [uStart, uEnd, value] in chronological order over [0, 1) with crisp natural eye darts & steady holds
    const n = stops.length;
    for (let i = 0; i < n; i += 1) {
      const [s0, s1, val] = stops[i];
      if (u >= s0 && u <= s1) return val;
      const next = stops[(i + 1) % n];
      const n0 = i + 1 < n ? next[0] : next[0] + 1;
      const uTest = u < s0 ? u + 1 : u;
      if (uTest > s1 && uTest < n0) {
        return lerp(val, next[2], smoothstep(s1, n0, uTest));
      }
    }
    return stops[0][2];
  }

  /** Crisp human-like breathing pulse with soft inhale hold & unhurried settle (replaces robotic sine). */
  function shapedBreath(u) {
    const x = wrap01(u);
    if (x < 0.36) return smoothstep(0.0, 0.36, x);
    if (x < 0.50) return 1.0 - 0.04 * smoothstep(0.36, 0.50, x);
    if (x < 0.86) return 0.96 * (1.0 - smoothstep(0.50, 0.86, x));
    return 0.0;
  }

  /** Double dainty fingertip tap ("tap-tap ... pause") for natural thoughtful personality. */
  function doubleTap(u, t1 = 0.24, t2 = 0.36, w = 0.055) {
    const pulse = (c) => {
      const d = Math.abs(wrap01(u - c + 0.5) - 0.5) / w;
      if (d >= 1) return 0;
      const k = 1 - d;
      return k * k * (3 - 2 * k);
    };
    return pulse(t1) + 0.88 * pulse(t2);
  }

  function happyPelvisY(u) {
    // Per half-loop bounce with snappy push-off, buoyant apex hang-time, and crisp grounded squash!
    const h = wrap01(u * 2);
    if (h < 0.14) {
      const q = h / 0.14;
      return 15.0 * Math.sin(q * Math.PI); // solid anticipation / landing cushion
    }
    const a = (h - 0.14) / 0.86; // airborne phase [0..1]
    const arc = Math.sin(a * Math.PI);
    return -Math.pow(arc, 0.62) * 62.0; // rounder apex hang-time, snappier launch & drop
  }

  function happyVel(u) {
    const eps = 0.005;
    return clamp((happyPelvisY(u + eps) - happyPelvisY(u - eps)) / (2 * eps * 380.0), -1.15, 1.15);
  }

  function defaultControls() {
    return {
      headRotOffset: 0,
      torsoRotOffset: 0,
      earLOffset: 0,
      earROffset: 0,
      armWaveOffset: 0,
      ahogeOffset: 0,
      blinkOverride: -1,
      gazeXOverride: null,
      gazeYOverride: null,
    };
  }

  function evaluateState(actionId, uRaw) {
    const sid = ACTIONS[actionId] ? actionId : 'idle';
    const u = wrap01(uRaw);
    const th = u * TAU;
    const p = {
      state: sid,
      assetState: ACTIONS[sid].assetState || sid,
      u,
      pelvisX: 0,
      pelvisY: 0,
      scaleX: 1,
      scaleY: 1,
      poseYaw: null,
      posePitch: null,
      spinFrameIdx: -1,
      spinFrameSub: 0,
      spinSlotPos: -1,
      spinTurnFrac: -1,
      spinSwirl: 0,
      spinAngle: 0,
      torsoRot: 0,
      torsoScaleX: 1,
      torsoScaleY: 1,
      headRot: 0,
      headY: 0,
      earLRot: 0,
      earRRot: 0,
      ahogeBase: 0,
      ahogeTip: 0,
      bangsRot: 0,
      bangsLift: 0,
      sideLRot: 0,
      sideRRot: 0,
      skirtRot: 0,
      skirtSwing: 0,
      skirtFlare: 0,
      skirtFlip: 0,      // >0 flips outer lace hem UP into buoyant umbrella arc; <0 drapes sleekly down
      laceWaveAmp: 0,    // vertical vertical-flip ruffle flutter amplitude along bottom white lace hem (px)
      laceWavePhase: th,
      showPetticoatHint: 0,
      hemPhase: th,
      hemAmp: 0.5,
      hairSwingMid: 0,
      hairSwingTip: 0,
      hairLift: 0,
      hairFlare: 0, // horizontal bloom ratio [e.g. -0.016..+0.056]
      hairWavePhase: th,
      upperL: 0,
      foreL: 0,
      upperR: 0,
      foreR: 0,
      chinArmRot: 0,
      feetPinned: true,
      footLY: 0,
      footRY: 0,
      footLRot: 0,
      footRRot: 0,
      gazeX: 0,
      gazeY: 0,
      blink: 0,
      squint: 0,
      showSparkles: false,
      showQuestion: false,
      questionBobY: 0,
      questionRot: 0,
      showBubble: false,
      bubbleScale: 1,
      showZzz: false,
    };

    if (sid === 'idle') {
      const b01 = shapedBreath(u);
      const br = b01 * 2 - 1;
      const bLag = shapedBreath(u - 0.12) * 2 - 1;
      const wSlow = Math.sin(th - 0.7);
      p.pelvisY = -b01 * 5.2;
      p.torsoScaleX = 1 + b01 * 0.014;
      p.torsoScaleY = 1 - b01 * 0.015;
      p.torsoRot = br * 0.55;
      p.headY = -shapedBreath(u - 0.09) * 3.4;
      // Eyes dart crisply between natural holds (center -> right glance -> blink back left -> center) instead of radar sweeping!
      p.gazeX = saccadeWave(u, [[0.00, 0.16, 0.0], [0.22, 0.44, 0.62], [0.51, 0.72, -0.44], [0.79, 0.96, 0.0]]);
      p.gazeY = saccadeWave(u, [[0.00, 0.16, 0.0], [0.22, 0.44, -0.08], [0.51, 0.72, 0.06], [0.79, 0.96, 0.0]]);
      p.headRot = p.gazeX * 2.1 + bLag * 0.5;
      p.upperL = 1.2 + bLag * 1.9;
      p.foreL = shapedBreath(u - 0.22) * 2.8 - 1.4;
      p.upperR = -1.2 - bLag * 1.9;
      p.foreR = -(shapedBreath(u - 0.22) * 2.8 - 1.4);
      p.earLRot = bLag * 0.5;
      p.earRRot = -bLag * 0.5 - gentleEarFlick(u, 0.63, 0.075, -4.4);
      p.ahogeBase = bLag * 2.2;
      p.ahogeTip = Math.sin(th - 1.25) * 3.0;
      p.bangsRot = wSlow * 0.45;
      p.sideLRot = wSlow * 1.05;
      p.sideRRot = wSlow * 1.05;
      p.hairSwingMid = wSlow * 2.2;
      p.hairSwingTip = Math.sin(th - 1.25) * 4.4;
      p.hairLift = bLag * 1.1;
      p.hairFlare = b01 * 0.006;
      p.skirtRot = wSlow * 0.32;
      p.skirtSwing = wSlow * 1.9;
      p.skirtFlare = b01 * 0.008;
      p.skirtFlip = bLag * 1.8;
      p.laceWaveAmp = 1.2;
      p.laceWavePhase = th;
      p.blink = Math.max(continuousBlink(u, 0.47, 0.042), continuousBlink(u, 0.91, 0.036));
      return p;
    }

    if (sid === 'happy') {
      const h = wrap01(u * 2);
      const isCushion = h < 0.14;
      const squash = isCushion ? Math.sin((h / 0.14) * Math.PI) : 0;
      const airArc = isCushion ? 0 : Math.sin(((h - 0.14) / 0.86) * Math.PI);
      const lift = Math.pow(airArc, 0.62);
      // Alternating jaunty side lean per bounce with soft hang hold
      const sway = Math.tanh(Math.sin(th) * 1.55) / Math.tanh(1.55);
      const swLag = -Math.sin(th - 0.95);
      p.feetPinned = false;
      p.pelvisY = happyPelvisY(u);
      p.scaleY = 1 - squash * 0.092 + Math.pow(airArc, 0.45) * 0.044;
      p.scaleX = 1 + squash * 0.078 - Math.pow(airArc, 0.45) * 0.028;
      p.torsoRot = sway * 4.5;
      p.headRot = sway * 5.2;
      p.headY = happyVel(u - 0.05) * 4.0;

      // Snappy cheerful arm wave with crisp peak accent
      const wavePulse = Math.tanh(Math.sin(th * 2 - 0.55) * 1.45) / Math.tanh(1.45);
      p.upperL = Math.sin(th * 2 - 0.15) * 6.5 + sway * 2.2;
      p.foreL = wavePulse * 15.5;
      p.upperR = -Math.sin(th * 2 - 0.15) * 6.5 + sway * 2.2;
      p.foreR = -wavePulse * 15.5;

      p.footLY = -lift * 6.0 - Math.max(0, sway) * 11.0;
      p.footRY = -lift * 6.0 - Math.max(0, -sway) * 11.0;
      p.footLRot = lift * 13.0;
      p.footRRot = -lift * 13.0;

      // Grounded, weighty silky hair lag (calm horizontal sway, clean vertical parachute puff on drop)
      const vMid = happyVel(u - 0.08);
      const vTip = happyVel(u - 0.16);
      const vSkirt = happyVel(u - 0.048); // crisp cloth lag: presses down on launch (u~0.10), balloons up on drop (u~0.40) & landing (u~0.52)
      p.earLRot = 1.4 + vMid * 3.8;
      p.earRRot = -1.4 - vMid * 3.8;
      p.ahogeBase = sway * 4.8 - vMid * 7.4;
      p.ahogeTip = swLag * 7.2 - vTip * 10.5;
      p.bangsRot = -sway * 1.0;
      p.bangsLift = Math.max(-1.0, vMid * 4.8 + 1.2);
      p.hairSwingMid = swLag * 4.2;
      p.hairSwingTip = -Math.sin(th - 1.25) * 8.5;
      p.hairLift = vTip * 18.0;
      p.hairFlare = clamp(vMid * 0.032 + vTip * 0.016, -0.015, 0.052);

      // Expressive hand-animated Lolita bell-skirt: sleek & drawn down on launch, vividly kicked & curled UP on drop & landing recoil!
      const rawImpulse = vSkirt + squash * 0.62;
      p.skirtRot = -sway * 3.0;
      p.skirtSwing = swLag * 12.5;
      p.skirtFlare = clamp(0.012 + rawImpulse * 0.118, -0.062, 0.168);
      p.skirtFlip = clamp(rawImpulse * 36.0, -25.0, 46.0);
      p.laceWaveAmp = 6.5 + clamp(Math.max(0, rawImpulse) * 10.8 + Math.abs(vSkirt) * 3.2, 0, 14.5);
      p.laceWavePhase = th * 2 - 0.4;
      p.showPetticoatHint = clamp((p.skirtFlip - 10.0) / 28.0, 0, 1);
      p.showSparkles = true;
      return p;
    }

    if (sid === 'thinking') {
      const b01 = shapedBreath(u);
      const br = b01 * 2 - 1;
      const tap = doubleTap(u, 0.22, 0.35, 0.052); // natural "tap-tap ... hold" cheek gesture!
      p.pelvisY = -b01 * 3.6;
      p.torsoScaleX = 1 + b01 * 0.010;
      p.torsoScaleY = 1 - b01 * 0.011;
      p.torsoRot = -1.6 + br * 0.45;
      p.headRot = -4.2 + saccadeWave(u, [[0.0, 0.48, -0.6], [0.58, 0.88, 1.0]]) + tap * 0.55;
      p.headY = 1.4 - b01 * 2.0 + tap * 0.9;
      p.chinArmRot = -1.2 - tap * 2.8;
      p.earLRot = br * 0.7 + gentleEarFlick(u, 0.44, 0.09, -4.2);
      p.earRRot = -br * 0.6;
      p.ahogeBase = 4.0 + br * 2.0;
      p.ahogeTip = 4.8 + Math.sin(th - 1.2) * 3.0;
      p.bangsRot = 0.7 + br * 0.35;
      p.sideLRot = 1.6 + br * 0.75;
      p.sideRRot = 1.8 + br * 0.75;
      p.hairSwingMid = Math.sin(th - 0.65) * 1.5;
      p.hairSwingTip = Math.sin(th - 1.25) * 2.8;
      p.skirtRot = 0.4 + br * 0.3;
      p.skirtSwing = Math.sin(th - 0.75) * 1.6;
      p.skirtFlip = br * 0.8;
      p.laceWaveAmp = 0.6;
      // Thoughtful fixed-hold gaze shifts instead of swimming eyeballs
      p.gazeX = saccadeWave(u, [[0.0, 0.46, 0.48], [0.54, 0.84, 0.20], [0.91, 0.98, 0.48]]);
      p.gazeY = saccadeWave(u, [[0.0, 0.46, -0.40], [0.54, 0.84, -0.22], [0.91, 0.98, -0.40]]);
      p.blink = continuousBlink(u, 0.73, 0.044);
      p.showQuestion = true;
      p.questionBobY = Math.sin(th * 2) * 8.5;
      p.questionRot = Math.sin(th) * 5.8;
      return p;
    }

    if (sid === 'spin') {
      // Phase 1: Soft counter-twist crouch (u: 0 -> 0.072) whipping smoothly leftward into takeoff (0.072 -> 0.12)
      if (u < 0.12) {
        if (u < 0.072) {
          const k = smoothstep(0.0, 0.072, u);
          p.pelvisY = k * 11.5;
          p.scaleY = 1 - k * 0.060;
          p.scaleX = 1 + k * 0.052;
          p.poseYaw = 0.48 * k;
          p.posePitch = 0.11 * k;
          p.torsoRot = 2.8 * k;
          p.headRot = 4.0 * k;
          p.upperL = -7.5 * k;
          p.upperR = 7.5 * k;
          p.hairSwingMid = -6.5 * k;
          p.hairSwingTip = -12.0 * k;
          p.skirtSwing = -7.5 * k;
          p.skirtFlare = 0.022 * k;
        } else {
          const k = smoothstep(0.072, 0.12, u);
          p.pelvisY = lerp(11.5, 0.0, k);
          p.scaleY = lerp(0.940, 1.014, k);
          p.scaleX = lerp(1.052, 0.988, k);
          p.poseYaw = lerp(0.48, -0.44, k);
          p.posePitch = lerp(0.11, -0.03, k);
          p.torsoRot = lerp(2.8, -2.8, k);
          p.headRot = lerp(4.0, -3.8, k);
          p.upperL = lerp(-7.5, -24.0, k);
          p.foreL = -9.0 * k;
          p.upperR = lerp(7.5, 24.0, k);
          p.foreR = 9.0 * k;
          p.hairSwingMid = lerp(-6.5, 11.0, k);
          p.hairSwingTip = lerp(-12.0, 20.0, k);
          p.skirtSwing = lerp(-7.5, 12.0, k);
          p.skirtFlare = lerp(0.022, 0.058, k);
          p.skirtFlip = k * 13.0;
          p.showSparkles = k > 0.45;
        }
        return p;
      }
      // Phase 2: Adaptive N-frame (16-way @ 22.5 deg) continuous airborne 360-degree turnaround
      if (u < 0.86) {
        const k = (u - 0.12) / 0.74;
        const eased = lerp(k, k * k * (3 - 2 * k), 0.30);
        const air = Math.sin(k * Math.PI);
        const bell = Math.pow(air, 0.78);
        p.feetPinned = false;
        p.spinTurnFrac = eased;
        p.spinAngle = eased * TAU;
        p.spinSwirl = bell;
        p.pelvisY = -Math.pow(air, 0.72) * 29.0;
        p.scaleY = lerp(1.014, 1.0, Math.min(k, 1 - k) * 4.5) + air * 0.022 - (1 - air) * 0.006;
        p.scaleX = lerp(0.988, 1.0, Math.min(k, 1 - k) * 4.5) - air * 0.012 + (1 - air) * 0.005;
        p.torsoRot = eased <= 0.11
          ? lerp(-2.8, -1.8, smoothstep(0.0, 0.11, eased))
          : (eased >= 0.89 ? lerp(1.9, 1.4, smoothstep(0.89, 1.0, eased)) : -Math.sin(k * TAU) * 1.9);
        if (eased < 0.12) {
          const outT = smoothstep(0.0, 0.085, eased);
          p.poseYaw = lerp(-0.44, -0.78, outT);
          p.posePitch = -0.03;
          p.headRot = lerp(-3.8, -5.2, outT);
          p.upperL = lerp(-24.0, -32.0, outT);
          p.foreL = lerp(-9.0, -13.0, outT);
          p.upperR = lerp(24.0, 32.0, outT);
          p.foreR = lerp(9.0, 13.0, outT);
          p.hairSwingMid = lerp(11.0, 16.0, outT);
          p.hairSwingTip = lerp(20.0, 29.0, outT);
          p.hairFlare = 0.038;
          p.skirtSwing = lerp(12.0, 17.0, outT);
          p.skirtFlare = lerp(0.058, 0.090, outT);
          p.skirtFlip = lerp(13.0, 20.0, outT);
        } else if (eased > 0.88) {
          const inT = smoothstep(0.915, 1.0, eased);
          p.poseYaw = lerp(0.68, 0.22, inT);
          p.posePitch = lerp(-0.03, 0.02, inT);
          p.headRot = lerp(4.4, 1.8, inT);
          p.upperL = lerp(-32.0, -18.0, inT);
          p.foreL = lerp(-13.0, -6.0, inT);
          p.upperR = lerp(32.0, 18.0, inT);
          p.foreR = lerp(13.0, 6.0, inT);
          p.hairSwingMid = lerp(16.0, 12.0, inT);
          p.hairSwingTip = lerp(28.0, 22.0, inT);
          p.hairFlare = lerp(0.052, 0.038, inT);
          p.skirtSwing = lerp(17.0, 13.0, inT);
          p.skirtFlare = lerp(0.096, 0.076, inT);
          p.skirtFlip = lerp(21.0, 16.0, inT);
          p.laceWaveAmp = 5.4;
          p.laceWavePhase = eased * TAU * 2.0;
        }
        p.showSparkles = true;
        return p;
      }
      // Phase 3: C1-continuous cushioned landing returning cleanly to neutral (0 deg) for seamless repeat or exit
      const k = (u - 0.86) / 0.14;
      const land = Math.sin(k * Math.PI);
      const easeOut = smoothstep(0.0, 1.0, k);
      const tail = 1 - easeOut;
      p.pelvisY = land * 10.0;
      p.scaleY = 1 - land * 0.056;
      p.scaleX = 1 + land * 0.048;
      p.poseYaw = (0.22 * tail) - Math.sin(k * Math.PI) * 0.10 * easeOut;
      p.posePitch = lerp(0.02, 0.0, easeOut) + land * 0.06;
      p.torsoRot = 1.4 * tail - Math.sin(k * Math.PI) * 1.2 * easeOut;
      p.headRot = 1.8 * tail - Math.sin(k * Math.PI) * 1.7 * easeOut;
      p.upperL = -18.0 * tail;
      p.foreL = -6.0 * tail;
      p.upperR = 18.0 * tail;
      p.foreR = 6.0 * tail;
      p.hairSwingMid = 12.0 * tail;
      p.hairSwingTip = 22.0 * tail;
      p.hairFlare = 0.038 * tail;
      p.hairLift = land * 5.5;
      p.skirtSwing = 13.0 * tail;
      p.skirtFlare = 0.076 * tail + land * 0.024;
      p.skirtFlip = 16.0 * tail + land * 7.0;
      p.laceWaveAmp = tail * 5.4;
      p.laceWavePhase = TAU * 2.0 + k * 3.5;
      p.showPetticoatHint = clamp((p.skirtFlip - 10.0) / 26.0, 0, 0.52);
      p.ahogeBase = 7.0 * tail;
      p.ahogeTip = 11.5 * tail;
      p.spinSwirl = tail * 0.26;
      p.spinAngle = TAU + k * 0.50;
      p.showSparkles = tail > 0.25;
      return p;
    }

    // `sleep` — slow heavy drifting nod with a tiny adorable drowsy catch-and-settle!
    let nod = 0;
    if (u < 0.62) {
      nod = Math.pow(smoothstep(0.0, 0.62, u), 1.35); // slowly grows heavier downward
    } else if (u < 0.76) {
      nod = lerp(1.0, 0.32, smoothstep(0.62, 0.76, u)); // gentle drowsy catch upward
    } else {
      nod = lerp(0.32, 0.0, smoothstep(0.76, 1.0, u)); // settles peacefully into next breath
    }
    const breath = shapedBreath(u);
    p.pelvisY = 4.2 + nod * 5.6;
    p.scaleY = 0.992 - nod * 0.016;
    p.scaleX = 1.006 + nod * 0.014;
    p.torsoScaleX = 1 + breath * 0.015;
    p.torsoScaleY = 1 - breath * 0.012;
    p.torsoRot = nod * 1.5;
    p.headRot = nod * 4.4;
    p.headY = 1.5 + nod * 7.8;
    p.earLRot = -nod * 3.0;
    p.earRRot = nod * 3.0;
    p.ahogeBase = 2.8 + nod * 2.6;
    p.ahogeTip = 3.6 + nod * 3.8;
    p.bangsRot = -nod * 0.55;
    p.sideLRot = -nod * 1.1;
    p.sideRRot = -nod * 1.1;
    p.hairSwingMid = Math.sin(th - 0.7) * 0.9;
    p.hairSwingTip = Math.sin(th - 1.3) * 1.7;
    p.hairFlare = breath * 0.004;
    p.skirtFlare = 0.005 + nod * 0.011;
    p.laceWaveAmp = 0.4;
    p.showBubble = true;
    p.bubbleScale = 0.54 + breath * 0.62;
    p.showZzz = true;
    return p;
  }

  const CPU_CTX = undefined;
  class AgyRigV6Renderer {
    constructor(bundle, loadedImages, loadedProps, loadedSpinFrames = []) {
      this.spec = bundle.spec;
      this.images = loadedImages;
      this.props = loadedProps;
      this.spinFrames = Array.isArray(loadedSpinFrames) ? loadedSpinFrames : [];
      this.size = this.spec.canvasSize || 1024;
      this.eyeBuf = document.createElement('canvas');
      this.eyeBuf.width = 200;
      this.eyeBuf.height = 180;
      this.eyeCtx = this.eyeBuf.getContext('2d', CPU_CTX);
      this.skirtBuf = document.createElement('canvas');
      this.skirtBuf.width = 760;
      this.skirtBuf.height = 480;
      this.skirtCtx = this.skirtBuf.getContext('2d', CPU_CTX);
    }

    drawPart(ctx, sImgs, sParts, name) {
      const im = sImgs[name];
      const m = sParts[name];
      if (im && m) ctx.drawImage(im, m.x, m.y, m.w, m.h);
    }

    /** Adaptive-height seamless horizontal ribbon deformer (zero stripes, zero grid artifacts). */
    drawVerticalRibbon(ctx, im, m, anchorY, deformFn, slices = 28) {
      if (!im || !m) return null;
      const sh = m.h / slices;
      const spanY = Math.max(1, m.y + m.h - anchorY);
      const rows = new Array(slices + 1);
      for (let i = 0; i <= slices; i += 1) {
        const wy = m.y + i * sh;
        rows[i] = deformFn(clamp((wy - anchorY) / spanY, 0, 1.15), wy);
      }
      for (let i = 0; i < slices; i += 1) {
        const sy = i * sh;
        const r0 = rows[i];
        const r1 = rows[i + 1];
        const dx0 = r0.dx || 0;
        const dx1 = r1.dx || 0;
        const sx = ((r0.scaleX ?? 1) + (r1.scaleX ?? 1)) * 0.5;
        const cx = r0.cx ?? (m.x + m.w * 0.5);
        const y0 = m.y + sy + (r0.dy || 0);
        const y1 = m.y + sy + sh + (r1.dy || 0);
        const dySpan = Math.max(1, y1 - y0);
        const skewX = (dx1 - dx0) / dySpan;
        const srcH = Math.min(m.h - sy, sh + 1.0);
        ctx.save();
        ctx.transform(sx, 0, skewX, (dySpan + 1.0) / sh, cx - (cx - m.x) * sx + dx0, y0);
        ctx.drawImage(im, 0, sy, m.w, srcH, 0, 0, m.w, sh);
        ctx.restore();
      }
      return { rows, sh, m, slices };
    }

    drawSpinTurnFrame(ctx, im, m, p, queueGem, gemGlow, drift = 0, turnSquash = 1) {
      if (!im || !m) return;
      const natW = im.naturalWidth || im.width || m.w;
      const natH = im.naturalHeight || im.height || m.h;
      const slices = 28;
      const srcStep = natH / slices;
      const dstStep = m.h / slices;
      const anchorY = m.y + m.h * 0.34;
      const spanY = Math.max(1, m.y + m.h - anchorY);
      const cx = m.pivotX || 512;
      const bell = p.spinSwirl || 0;
      const ang = p.spinAngle || 0;

      const rows = new Array(slices + 1);
      for (let i = 0; i <= slices; i += 1) {
        const wy = m.y + i * dstStep;
        const t = clamp((wy - anchorY) / spanY, 0, 1);
        const wt = Math.pow(t, 1.5);
        const isHem = smoothstep(0.62, 0.96, t);
        // Strictly continuous angle-driven wave + monotonic cross-warp inertia (no per-frame sawtooth snap-back)
        const dx = drift * (1.0 - 0.36 * wt) + Math.sin(ang * 2.0 - t * 2.1) * 3.6 * wt * bell;
        const dy = -bell * (4.0 * wt + 3.4 * isHem) * (0.68 + 0.32 * Math.cos(ang * 2.0));
        const scaleX = turnSquash * (1.0 + bell * (0.020 * wt + 0.024 * isHem));
        rows[i] = { dx, dy, scaleX };
      }

      ctx.save();
      ctx.translate(cx, m.y + m.h * 0.55);
      if (p.torsoRot) ctx.rotate(p.torsoRot * DEG);
      ctx.translate(-cx, -(m.y + m.h * 0.55));
      for (let i = 0; i < slices; i += 1) {
        const sy = i * srcStep;
        const srcH = Math.min(natH - sy, srcStep + 0.85);
        const r0 = rows[i];
        const r1 = rows[i + 1];
        const sx = (r0.scaleX + r1.scaleX) * 0.5;
        const y0 = m.y + i * dstStep + r0.dy;
        const y1 = m.y + (i + 1) * dstStep + r1.dy;
        const dySpan = Math.max(0.8, y1 - y0);
        const skewX = (r1.dx - r0.dx) / dySpan;
        ctx.save();
        ctx.transform(sx, 0, skewX, (dySpan + 0.9) / dstStep, cx - (cx - m.x) * sx + r0.dx, y0);
        ctx.drawImage(im, 0, sy, natW, srcH, 0, 0, m.w, dstStep);
        ctx.restore();
      }
      if (Array.isArray(m.clip) && m.clip.length === 2 && gemGlow > 0.08) {
        const gx = cx + (m.clip[0] - cx) * turnSquash + drift;
        const cSize = (m.deg >= 300 || m.deg <= 30) ? 33.0 : 39.0;
        const cInt = (m.deg >= 300 || m.deg <= 30) ? 0.88 : 1.02;
        queueGem(gx, m.clip[1], cSize, 0.0, gemGlow * cInt, m.deg <= 70 ? 0.05 : 0.0);
      }
      ctx.restore();
    }

    drawAhoge(ctx, im, m, baseY, tipBend) {
      if (!im || !m) return;
      const slices = 16;
      const sh = m.h / slices;
      const span = Math.max(1, baseY - m.y);
      for (let i = 0; i < slices; i += 1) {
        const sy = i * sh;
        const wy = m.y + sy + sh * 0.5;
        const t = clamp((baseY - wy) / span, 0, 1);
        const dx = t * t * tipBend * 0.9;
        const dy = -Math.abs(dx) * 0.14;
        ctx.drawImage(im, 0, sy, m.w, Math.min(m.h - sy, sh + 1.0), m.x + dx, m.y + sy + dy, m.w, sh + 1.4);
      }
    }

    /**
     * Seamless two-bone single-sprite arm bend deformer (zero spliced black shoulder/elbow balls!).
     * Rotates the whole closed arm around shoulder `sh` by `upperDeg`, then smoothly bends cross-sections
     * near and past elbow `el` toward `tip` by an incremental `foreDeg` along a continuous circular arc.
     */
    drawArmBend(ctx, im, m, sh, el, tip, upperDeg, foreDeg, strips = 20) {
      if (!im || !m) return;
      const vx = tip[0] - sh[0];
      const vy = tip[1] - sh[1];
      const axisLen = Math.max(12, Math.hypot(vx, vy));
      const ang = Math.atan2(vy, vx);
      const ex = el[0] - sh[0];
      const ey = el[1] - sh[1];
      const elbowU = clamp((ex * vx + ey * vy) / (axisLen * axisLen), 0.25, 0.72);
      const totalBend = foreDeg * DEG;

      // Bounding projection extents of sprite rectangle in arm-aligned local frame (u along bone, v perpendicular)
      const ca = Math.cos(-ang);
      const sa = Math.sin(-ang);
      const corners = [
        [m.x - sh[0], m.y - sh[1]],
        [m.x + m.w - sh[0], m.y - sh[1]],
        [m.x + m.w - sh[0], m.y + m.h - sh[1]],
        [m.x - sh[0], m.y + m.h - sh[1]],
      ];
      let uMin = Infinity;
      let uMax = -Infinity;
      let vMin = Infinity;
      let vMax = -Infinity;
      for (const [cx, cy] of corners) {
        const u = cx * ca - cy * sa;
        const v = cx * sa + cy * ca;
        if (u < uMin) uMin = u;
        if (u > uMax) uMax = u;
        if (v < vMin) vMin = v;
        if (v > vMax) vMax = v;
      }
      const pad = 6;
      const lw = Math.ceil(uMax - uMin + pad * 2);
      const lh = Math.ceil(vMax - vMin + pad * 2);
      if (!this.armBuf) {
        this.armBuf = document.createElement('canvas');
        this.armCtx = this.armBuf.getContext('2d', CPU_CTX);
      }
      if (this.armBuf.width < lw) this.armBuf.width = lw;
      if (this.armBuf.height < lh) this.armBuf.height = lh;
      const ac = this.armCtx;
      ac.clearRect(0, 0, lw, lh);
      ac.save();
      ac.translate(-uMin + pad, -vMin + pad);
      ac.rotate(-ang);
      ac.drawImage(im, m.x - sh[0], m.y - sh[1], m.w, m.h);
      ac.restore();

      const du = lw / strips;
      const elbowX = elbowU * axisLen;
      const bendHalf = axisLen * 0.22;
      let curX = uMin - pad;
      let curY = 0;

      ctx.save();
      ctx.translate(sh[0], sh[1]);
      ctx.rotate(ang + upperDeg * DEG);
      for (let i = 0; i < strips; i += 1) {
        const u0 = (uMin - pad) + i * du;
        const uMid = u0 + du * 0.5;
        const f = smoothstep(elbowX - bendHalf, elbowX + bendHalf, uMid);
        const theta = f * totalBend;
        // Slightly widen strip overlap on the outside of the bend so zero hairline slit can ever appear
        const bleed = 2.2 + Math.abs(totalBend) * 18.0;
        const sx = Math.max(0, i * du - 0.8);
        const sw = Math.min(lw - sx, du + bleed);
        ctx.save();
        ctx.translate(curX, curY);
        ctx.rotate(theta);
        ctx.drawImage(this.armBuf, sx, 0, sw, lh, sx - i * du, vMin - pad, sw, lh);
        ctx.restore();
        curX += Math.cos(theta) * du;
        curY += Math.sin(theta) * du;
      }
      ctx.restore();
    }

    drawEyeContinuous(ctx, sImgs, sParts, tag, em, gazeX, gazeY, blink, squint = 0) {
      const scImg = sImgs[`eye_sclera_${tag}`];
      const scM = sParts[`eye_sclera_${tag}`];
      const irImg = sImgs[`eye_iris_${tag}`];
      const irM = sParts[`eye_iris_${tag}`];
      const laImg = sImgs[`eye_lash_open_${tag}`];
      const laM = sParts[`eye_lash_open_${tag}`];
      if (!scImg || !irImg || !scM || !irM) return;

      const midX = (em.openX0 + em.openX1) * 0.5;
      const halfW = (em.openX1 - em.openX0) * 0.5;
      const bPow = Math.pow(clamp(blink, 0, 1), 0.85);
      const q = smoothstep(0.0, 1.0, clamp(squint, 0, 1));
      const closeAmt = clamp(Math.max(bPow, q), 0, 1);

      // Blend smoothly between downward blink arc and gentle upward happy-crescent headpat squint
      const squintShare = (bPow + q) > 1e-4 ? clamp((q * 1.18) / (bPow + q * 1.18), 0, 1) : 0;
      const openEdgeY = em.lidTopY + 8.0;
      const blinkEdgeY = lerp(openEdgeY, em.closeY - 2.0, bPow);
      const squintEdgeY = lerp(openEdgeY, em.center[1] + 5.5, q);
      const curEdgeY = lerp(blinkEdgeY, squintEdgeY, squintShare);

      const blinkArch = lerp(-12.5, 8.8, smoothstep(0.0, 1.0, bPow));
      const squintArch = lerp(-12.5, -17.5, q);
      const arch = lerp(blinkArch, squintArch, squintShare);

      // Lower eyelid rises softly from the smiling cheek during petting so the eye narrows happily from both sides
      const botEdgeY = lerp(em.lidBotY + 12.0, em.center[1] + 6.5, q);
      const botArch = lerp(4.0, -14.0, q);
      const apertureCenter = (botEdgeY + botArch) - (curEdgeY + arch);

      const x0 = em.openX0 - (em.side < 0 ? 4.0 : 1.0);
      const x1 = em.openX1 + (em.side > 0 ? 4.0 : 1.0);
      const extL = em.openX0 - 16.0;
      const extR = em.openX1 + 16.0;
      const extScale = Math.pow((extR - extL) / Math.max(1, x1 - x0), 2);

      // Softly mask the painted lower-lash hint exposed when the smiling cheek rises during headpat squint
      if (q > 0.14) {
        const maskAlpha = smoothstep(0.14, 0.58, q) * 0.94;
        const innerX = em.side < 0 ? em.openX1 + 2 : em.openX0 - 2;
        const outerX = em.side < 0 ? em.openX0 - 4 : em.openX1 + 4;
        const my = em.lidBotY + 1.8;
        ctx.save();
        ctx.globalAlpha *= maskAlpha;
        const sg = ctx.createLinearGradient(innerX, my, outerX, my);
        sg.addColorStop(0, 'rgb(255, 229, 217)');
        sg.addColorStop(0.55, 'rgb(255, 215, 199)');
        sg.addColorStop(1, 'rgb(255, 208, 192)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(midX, my, halfW * 0.78, 7.2, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // Soft warm cheek blush bloom beneath the squinted eye when being petted
      if (q > 0.01) {
        const bx = midX + em.side * 12.0;
        const by = em.lidBotY + 18.0 - q * 3.5;
        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(1.38, 0.72);
        const bg = ctx.createRadialGradient(0, 0, 2, 0, 0, halfW * 0.76);
        bg.addColorStop(0, `rgba(255, 138, 166, ${(0.24 * q).toFixed(3)})`);
        bg.addColorStop(0.6, `rgba(255, 160, 184, ${(0.10 * q).toFixed(3)})`);
        bg.addColorStop(1, 'rgba(255, 168, 190, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(0, 0, halfW * 0.76, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      if (bPow < 0.96 && apertureCenter > 1.2) {
        const tw = scM.w + 12;
        const th = scM.h + 12;
        if (this.eyeBuf.width < tw) this.eyeBuf.width = tw;
        if (this.eyeBuf.height < th) this.eyeBuf.height = th;
        const tc = this.eyeCtx;
        tc.globalCompositeOperation = 'source-over';
        tc.clearRect(0, 0, tw, th);
        const tx0 = scM.x - 6;
        const ty0 = scM.y - 6;
        tc.drawImage(scImg, scM.x - tx0, scM.y - ty0);
        tc.globalCompositeOperation = 'source-atop';
        tc.drawImage(
          irImg,
          irM.x - tx0 + clamp(gazeX, -1.1, 1.1) * em.maxShiftX,
          irM.y - ty0 + clamp(gazeY, -1.1, 1.1) * em.maxShiftY - q * 2.5
        );
        const gr = tc.createLinearGradient(0, 4, 0, 28 + q * 8);
        gr.addColorStop(0, `rgba(92, 68, 142, ${(0.24 + q * 0.08).toFixed(3)})`);
        gr.addColorStop(1, 'rgba(92, 68, 142, 0)');
        tc.fillStyle = gr;
        tc.fillRect(0, 0, tw, 36);
        tc.globalCompositeOperation = 'source-over';

        ctx.save();
        if (closeAmt > 0.005) {
          // Exact quadratic Bezier control point (edgeY + 2 * arch) matches the lash parabola at every x with zero gap
          const topCtrlY = curEdgeY + 2.0 * arch * Math.min(1.22, 0.5 + 0.5 * extScale);
          const botCtrlY = botEdgeY + 2.0 * botArch * Math.min(1.18, 0.5 + 0.5 * extScale);
          ctx.beginPath();
          ctx.moveTo(extL, curEdgeY);
          ctx.quadraticCurveTo(midX, topCtrlY, extR, curEdgeY);
          ctx.lineTo(extR, botEdgeY);
          if (q > 0.005) {
            ctx.quadraticCurveTo(midX, botCtrlY, extL, botEdgeY);
          } else {
            ctx.lineTo(extL, em.lidBotY + 14);
          }
          ctx.closePath();
          ctx.clip();
        }
        ctx.drawImage(this.eyeBuf, 0, 0, tw, th, tx0, ty0, tw, th);
        ctx.restore();
      }

      // Track the native painted upper lash downward along the moving lid as it hand-offs smoothly to the vector arc
      if (laImg && laM && closeAmt < 0.56) {
        const lashFade = 1 - smoothstep(0.06, 0.52, closeAmt);
        const pivotY = laM.y + laM.h * 0.42;
        const dy = (curEdgeY - openEdgeY) * 0.86 + (arch - (-12.5)) * 0.28;
        const sy = lerp(1.0, 0.48, smoothstep(0.0, 0.52, closeAmt));
        ctx.save();
        ctx.globalAlpha *= lashFade;
        ctx.translate(midX, pivotY + dy);
        ctx.scale(1.0, sy);
        ctx.translate(-midX, -pivotY);
        ctx.drawImage(laImg, laM.x, laM.y, laM.w, laM.h);
        ctx.restore();
      }

      if (closeAmt > 0.02) {
        const [lr, lg, lb] = em.lashColor || [78, 38, 62];
        const alpha = smoothstep(0.02, 0.38, closeAmt);
        const thick = lerp(6.6, lerp(6.3, 7.6, squintShare), closeAmt);
        const up = [];
        const lo = [];
        for (let k = 0; k <= 28; k += 1) {
          const t = k / 28;
          const u = t * 2 - 1;
          const px = lerp(x0, x1, t);
          const py = curEdgeY + (1 - u * u) * arch;
          const env = Math.pow(Math.sin(t * Math.PI), 0.64) * (u * em.side > 0 ? 1.09 : 0.92);
          up.push([px, py - thick * env * 0.92]);
          lo.push([px, py + thick * env * 0.82]);
        }
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.fillStyle = `rgb(${lr},${lg},${lb})`;
        ctx.beginPath();
        ctx.moveTo(up[0][0], up[0][1]);
        for (let k = 1; k < up.length; k += 1) ctx.lineTo(up[k][0], up[k][1]);
        for (let k = lo.length - 1; k >= 0; k -= 1) ctx.lineTo(lo[k][0], lo[k][1]);
        ctx.closePath();
        ctx.fill();
        const ox = em.side < 0 ? x0 + 3 : x1 - 3;
        ctx.beginPath();
        ctx.moveTo(ox, curEdgeY - thick * 0.30);
        ctx.lineTo(ox + em.side * 7.6, curEdgeY - thick * (0.48 + 0.34 * squintShare));
        ctx.lineTo(ox + em.side * 1.6, curEdgeY + thick * 0.34);
        ctx.closePath();
        ctx.fill();
        const creaseY = curEdgeY - 11.5;
        ctx.strokeStyle = `rgba(${Math.min(255, lr + 112)}, ${Math.min(255, lg + 96)}, ${Math.min(255, lb + 88)}, ${(0.38 * closeAmt).toFixed(3)})`;
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(midX - halfW * 0.50, creaseY);
        ctx.quadraticCurveTo(midX, creaseY + arch * 0.85, midX + halfW * 0.50, creaseY);
        ctx.stroke();
        ctx.restore();
      }
    }

    /**
     * Four-tier volumetric Lolita bell-skirt renderer with edge-normal triangle dilation (zero seam slits)
     * and masked fold-shading across the flipping creamy-white double lace ruffles.
     * - Calm states (`idle`, `thinking`, `sleep`) draw the crisp native sprite directly with gentle waist bloom.
     * - Active states (`happy`) genuinely pull the hem downward/narrow on launch and flip/curl the lower navy edge
     *   and double white lace upward on drop & landing recoil, revealing a soft scalloped lilac-cream petticoat shadow.
     */
    drawSkirtVolumetric(ctx, im, m, waistPiv, p, cols = 20) {
      if (!im || !m) return;
      const cx = waistPiv[0];
      const cy = waistPiv[1];

      // Zero-subdivision native draw for calm motions so the matte navy fabric stays 100% pristine
      if (Math.abs(p.skirtFlip) < 2.6 && p.laceWaveAmp < 1.8) {
        const sx = 1 + p.skirtFlare;
        const sy = 1 - p.skirtFlare * 0.25;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.transform(sx, 0, p.skirtSwing / Math.max(180, m.h), sy, 0, 0);
        ctx.translate(-cx, -cy);
        ctx.drawImage(im, m.x, m.y, m.w, m.h);
        ctx.restore();
        return;
      }

      const halfW = Math.max(1, m.w * 0.5);
      const sw = m.w / cols;
      const fracs = [0.0, 0.44, 0.65, 0.81, 1.0];

      // 1. Soft shaded scalloped inner petticoat rim revealed only when airflow genuinely lifts the lace hem
      if (p.showPetticoatHint > 0.04) {
        const yBot = m.y + m.h;
        const yTopFill = m.y + m.h * 0.62;
        const span = halfW * (0.90 + p.skirtFlare * 0.72);
        const grad = ctx.createLinearGradient(cx, yBot - 76, cx, yBot + 8);
        grad.addColorStop(0, '#AEA0CC');
        grad.addColorStop(0.55, '#CFC4E4');
        grad.addColorStop(1, '#EBE5F6');
        const subN = 48;
        const rimPts = [];
        for (let i = 0; i <= subN; i += 1) {
          const r = (i / subN) * 2 - 1;
          const absR = Math.abs(r);
          const x = cx + r * span + p.skirtSwing * 0.80;
          const bellArc = (1 - r * r * 0.80) * 44;
          const lift = p.skirtFlip * (0.04 + 0.42 * Math.pow(absR, 1.5));
          const scallop = Math.abs(Math.sin(r * Math.PI * 6.0 - p.laceWavePhase * 0.25)) * 5.2;
          const wave = Math.sin(r * Math.PI * 2.4 - p.laceWavePhase + 0.45) * p.laceWaveAmp * 0.25 * (0.25 + 0.75 * absR);
          const y = yBot - 40 + bellArc - lift + wave + scallop + 11 * p.showPetticoatHint;
          rimPts.push([x, y]);
        }
        ctx.save();
        ctx.globalAlpha = p.showPetticoatHint * 0.94;
        ctx.beginPath();
        ctx.moveTo(rimPts[0][0], rimPts[0][1]);
        for (let i = 1; i < rimPts.length; i += 1) ctx.lineTo(rimPts[i][0], rimPts[i][1]);
        ctx.lineTo(cx + span * 0.68 + p.skirtSwing * 0.4, yTopFill);
        ctx.lineTo(cx - span * 0.68 + p.skirtSwing * 0.4, yTopFill);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        // Delicate hand-drawn radial shadow ribs inside the exposed petticoat underside
        ctx.strokeStyle = 'rgba(104, 82, 134, 0.30)';
        ctx.lineWidth = 2.0;
        for (let i = 4; i < subN; i += 4) {
          const [rx, ry] = rimPts[i];
          const tx = lerp(cx + p.skirtSwing * 0.35, rx, 0.56);
          ctx.beginPath();
          ctx.moveTo(tx, yTopFill + 24);
          ctx.lineTo(rx, ry - 4);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(rimPts[0][0], rimPts[0][1]);
        for (let i = 1; i < rimPts.length; i += 1) ctx.lineTo(rimPts[i][0], rimPts[i][1]);
        ctx.strokeStyle = 'rgba(82, 60, 108, 0.68)';
        ctx.lineWidth = 2.6;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      }

      // 2. Curved bell-skirt vertex lattice: apron & Gemini star (row 0..1) remain calm; bottom lace (row 2..4) flips vividly
      const flareWeights = [0.0, 0.14, 0.46, 0.86, 1.18];
      const swingWeights = [0.0, 0.16, 0.48, 0.82, 1.08];
      const liftWeights  = [0.0, 0.04, 0.22, 0.60, 1.00];
      const waveWeights  = [0.0, 0.00, 0.18, 0.60, 1.00];
      const laceWaveAt = (r) => {
        const absR = Math.abs(r);
        return (
          Math.sin(r * Math.PI * 2.5 - p.laceWavePhase) * p.laceWaveAmp * (0.36 + 0.64 * absR)
          + Math.cos(r * Math.PI * 4.5 + p.laceWavePhase * 0.5) * p.laceWaveAmp * 0.28 * (0.25 + 0.75 * absR)
        );
      };
      const gridPt = (ri, c) => {
        const wx = m.x + c * sw;
        const wy = m.y + fracs[ri] * m.h;
        if (ri === 0) return [wx, wy];
        const r = (wx - cx) / halfW;
        const absR = Math.abs(r);
        // Slightly amplify lift where the arched lace rim sits higher toward the left/right edges
        const edgeCurve = Math.pow(absR, 1.38);
        const cornerFlare = ri >= 3 ? (0.18 * absR * Math.max(0, p.skirtFlip / 46.0)) : 0;
        const flare = 1 + p.skirtFlare * flareWeights[ri] + cornerFlare;
        const lift = p.skirtFlip * liftWeights[ri] * (0.24 + 0.76 * edgeCurve);
        const wave = waveWeights[ri] * laceWaveAt(r);
        return [cx + (wx - cx) * flare + p.skirtSwing * swingWeights[ri], wy - lift + wave];
      };

      // True outward edge-normal polygon offset (handles thin high-aspect triangles cleanly with ZERO vertical hairline slits)
      const offsetTri = (p0, p1, p2, pad) => {
        const pts = [p0, p1, p2];
        const area2 = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
        const sgn = area2 >= 0 ? 1 : -1;
        const lines = pts.map((a, i) => {
          const b = pts[(i + 1) % 3];
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const len = Math.max(1e-3, Math.hypot(dx, dy));
          const nx = (sgn * dy) / len;
          const ny = (-sgn * dx) / len;
          return [a[0] + nx * pad, a[1] + ny * pad, dx, dy, nx, ny];
        });
        return pts.map((pt, i) => {
          const l1 = lines[(i + 2) % 3];
          const l2 = lines[i];
          const det = l1[2] * l2[3] - l1[3] * l2[2];
          if (Math.abs(det) < 1e-3) return [pt[0] + (l1[4] + l2[4]) * pad * 0.5, pt[1] + (l1[5] + l2[5]) * pad * 0.5];
          const t = ((l2[0] - l1[0]) * l2[3] - (l2[1] - l1[1]) * l2[2]) / det;
          let ox = l1[0] + l1[2] * t - pt[0];
          let oy = l1[1] + l1[3] * t - pt[1];
          const d = Math.hypot(ox, oy);
          const cap = pad * 2.8;
          if (d > cap) {
            ox = (ox / d) * cap;
            oy = (oy / d) * cap;
          }
          return [pt[0] + ox, pt[1] + oy];
        });
      };

      // Render warped opaque skirt into offscreen buffer so dynamic ruffle lighting composites strictly via source-atop
      const bx0 = cx - this.skirtBuf.width * 0.5;
      const by0 = m.y - 64;
      const sc = this.skirtCtx;
      sc.globalCompositeOperation = 'source-over';
      sc.clearRect(0, 0, this.skirtBuf.width, this.skirtBuf.height);
      sc.save();
      sc.translate(-bx0, -by0);

      const drawTri = (sx, sy, srcW, srcH, q0, q1, q2, isUpper) => {
        const [e0, e1, e2] = offsetTri(q0, q1, q2, 0.95);
        const a = isUpper ? (q1[0] - q0[0]) / srcW : (q1[0] - q2[0]) / srcW;
        const b = isUpper ? (q1[1] - q0[1]) / srcW : (q1[1] - q2[1]) / srcW;
        const cc = isUpper ? (q2[0] - q1[0]) / srcH : (q2[0] - q0[0]) / srcH;
        const dd = isUpper ? (q2[1] - q1[1]) / srcH : (q2[1] - q0[1]) / srcH;
        const padS = 2.0;
        const rx = Math.max(0, sx - padS);
        const ry = Math.max(0, sy - padS);
        const rw = Math.min(m.w - rx, srcW + (sx - rx) + padS);
        const rh = Math.min(m.h - ry, srcH + (sy - ry) + padS);
        sc.save();
        sc.beginPath();
        sc.moveTo(e0[0], e0[1]);
        sc.lineTo(e1[0], e1[1]);
        sc.lineTo(e2[0], e2[1]);
        sc.closePath();
        sc.clip();
        sc.transform(a, b, cc, dd, q0[0], q0[1]);
        sc.drawImage(im, rx, ry, rw, rh, rx - sx, ry - sy, rw, rh);
        sc.restore();
      };

      for (let ri = 0; ri < fracs.length - 1; ri += 1) {
        const sy = fracs[ri] * m.h;
        const sh = (fracs[ri + 1] - fracs[ri]) * m.h;
        for (let c = 0; c < cols; c += 1) {
          const sx = c * sw;
          const p00 = gridPt(ri, c);
          const p10 = gridPt(ri, c + 1);
          const p01 = gridPt(ri + 1, c);
          const p11 = gridPt(ri + 1, c + 1);
          drawTri(sx, sy, sw, sh, p00, p10, p11, true);
          drawTri(sx, sy, sw, sh, p00, p11, p01, false);
        }
      }

      // 3. Subtle painterly light/shadow ripple across the flipping lower lace band for crisp 3D cloth motion cue
      const shadeStrength = clamp((Math.abs(p.skirtFlip) + p.laceWaveAmp) / 48.0, 0, 1);
      if (shadeStrength > 0.12) {
        sc.globalCompositeOperation = 'source-atop';
        for (let c = 0; c < cols; c += 1) {
          const r = ((c + 0.5) / cols) * 2 - 1;
          const wVal = laceWaveAt(r) / Math.max(1, p.laceWaveAmp);
          const pTop0 = gridPt(2, c);
          const pTop1 = gridPt(2, c + 1);
          const pBot0 = gridPt(4, c);
          const pBot1 = gridPt(4, c + 1);
          const alpha = Math.abs(wVal) * 0.17 * shadeStrength;
          if (alpha < 0.02) continue;
          const my0 = (pTop0[1] + pTop1[1]) * 0.5;
          const my1 = (pBot0[1] + pBot1[1]) * 0.5;
          const sg = sc.createLinearGradient(0, my0, 0, my1);
          const col = wVal < 0 ? `rgba(255, 252, 246, ${alpha.toFixed(3)})` : `rgba(118, 92, 152, ${(alpha * 1.12).toFixed(3)})`;
          sg.addColorStop(0, 'rgba(255,255,255,0)');
          sg.addColorStop(0.55, col);
          sg.addColorStop(1, col);
          sc.fillStyle = sg;
          sc.beginPath();
          sc.moveTo(pTop0[0] - 0.6, pTop0[1]);
          sc.lineTo(pTop1[0] + 0.6, pTop1[1]);
          sc.lineTo(pBot1[0] + 0.6, pBot1[1] + 4);
          sc.lineTo(pBot0[0] - 0.6, pBot0[1] + 4);
          sc.closePath();
          sc.fill();
        }
      }
      sc.restore();
      ctx.drawImage(this.skirtBuf, bx0, by0);
    }

    drawGeminiSparkle(ctx, x, y, r, color, alpha, rot) {
      if (alpha < 0.04 || r < 2) return;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(r * 0.18, -r * 0.18, r, 0);
      ctx.quadraticCurveTo(r * 0.18, r * 0.18, 0, r);
      ctx.quadraticCurveTo(-r * 0.18, r * 0.18, -r, 0);
      ctx.quadraticCurveTo(-r * 0.18, -r * 0.18, 0, -r);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(104, 76, 126, 0.78)';
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    drawBoneDiamond(ctx, p0, p1, color) {
      const vx = p1[0] - p0[0];
      const vy = p1[1] - p0[1];
      const L = Math.max(1, Math.hypot(vx, vy));
      const nx = -vy / L;
      const ny = vx / L;
      const bw = Math.min(8.5, Math.max(3.5, L * 0.082));
      const mx = p0[0] + vx * 0.22;
      const my = p0[1] + vy * 0.22;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(mx + nx * bw, my + ny * bw);
      ctx.lineTo(p1[0], p1[1]);
      ctx.lineTo(mx - nx * bw, my - ny * bw);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.72;
      ctx.fill();
      ctx.globalAlpha = 0.96;
      ctx.strokeStyle = 'rgba(24, 14, 46, 0.92)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p0[0], p0[1], 4.8, 0, TAU);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    drawSpinSwirlRibbons(ctx, strength, ang, isFront) {
      if (strength < 0.06) return;
      const startA = isFront ? 0.08 * Math.PI : 1.08 * Math.PI;
      const endA = isFront ? 0.92 * Math.PI : 1.92 * Math.PI;
      const bands = [
        { cy: 810, rx: 326, ry: 78, w: 20, col: 'rgba(116, 188, 255, 0.72)', off: 0 },
        { cy: 738, rx: 288, ry: 66, w: 15, col: 'rgba(174, 132, 255, 0.68)', off: 0.7 },
        { cy: 588, rx: 256, ry: 56, w: 12, col: 'rgba(244, 160, 208, 0.56)', off: 1.5 },
      ];
      ctx.save();
      ctx.lineCap = 'round';
      for (const b of bands) {
        const pulse = 0.72 + 0.28 * Math.sin(ang * 2 + b.off);
        const rx = b.rx * (0.86 + 0.16 * strength);
        const ry = b.ry * (0.88 + 0.14 * strength);
        const grad = ctx.createLinearGradient(512 - rx, b.cy, 512 + rx, b.cy);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.28, b.col);
        grad.addColorStop(0.5, b.col);
        grad.addColorStop(0.72, b.col);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = clamp(strength * pulse * (isFront ? 0.92 : 0.68), 0, 1);
        ctx.strokeStyle = grad;
        ctx.lineWidth = b.w * strength;
        ctx.beginPath();
        ctx.ellipse(512, b.cy, rx, ry, -0.05, startA, endA);
        ctx.stroke();
        // Delicate white highlight filament down the ribbon centerline
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = Math.max(2, b.w * 0.28 * strength);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawGeminiGemShimmer(ctx, cx, cy, r, tSec, phaseOff = 0, intensity = 1.0, baseRot = 0, mode = 'calm') {
      if (intensity <= 0.02) return;
      const celebrate = mode === 'celebrate';
      const period = celebrate ? 3.0 : 9.6;
      const winDur = celebrate ? 1.08 : 1.28;
      const t = (Number(tSec) || 0) + (celebrate ? phaseOff * 0.32 : phaseOff);
      const local = ((t % period) + period) % period;
      const inSweep = local < winDur;
      const u = inSweep ? local / winDur : 0;
      const env = inSweep ? Math.pow(Math.sin(u * Math.PI), 1.65) : 0;
      const flash = inSweep ? Math.pow(Math.sin(u * Math.PI), 2.8) : 0;

      const drawRayStar = (x, y, rx, ry, rot, alpha, tint, pinch = 0.068) => {
        if (alpha < 0.03 || Math.max(rx, ry) < 1.5) return;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.beginPath();
        const kx = rx * pinch;
        const ky = ry * pinch;
        ctx.moveTo(0, -ry);
        ctx.quadraticCurveTo(kx, -ky, rx, 0);
        ctx.quadraticCurveTo(kx, ky, 0, ry);
        ctx.quadraticCurveTo(-kx, ky, -rx, 0);
        ctx.quadraticCurveTo(-kx, -ky, 0, -ry);
        ctx.closePath();
        ctx.fillStyle = tint;
        ctx.fill();
        ctx.restore();
      };

      const drawFacetGlint = (x, y, sr, rot, alpha, haloCol, pinch = 0.088) => {
        if (alpha < 0.04 || sr < 2.0) return;
        drawRayStar(x, y, sr * 1.30, sr * 1.30, rot, alpha * 0.56, haloCol, pinch * 1.35);
        drawRayStar(x, y, sr, sr, rot, alpha * 0.95, '#FFFFFF', pinch);
        ctx.save();
        ctx.globalAlpha = clamp(alpha * 0.90, 0, 1);
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1.1, sr * 0.10), 0, TAU);
        ctx.fill();
        ctx.restore();
      };

      // 1. Subtle restful crystal sheen at all times; blooms smoothly only during the periodic glint sweep
      const glow = clamp((0.20 + 1.05 * env) * intensity, 0, 1.45);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const haloR = r * (1.24 + 0.52 * env);
      const hg = ctx.createRadialGradient(cx, cy, r * 0.10, cx, cy, haloR);
      hg.addColorStop(0, `rgba(186, 238, 255, ${(0.24 * glow).toFixed(3)})`);
      hg.addColorStop(0.45, `rgba(104, 192, 255, ${(0.20 * glow).toFixed(3)})`);
      hg.addColorStop(0.78, `rgba(170, 124, 255, ${(0.11 * glow).toFixed(3)})`);
      hg.addColorStop(1, 'rgba(170, 124, 255, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, 0, TAU);
      ctx.fill();

      if (!inSweep || env < 0.04) {
        ctx.restore();
        return;
      }

      // 2. Occasional slender diffraction cross-rays bursting cleanly past the facet edges
      const cCap = Math.min(1.15, intensity);
      const rayLen = r * (0.78 + 0.72 * flash) * Math.min(1.18, 0.75 + 0.32 * intensity);
      drawRayStar(cx, cy, rayLen, rayLen * 1.08, baseRot + (u - 0.5) * 0.16, env * 0.78 * cCap, '#AEE9FF', 0.056);
      drawRayStar(cx, cy, rayLen * 0.50, rayLen * 0.50, baseRot + Math.PI * 0.25, flash * 0.54 * cCap, '#E8DCFF', 0.070);
      ctx.restore();

      // 3. Crisp slender white sparkle core + two staggered facet twinkles (no continuous strobe between sweeps)
      drawRayStar(cx, cy, rayLen * 0.92, rayLen * 1.00, baseRot + (u - 0.5) * 0.16, flash * 0.48 * cCap, 'rgba(72, 168, 255, 0.90)', 0.062);
      drawRayStar(cx, cy, rayLen * 0.70, rayLen * 0.76, baseRot + (u - 0.5) * 0.16, flash * 0.92 * cCap, '#FFFFFF', 0.048);
      const g1 = Math.pow(Math.sin(clamp((u - 0.05) / 0.72, 0, 1) * Math.PI), 1.8);
      const g2 = Math.pow(Math.sin(clamp((u - 0.26) / 0.70, 0, 1) * Math.PI), 1.8);
      drawFacetGlint(cx - r * 0.48, cy - r * 0.44, r * (0.24 + 0.42 * g1), baseRot + u * 0.22, g1 * 0.94 * cCap, 'rgba(66, 174, 255, 0.90)', 0.082);
      drawFacetGlint(cx + r * 0.48, cy + r * 0.38, r * (0.18 + 0.34 * g2), baseRot - u * 0.18, g2 * 0.86 * cCap, 'rgba(150, 120, 255, 0.88)', 0.088);
    }

    render(ctx, ctxSize, rawPose, opts = {}) {
      const {
        bg = null,
        showBones = false,
        showShadow = true,
        controls = null,
        soloLayer = null,
        padScale = 0.885,
        baseY = 984,
        outlinePx = 0,
        outlineColor = '#2B1E3D',
        enableAO = false,
        timeSec = 0,
        gemGlow = 0,
        gemMode = 'calm',
        unmirrorText = false,
      } = opts;
      const p = controls ? {
        ...rawPose,
        headRot: rawPose.headRot + (controls.headRotOffset || 0),
        torsoRot: rawPose.torsoRot + (controls.torsoRotOffset || 0),
        earLRot: rawPose.earLRot + (controls.earLOffset || 0),
        earRRot: rawPose.earRRot + (controls.earROffset || 0),
        foreL: rawPose.foreL + (controls.armWaveOffset || 0),
        foreR: rawPose.foreR - (controls.armWaveOffset || 0),
        chinArmRot: rawPose.chinArmRot + (controls.armWaveOffset || 0) * 0.22,
        ahogeBase: rawPose.ahogeBase + (controls.ahogeOffset || 0),
        ahogeTip: rawPose.ahogeTip + (controls.ahogeOffset || 0) * 1.2,
        blink: controls.blinkOverride >= 0 ? controls.blinkOverride : rawPose.blink,
        gazeX: controls.gazeXOverride !== null && controls.gazeXOverride !== undefined ? controls.gazeXOverride : rawPose.gazeX,
        gazeY: controls.gazeYOverride !== null && controls.gazeYOverride !== undefined ? controls.gazeYOverride : rawPose.gazeY,
      } : rawPose;

      const sid = p.assetState || (this.spec.states[p.state] ? p.state : (ACTIONS[p.state]?.assetState || 'idle'));
      const sm = this.spec.states[sid];
      const sImgs = this.images[sid];
      const sParts = sm.parts;
      const scale = ctxSize / this.size;
      const is34Native = sid === 'sleep';
      const yaw = clamp(p.yaw || 0, -1, 1) * (is34Native ? 0.36 : 1.0);
      const pitch = clamp(p.pitch || 0, -1, 1) * (is34Native ? 0.42 : 1.0);
      const bodyYaw = clamp(p.bodyYaw ?? yaw * 0.54, -1, 1) * (is34Native ? 0.36 : 1.0);
      const useOutline = !soloLayer && outlinePx > 0.25;

      const outCtx = ctx;
      outCtx.save();
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.clearRect(0, 0, ctxSize, ctxSize);
      if (bg) {
        outCtx.fillStyle = bg;
        outCtx.fillRect(0, 0, ctxSize, ctxSize);
      }

      if (useOutline) {
        if (!this.bodyComp) {
          this.bodyComp = document.createElement('canvas');
          this.bodyCompCtx = this.bodyComp.getContext('2d', CPU_CTX);
          this.rimBuf = document.createElement('canvas');
          this.rimCtx = this.rimBuf.getContext('2d', CPU_CTX);
        }
        if (this.bodyComp.width !== ctxSize || this.bodyComp.height !== ctxSize) {
          this.bodyComp.width = ctxSize;
          this.bodyComp.height = ctxSize;
          this.rimBuf.width = ctxSize;
          this.rimBuf.height = ctxSize;
        }
        ctx = this.bodyCompCtx;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'medium';
        ctx.clearRect(0, 0, ctxSize, ctxSize);
      }
      ctx.scale(scale, scale);

      ctx.save();
      ctx.translate(512, baseY);
      ctx.scale(padScale, padScale);
      ctx.translate(-512, -991);

      if (showShadow && !soloLayer && !useOutline) {
        const lf = p.feetPinned ? clamp(1 + p.pelvisY / 360, 0.86, 1.06) : clamp(1 + p.pelvisY / 195, 0.48, 1.08);
        ctx.save();
        ctx.translate(sm.root[0] + p.pelvisX * 0.6, sm.root[1]);
        ctx.scale(lf, lf * 0.21);
        const sg = ctx.createRadialGradient(0, 0, 8, 0, 0, 158);
        sg.addColorStop(0, `rgba(110, 84, 168, ${(0.25 * lf).toFixed(3)})`);
        sg.addColorStop(1, 'rgba(110, 84, 168, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(0, 0, 158, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      const bones = [];
      const pendingGems = [];
      const toLog = (pt) => {
        const m = ctx.getTransform();
        return [(m.a * pt[0] + m.c * pt[1] + m.e) / scale, (m.b * pt[0] + m.d * pt[1] + m.f) / scale];
      };
      const queueGem = (x, y, r, phaseOff, intensity, baseRot = 0) => {
        if (intensity <= 0.02) return;
        if (!useOutline) {
          this.drawGeminiGemShimmer(ctx, x, y, r, timeSec, phaseOff, intensity, baseRot, gemMode);
          return;
        }
        const m = ctx.getTransform();
        const gx = (m.a * x + m.c * y + m.e) / scale;
        const gy = (m.b * x + m.d * y + m.f) / scale;
        const gr = r * (Math.hypot(m.a, m.b) / scale);
        const worldRot = Math.atan2(m.b, m.a) + baseRot;
        pendingGems.push([gx, gy, gr, phaseOff, intensity, worldRot]);
      };
      const rec = (p0, p1, col) => { if (showBones) bones.push([toLog(p0), toLog(p1), col]); };
      const withPivot = (piv, deg, fn, tx = 0, ty = 0, sx = 1, sy = 1) => {
        ctx.save();
        ctx.translate(piv[0] + tx, piv[1] + ty);
        if (deg) ctx.rotate(deg * DEG);
        if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
        ctx.translate(-piv[0], -piv[1]);
        fn();
        ctx.restore();
      };
      const spinMetaList = Array.isArray(this.spec.spinFrames) ? this.spec.spinFrames : [];
      const spinIdx = !soloLayer && Number.isInteger(p.spinFrameIdx) ? p.spinFrameIdx : -1;
      const activeSpinImg = spinIdx >= 0 ? this.spinFrames[spinIdx] : null;
      const activeSpinMeta = spinIdx >= 0 ? spinMetaList[spinIdx] : null;
      const enterPelvis = (fn, doRec = false) => withPivot(sm.root, 0, () => {
        if (doRec) rec(sm.root, sm.pelvis, '#5B4B8A');
        withPivot(sm.pelvis, 0, fn, p.pelvisX, p.pelvisY);
      }, 0, 0, p.scaleX, p.scaleY);
      const enterTorso = (fn, doRec = false) => withPivot(sm.torso, p.torsoRot, () => {
        if (doRec) rec(sm.torso, sm.head, '#4F7BFF');
        fn();
      }, bodyYaw * 4.5, 0, p.torsoScaleX * (1 - Math.abs(bodyYaw) * 0.032), p.torsoScaleY);
      const enterHead = (fn, doRec = false) => withPivot(sm.head, p.headRot, () => {
        if (doRec) rec(sm.head, [sm.head[0], sm.head[1] - 220], '#9B5CFF');
        fn();
      }, yaw * 4.0, p.headY + pitch * 3.0);

      const drawArm = (tag) => {
        const isL = tag === 'L';
        const singleName = isL ? 'arm_L' : 'arm_R';
        if (sImgs[singleName]) {
          const sh = sm[singleName];
          const el = sm[isL ? 'elbow_L' : 'elbow_R'];
          const tip = sm[isL ? 'hand_L' : 'hand_R'];
          const uRot = isL ? p.upperL : p.upperR;
          const fRot = isL ? p.foreL : p.foreR;
          const sideSign = isL ? 1 : -1;
          const armSx = clamp(1 + bodyYaw * sideSign * 0.11, 0.84, 1.10);
          const armTx = -bodyYaw * 2.5 + (bodyYaw * sideSign < 0 ? -bodyYaw * sideSign * sideSign * 5.0 : 0);
          withPivot(sh, 0, () => {
            this.drawArmBend(ctx, sImgs[singleName], sParts[singleName], sh, el, tip, uRot, fRot, 22);
          }, armTx, 0, armSx, 1);
          if (showBones) {
            withPivot(sh, uRot, () => {
              rec(sh, el, '#FF7A2F');
              withPivot(el, fRot, () => rec(el, tip, '#FFB02E'));
            });
          }
          return;
        }
      };

      const drawFeet = () => {
        for (const [name, fy, frot, sideSign] of [['foot_L', p.footLY, p.footLRot, 1], ['foot_R', p.footRY, p.footRRot, -1]]) {
          const fp = sm[name];
          withPivot(fp, frot, () => {
            this.drawPart(ctx, sImgs, sParts, name);
            rec([fp[0], fp[1] - 78], fp, '#2BB3A3');
          }, -bodyYaw * 4.5, fy + bodyYaw * sideSign * 2.6, clamp(1 + bodyYaw * sideSign * 0.04, 0.94, 1.05), 1);
        }
      };

      if (soloLayer && soloLayer !== 'hair_back') {
        if (sImgs[soloLayer]) {
          this.drawPart(ctx, sImgs, sParts, soloLayer);
        } else if (soloLayer === 'arms') {
          for (const k of ['arm_R', 'arm_L', 'cradle_arm', 'chin_arm', 'arms_clasped']) this.drawPart(ctx, sImgs, sParts, k);
        } else if (soloLayer === 'ears') {
          this.drawPart(ctx, sImgs, sParts, 'ear_L');
          this.drawPart(ctx, sImgs, sParts, 'ear_R');
        }
        ctx.restore();
        outCtx.restore();
        return;
      }

      // LAYER 1: SINGLE 100% SOLID HOLE-FREE BACK HAIR CURTAIN (or full rear silhouette when mid-spin!)
      const worldHeadSin = Math.sin((p.torsoRot + p.headRot) * DEG);
      const anc = sm.hairAnchor;
      const drawBackHairCurtain = () => {
        const hbShiftX = -yaw * 25.0;
        const hbShiftY = -pitch * 10.5;
        const renderHairTo = (targetCtx) => this.drawVerticalRibbon(targetCtx, sImgs.hair_back, sParts.hair_back, anc[1], (t, wy) => {
          const wt = Math.pow(clamp(t, 0, 1), 1.55);
          const wMid = smoothstep(0.18, 0.72, t);
          const wTip = smoothstep(0.45, 1.0, t);
          const grav = Math.max(0, wy - anc[1]) * worldHeadSin * 0.86 * smoothstep(0.05, 0.58, t);
          const sw = p.hairSwingMid * wMid * (1 - 0.35 * wTip) + p.hairSwingTip * wt;
          const scaleX = clamp(1 + p.hairFlare * Math.pow(t, 1.48), 0.94, 1.11);
          const dy = -p.hairLift * Math.pow(t, 1.52) - Math.abs(sw) * 0.04 * wTip;
          return { dx: hbShiftX + grav + sw, dy: hbShiftY + dy, scaleX, cx: anc[0] };
        }, 48);

        let info = null;
        if (enableAO && !soloLayer && sParts.hair_back) {
          if (!this.hairBuf) {
            this.hairBuf = document.createElement('canvas');
            this.hairBuf.width = 960;
            this.hairBuf.height = 860;
            this.hairCtx = this.hairBuf.getContext('2d', CPU_CTX);
          }
          const hc = this.hairCtx;
          const bx = 32;
          const by = 140;
          hc.globalCompositeOperation = 'source-over';
          hc.imageSmoothingEnabled = true;
          hc.imageSmoothingQuality = 'medium';
          hc.clearRect(0, 0, 960, 860);
          hc.save();
          hc.translate(-bx, -by);
          info = renderHairTo(hc);
          hc.globalCompositeOperation = 'source-atop';
          const shCx = anc[0] + yaw * 14.0;
          const shCy = 468.0 + pitch * 14.0;
          const hg = hc.createRadialGradient(shCx, shCy, 98, shCx, shCy, 266);
          hg.addColorStop(0, 'rgba(96, 72, 140, 0.16)');
          hg.addColorStop(0.68, 'rgba(116, 92, 160, 0.06)');
          hg.addColorStop(1, 'rgba(116, 92, 160, 0)');
          hc.fillStyle = hg;
          hc.fillRect(bx, by, 960, 860);
          hc.restore();
          ctx.drawImage(this.hairBuf, bx, by);
        } else {
          info = renderHairTo(ctx);
        }
        return info;
      };

      const renderSkeletonBody = () => {
      if (!soloLayer || soloLayer === 'hair_back') {
        enterPelvis(() => enterTorso(() => enterHead(() => {
          const info = drawBackHairCurtain();
          if (showBones && info) {
            const sample = (rx, col) => {
              const idxs = [0.22, 0.48, 0.74, 1.0].map((f) => Math.round(f * info.slices));
              const pts = idxs.map((idx) => {
                const r = info.rows[idx];
                const wy = info.m.y + idx * info.sh;
                return [anc[0] + (rx - anc[0]) * r.scaleX + r.dx, wy + r.dy];
              });
              for (let k = 0; k < 3; k += 1) rec(pts[k], pts[k + 1], col);
            };
            sample(anc[0] - 210, '#C27BFF');
            sample(anc[0] + 210, '#C27BFF');
          }
        })), true);
      }

      if (soloLayer === 'hair_back') {
        ctx.restore();
        if (showBones) for (const [p0, p1, col] of bones) this.drawBoneDiamond(outCtx, p0, p1, col);
        outCtx.restore();
        return;
      }

      // LAYER 2: GROUND-PINNED FEET
      if (p.feetPinned) drawFeet();

      enterPelvis(() => {
        if (!p.feetPinned) drawFeet();

        // LAYER 3: COMPLETE CLOSED ARMS BEHIND BODICE SHOULDER RUFFLES (draw far arm first for accurate depth)
        enterTorso(() => {
          if (bodyYaw >= 0) {
            drawArm('R');
            drawArm('L');
          } else {
            drawArm('L');
            drawArm('R');
          }
        });

        // LAYER 4: STANDALONE CLOSED VOLUMETRIC SKIRT (gentle horizontal parallax + sparkling Gemini apron emblem!)
        withPivot(sm.skirt, p.skirtRot, () => {
          this.drawSkirtVolumetric(ctx, sImgs.skirt, sParts.skirt, sm.skirt, p, 20);
          if (gemGlow > 0.02) {
            const gx = is34Native ? 544.0 : 512.0;
            const gy = (is34Native ? 772.0 : 761.0) - (p.skirtFlip || 0) * 0.04;
            queueGem(gx + (p.skirtSwing || 0) * 0.14, gy, 38.0, 4.7, gemGlow * (is34Native ? 0.85 : 0.96), is34Native ? 0.06 : 0.0);
          }
          rec(sm.skirt, [sm.skirt[0], sm.skirt[1] + 225 - p.skirtFlip * 0.45], '#D966B8');
        }, bodyYaw * 5.0, 0, 1 - Math.abs(bodyYaw) * 0.025, 1);

        // LAYER 5: STANDALONE ARMLESS BODICE WITH COMPLETE SOFT NECK
        enterTorso(() => {
          this.drawPart(ctx, sImgs, sParts, 'torso');

          // LAYER 6: FRONT-RESTING ARMS (`thinking` horizontal cradling arm, `sleep` clasped arms & hands)
          if (sImgs.cradle_arm) {
            withPivot(sm.cradle_arm, p.chinArmRot * 0.32, () => {
              this.drawPart(ctx, sImgs, sParts, 'cradle_arm');
              rec(sm.cradle_arm, [sm.cradle_arm[0] - 134, sm.cradle_arm[1] + 78], '#FF7A2F');
            }, bodyYaw * 6.0, -p.headY * 0.25);
          }
          if (sImgs.arms_clasped) {
            withPivot(sm.arms_clasped, 0, () => {
              this.drawPart(ctx, sImgs, sParts, 'arms_clasped');
              rec(sm.arms_clasped, [sm.arms_clasped[0] + 8, sm.arms_clasped[1] + 106], '#FF7A2F');
            }, bodyYaw * 5.5, (1 - p.torsoScaleY) * 110.0);
          }

          // LAYER 7–14: 2.5D SPHERICAL HEAD (ears back, blank face center w/ dynamic bangs shadow, eyes/expr/bangs/hairclip forward!)
          enterHead(() => {
            const earShiftX = -yaw * 12.0;
            const earShiftY = -pitch * 6.5;
            withPivot(sm.ear_L, p.earLRot, () => {
              this.drawPart(ctx, sImgs, sParts, 'ear_L');
              rec(sm.ear_L, sid === 'thinking' || sid === 'sleep' ? [sm.ear_L[0] - 118, sm.ear_L[1] - 14] : [sm.ear_L[0] - 52, sm.ear_L[1] - 118], '#FF4D8D');
            }, earShiftX, earShiftY, clamp(1 + yaw * 0.14, 0.78, 1.13), 1);
            withPivot(sm.ear_R, p.earRRot, () => {
              this.drawPart(ctx, sImgs, sParts, 'ear_R');
              rec(sm.ear_R, sid === 'sleep' ? [sm.ear_R[0] + 88, sm.ear_R[1] + 4] : [sm.ear_R[0] + 48, sm.ear_R[1] - 114], '#FF4D8D');
            }, earShiftX, earShiftY, clamp(1 - yaw * 0.18, 0.78, 1.13), 1);

            const faceKey = sImgs.face_base ? 'face_base' : 'head_base';
            const fbM = sParts[faceKey];
            const bangsTx = yaw * 9.5;
            const bangsTy = pitch * 5.2;
            const featTx = yaw * 14.5;
            const featTy = pitch * 7.8;

            if (enableAO && sImgs.front_bangs && fbM) {
              if (!this.faceBuf) {
                this.faceBuf = document.createElement('canvas');
                this.faceBuf.width = 620;
                this.faceBuf.height = 560;
                this.faceCtx = this.faceBuf.getContext('2d', CPU_CTX);
                this.bangShadBuf = document.createElement('canvas');
                this.bangShadBuf.width = 620;
                this.bangShadBuf.height = 560;
                this.bangShadCtx = this.bangShadBuf.getContext('2d', CPU_CTX);
              }
              const fx0 = 202;
              const fy0 = 92;
              const fc = this.faceCtx;
              const fm = sParts.front_bangs;
              // Build tinted silhouette of `front_bangs` shifted slightly downward for soft spherical forehead cast shadow
              const bsc = this.bangShadCtx;
              bsc.globalCompositeOperation = 'source-over';
              bsc.clearRect(0, 0, 620, 560);
              bsc.drawImage(sImgs.front_bangs, fm.x - fx0 + bangsTx * 0.95, fm.y - fy0 + bangsTy + 13 - p.bangsLift * 0.65, fm.w, fm.h);
              bsc.globalCompositeOperation = 'source-in';
              bsc.fillStyle = 'rgba(142, 98, 132, 0.14)';
              bsc.fillRect(0, 0, 620, 560);

              fc.globalCompositeOperation = 'source-over';
              fc.clearRect(0, 0, 620, 560);
              fc.drawImage(sImgs[faceKey], fbM.x - fx0, fbM.y - fy0, fbM.w, fbM.h);
              fc.globalCompositeOperation = 'source-atop';
              // Directional soft 3D cheek shading opposite to head turn angle
              const litX = 512 - fx0 - yaw * 68;
              const litY = 438 - fy0 - pitch * 36;
              const fg = fc.createRadialGradient(litX, litY, 82, 512 - fx0, 442 - fy0, 272);
              fg.addColorStop(0, 'rgba(255, 250, 245, 0)');
              fg.addColorStop(0.72, 'rgba(196, 146, 168, 0.04)');
              fg.addColorStop(1, 'rgba(148, 110, 162, 0.11)');
              fc.fillStyle = fg;
              fc.fillRect(0, 0, 620, 560);
              // Softly feathered forehead bangs shadow
              fc.save();
              fc.filter = 'blur(5px)';
              fc.drawImage(this.bangShadBuf, 0, 0);
              fc.restore();
              ctx.drawImage(this.faceBuf, fx0, fy0);
            } else {
              this.drawPart(ctx, sImgs, sParts, faceKey);
              if (is34Native && gemGlow > 0.02) {
                queueGem(706.0, 338.0, 40.0, 0.0, gemGlow * 0.92, 0.18);
              }
            }

            if (sImgs.expr_overlay) {
              withPivot([512, 448], 0, () => {
                this.drawPart(ctx, sImgs, sParts, 'expr_overlay');
              }, featTx, featTy, 1 - Math.abs(yaw) * 0.055, 1);
            }

            if (sm.hasEyes && sm.eyes) {
              withPivot(sm.eyes.L.center, 0, () => {
                this.drawEyeContinuous(ctx, sImgs, sParts, 'L', sm.eyes.L, p.gazeX, p.gazeY, p.blink, p.squint || 0);
              }, featTx + Math.abs(yaw) * 2.2, featTy, clamp(1 + yaw * 0.055, 0.85, 1.06), 1);
              withPivot(sm.eyes.R.center, 0, () => {
                this.drawEyeContinuous(ctx, sImgs, sParts, 'R', sm.eyes.R, p.gazeX, p.gazeY, p.blink, p.squint || 0);
              }, featTx - Math.abs(yaw) * 2.2, featTy, clamp(1 - yaw * 0.125, 0.83, 1.06), 1);
            }

            // Full-length closed cheek-framing side hair locks anchored beneath `front_bangs` with near/far width shift
            const flareDeg = p.hairFlare * 115.0;
            if (sImgs.side_lock_L) {
              withPivot(sm.side_lock_L, p.sideLRot + flareDeg, () => {
                this.drawPart(ctx, sImgs, sParts, 'side_lock_L');
                rec(sm.side_lock_L, [sm.side_lock_L[0] + 8, sm.side_lock_L[1] + 286], '#7F8CFF');
              }, yaw * 6.5, pitch * 3.8, clamp(1 + yaw * 0.09, 0.86, 1.09), 1);
            }
            if (sImgs.side_lock_R) {
              withPivot(sm.side_lock_R, p.sideRRot - flareDeg, () => {
                this.drawPart(ctx, sImgs, sParts, 'side_lock_R');
                rec(sm.side_lock_R, [sm.side_lock_R[0] - 8, sm.side_lock_R[1] + 286], '#7F8CFF');
              }, yaw * 6.5, pitch * 3.8, clamp(1 - yaw * 0.10, 0.85, 1.09), 1);
            }
            if (sImgs.front_bangs) {
              const fbPiv = sm.front_bangs;
              const fbLift = p.bangsLift * 0.9;
              withPivot(fbPiv, p.bangsRot * 0.55, () => {
                this.drawVerticalRibbon(ctx, sImgs.front_bangs, sParts.front_bangs, fbPiv[1] + 88, (t) => ({
                  dx: Math.pow(clamp(t, 0, 1), 1.45) * p.bangsRot * 1.15,
                  dy: -fbLift * Math.pow(clamp(t, 0, 1), 1.65),
                  scaleX: 1 + p.hairFlare * 0.24 * Math.pow(clamp(t, 0, 1), 1.5),
                  cx: fbPiv[0],
                }), 28);
                if (sImgs.hairclip) {
                  withPivot(sm.hairclip || [678, 304], 0, () => {
                    this.drawPart(ctx, sImgs, sParts, 'hairclip');
                    if (gemGlow > 0.02) {
                      queueGem(680.0, 304.0, 44.0, 0.0, gemGlow * 1.08, 0.09);
                    }
                  }, yaw * 4.5, pitch * 2.0, clamp(1 - yaw * 0.13, 0.84, 1.08), 1);
                }
                rec(fbPiv, [fbPiv[0], fbPiv[1] + 270 - fbLift], '#1F9DFF');
              }, bangsTx, bangsTy, 1 - Math.abs(yaw) * 0.018, 1);
            }

            withPivot(sm.ahoge, p.ahogeBase, () => {
              this.drawAhoge(ctx, sImgs.ahoge, sParts.ahoge, sm.ahoge[1], p.ahogeTip);
              const mid = [sm.ahoge[0] - 8 + p.ahogeTip * 0.3, sm.ahoge[1] - 52];
              rec(sm.ahoge, mid, '#F5B82E');
              rec(mid, [mid[0] + 54 + p.ahogeTip * 0.55, mid[1] + 4], '#FFD65A');
            }, -yaw * 4.0, -pitch * 4.5);

            if (p.showBubble && this.props.prop_bubble) {
              const pm = this.spec.props.prop_bubble;
              withPivot(sm.bubbleAnchor, 0, () => ctx.drawImage(this.props.prop_bubble, pm.x, pm.y, pm.w, pm.h), featTx * 0.35, featTy * 0.35, p.bubbleScale, p.bubbleScale);
            }
          }, true);

          // LAYER 15: `thinking` independent closed finger-on-chin vertical forearm (follows cheek parallax naturally!)
          if (sImgs.chin_arm) {
            withPivot(sm.chin_arm, p.chinArmRot, () => {
              this.drawPart(ctx, sImgs, sParts, 'chin_arm');
              rec(sm.chin_arm, [sm.chin_arm[0] - 4, sm.chin_arm[1] - 138], '#FFB02E');
            }, p.headRot * 0.55 + yaw * 8.5, p.headY * 0.35 + pitch * 4.5);
          }
        }, true);
      });
      };

      const spinCount = !soloLayer ? Math.min(this.spinFrames.length, spinMetaList.length) : 0;
      const spinTurnFrac = !soloLayer && Number.isFinite(p.spinTurnFrac) ? p.spinTurnFrac : -1;
      if (spinCount >= 7 && spinTurnFrac >= 0) {
        const totalSlots = spinCount + 1;
        const spinSlotPos = clamp(spinTurnFrac * totalSlots, 0, totalSlots);
        const idxA = clamp(Math.floor(spinSlotPos), 0, spinCount);
        const idxB = idxA + 1;
        const frac = spinSlotPos - idxA;
        // Dense 16-way (22.5 deg) step allows a silk-smooth ~44 ms cross-bridge with virtually zero double-ghosting
        const blend = spinCount >= 12 ? smoothstep(0.22, 0.78, frac) : smoothstep(0.32, 0.68, frac);
        const stepRatio = 7.0 / Math.max(7.0, spinCount);
        const drawSlot = (targetCtx, slotIdx, drift, squash, gemWeight) => {
          const prevCtx = ctx;
          ctx = targetCtx;
          if (slotIdx <= 0 || slotIdx >= totalSlots) {
            const seamY = slotIdx <= 0
              ? 10.0 * smoothstep(0.0, 0.85, spinSlotPos)
              : 10.0 * smoothstep(totalSlots, totalSlots - 0.85, spinSlotPos);
            ctx.save();
            ctx.translate(512 + drift, 540 + seamY);
            ctx.scale(squash, 1);
            ctx.translate(-512, -540);
            renderSkeletonBody();
            ctx.restore();
          } else {
            const si = this.spinFrames[slotIdx - 1];
            const smItem = spinMetaList[slotIdx - 1];
            if (si && smItem) {
              enterPelvis(() => {
                ctx.save();
                ctx.translate(0, -10.0);
                this.drawSpinTurnFrame(ctx, si, smItem, p, queueGem, gemGlow * gemWeight, drift, squash);
                ctx.restore();
              });
            }
          }
          ctx = prevCtx;
        };
        const driftMax = 6.2 * stepRatio;
        const squashMax = 0.055 * stepRatio;
        const driftA = -driftMax * frac;
        const driftB = driftMax * (1 - frac);
        const squashA = 1 - squashMax * frac;
        const squashB = 1 - squashMax * (1 - frac);
        if (blend <= 0.01) {
          drawSlot(ctx, idxA, driftA, squashA, 1);
        } else if (blend >= 0.99) {
          drawSlot(ctx, idxB, driftB, squashB, 1);
        } else {
          if (!this.spinBufA) {
            this.spinBufA = document.createElement('canvas');
            this.spinCtxA = this.spinBufA.getContext('2d', CPU_CTX);
            this.spinBufB = document.createElement('canvas');
            this.spinCtxB = this.spinBufB.getContext('2d', CPU_CTX);
          }
          if (this.spinBufA.width !== ctxSize || this.spinBufA.height !== ctxSize) {
            this.spinBufA.width = ctxSize;
            this.spinBufA.height = ctxSize;
            this.spinBufB.width = ctxSize;
            this.spinBufB.height = ctxSize;
          }
          const prepBuf = (bc) => {
            bc.setTransform(1, 0, 0, 1, 0, 0);
            bc.clearRect(0, 0, ctxSize, ctxSize);
            bc.imageSmoothingEnabled = true;
            bc.imageSmoothingQuality = 'high';
            bc.scale(scale, scale);
            bc.translate(512, baseY);
            bc.scale(padScale, padScale);
            bc.translate(-512, -991);
          };
          prepBuf(this.spinCtxA);
          prepBuf(this.spinCtxB);
          // Foreground flow travels monotonically right-to-left (-x) with exact continuity at frac = 0 and 1
          drawSlot(this.spinCtxA, idxA, driftA, squashA, 1 - blend);
          drawSlot(this.spinCtxB, idxB, driftB, squashB, blend);
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = smoothstep(1.0, 0.54, blend);
          ctx.drawImage(this.spinBufA, 0, 0);
          ctx.globalAlpha = blend;
          ctx.drawImage(this.spinBufB, 0, 0);
          ctx.restore();
        }
      } else if (activeSpinImg && activeSpinMeta && !soloLayer) {
        enterPelvis(() => {
          this.drawSpinTurnFrame(ctx, activeSpinImg, activeSpinMeta, p, queueGem, gemGlow);
        });
      } else {
        renderSkeletonBody();
      }

      if (useOutline) {
        ctx.restore();
        ctx.restore();
        if (p.spinSwirl > 0.06) {
          outCtx.save();
          outCtx.scale(scale, scale);
          outCtx.translate(512, baseY);
          outCtx.scale(padScale, padScale);
          outCtx.translate(-512, -991);
          this.drawSpinSwirlRibbons(outCtx, p.spinSwirl, p.spinAngle || 0, false);
          outCtx.restore();
        }
        // Stamp a crisp, continuous, figurine-grade outer silhouette outline (dsh-pet visual punch on any wallpaper!)
        const rc = this.rimCtx;
        rc.globalCompositeOperation = 'source-over';
        rc.clearRect(0, 0, ctxSize, ctxSize);
        rc.drawImage(this.bodyComp, 0, 0);
        rc.globalCompositeOperation = 'source-in';
        rc.fillStyle = outlineColor;
        rc.fillRect(0, 0, ctxSize, ctxSize);

        const rad = Math.max(1.0, outlinePx * padScale * scale);
        const dirs = rad <= 1.25 ? 8 : 16;
        for (let i = 0; i < dirs; i += 1) {
          const ang = (i / dirs) * TAU;
          outCtx.drawImage(this.rimBuf, Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        outCtx.drawImage(this.bodyComp, 0, 0);
        if (pendingGems.length > 0) {
          outCtx.save();
          outCtx.scale(scale, scale);
          for (const [gx, gy, gr, ph, inten, wrot] of pendingGems) {
            this.drawGeminiGemShimmer(outCtx, gx, gy, gr, timeSec, ph, inten, wrot, gemMode);
          }
          outCtx.restore();
        }
        ctx = outCtx;
        ctx.save();
        ctx.scale(scale, scale);
        ctx.translate(512, baseY);
        ctx.scale(padScale, padScale);
        ctx.translate(-512, -991);
      }

      // LAYER 16: FLOATING EXPRESSIVE PROPS (drawn outside silhouette outline so sparkles stay delicate)
      if (p.spinSwirl > 0.06) {
        this.drawSpinSwirlRibbons(ctx, p.spinSwirl, p.spinAngle || 0, true);
      }
      if (p.showQuestion && this.props.prop_question) {
        const pm = this.spec.props.prop_question;
        withPivot(sm.questionAnchor, unmirrorText ? -p.questionRot : p.questionRot, () => {
          if (unmirrorText) {
            const qcx = pm.x + pm.w * 0.5;
            const qcy = pm.y + pm.h * 0.5;
            ctx.save();
            ctx.translate(qcx, qcy);
            ctx.scale(-1, 1);
            ctx.drawImage(this.props.prop_question, -pm.w * 0.5, -pm.h * 0.5, pm.w, pm.h);
            ctx.restore();
          } else {
            ctx.drawImage(this.props.prop_question, pm.x, pm.y, pm.w, pm.h);
          }
        }, 0, p.questionBobY);
      }
      if (p.showSparkles) {
        const pts = [
          [176, 294, 21, '#F6E2A8', 0.05],
          [852, 282, 23, '#D8C8F6', 0.28],
          [148, 492, 17, '#F2CBD8', 0.52],
          [878, 486, 19, '#C8DDF7', 0.72],
          [228, 148, 15, '#F6E2A8', 0.38],
          [822, 146, 16, '#F6E2A8', 0.86],
        ];
        for (const [sx, sy, sr, col, off] of pts) {
          const ph = (p.u + off) % 1;
          const pop = ph < 0.25 ? smoothstep(0, 0.25, ph) : (ph < 0.58 ? 1.0 : 1.0 - smoothstep(0.58, 0.92, ph));
          this.drawGeminiSparkle(ctx, sx, sy - pop * 10, sr * (0.45 + 0.58 * pop), col, pop * 0.94, (ph - 0.5) * 0.22);
        }
      }
      if (p.showZzz) {
        for (let i = 0; i < 3; i += 1) {
          const ph = (p.u + i / 3) % 1;
          const zx = 790 + ph * 80 + Math.sin(ph * TAU) * 9;
          const zy = 212 - ph * 155;
          const al = smoothstep(0, 0.18, ph) * (1 - smoothstep(0.68, 1.0, ph));
          ctx.save();
          ctx.globalAlpha = al * 0.96;
          ctx.font = `800 ${Math.round(30 + ph * 26)}px "Segoe UI", "Microsoft YaHei UI", sans-serif`;
          ctx.lineWidth = 6.5;
          ctx.strokeStyle = 'rgba(44, 31, 64, 0.92)';
          ctx.fillStyle = i % 2 === 0 ? '#EFE8FB' : '#DFD2F6';
          if (unmirrorText) {
            const zw = ctx.measureText('Z').width;
            ctx.translate(zx + zw * 0.5, zy);
            ctx.scale(-1, 1);
            ctx.strokeText('Z', -zw * 0.5, 0);
            ctx.fillText('Z', -zw * 0.5, 0);
          } else {
            ctx.strokeText('Z', zx, zy);
            ctx.fillText('Z', zx, zy);
          }
          ctx.restore();
        }
      }

      ctx.restore();
      if (showBones) for (const [p0, p1, col] of bones) this.drawBoneDiamond(outCtx, p0, p1, col);
      outCtx.restore();
    }

    /**
     * Pre-renders one turnaround spin sprite with the unified 16-tap outer contour onto `outCtx`
     * so live spin playback reduces to pure GPU `drawImage` blits with zero per-frame outlining.
     */
    bakeSpinFrameToCanvas(outCtx, ctxSize, im, m, padScale, baseY, outlinePx, outlineColor) {
      if (!outCtx || !im || !m) return;
      const scale = ctxSize / this.size;
      const useOutline = outlinePx > 0.25;
      outCtx.save();
      outCtx.setTransform(1, 0, 0, 1, 0, 0);
      outCtx.clearRect(0, 0, ctxSize, ctxSize);
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';

      let target = outCtx;
      if (useOutline) {
        if (!this.bodyComp) {
          this.bodyComp = document.createElement('canvas');
          this.bodyCompCtx = this.bodyComp.getContext('2d', CPU_CTX);
          this.rimBuf = document.createElement('canvas');
          this.rimCtx = this.rimBuf.getContext('2d', CPU_CTX);
        }
        if (this.bodyComp.width !== ctxSize || this.bodyComp.height !== ctxSize) {
          this.bodyComp.width = ctxSize;
          this.bodyComp.height = ctxSize;
          this.rimBuf.width = ctxSize;
          this.rimBuf.height = ctxSize;
        }
        target = this.bodyCompCtx;
        target.save();
        target.setTransform(1, 0, 0, 1, 0, 0);
        target.clearRect(0, 0, ctxSize, ctxSize);
        target.imageSmoothingEnabled = true;
        target.imageSmoothingQuality = 'high';
      }

      target.scale(scale, scale);
      target.translate(512, baseY);
      target.scale(padScale, padScale);
      target.translate(-512, -991);
      target.drawImage(im, m.x, m.y, m.w, m.h);

      if (useOutline) {
        target.restore();
        const rc = this.rimCtx;
        rc.globalCompositeOperation = 'source-over';
        rc.clearRect(0, 0, ctxSize, ctxSize);
        rc.drawImage(this.bodyComp, 0, 0);
        rc.globalCompositeOperation = 'source-in';
        rc.fillStyle = outlineColor;
        rc.fillRect(0, 0, ctxSize, ctxSize);
        const rad = Math.max(1.0, outlinePx * padScale * scale);
        for (let i = 0; i < 16; i += 1) {
          const ang = (i / 16) * TAU;
          outCtx.drawImage(this.rimBuf, Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        outCtx.drawImage(this.bodyComp, 0, 0);
      }
      outCtx.restore();
    }
  }

  async function loadBundleRenderer(bundle) {
    const loadImg = (src) => new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = src;
    });
    const loadedImages = {};
    const tasks = [];
    for (const [sid, map] of Object.entries(bundle.images)) {
      loadedImages[sid] = {};
      for (const [k, src] of Object.entries(map)) {
        tasks.push(loadImg(src).then((im) => { loadedImages[sid][k] = im; }));
      }
    }
    const loadedProps = {};
    for (const [k, src] of Object.entries(bundle.props || {})) {
      tasks.push(loadImg(src).then((im) => { loadedProps[k] = im; }));
    }
    await Promise.all(tasks);
    return new AgyRigV6Renderer(bundle, loadedImages, loadedProps);
  }

  global.AgyRigV6 = { ACTIONS, defaultControls, evaluateState, AgyRigV6Renderer, loadBundleRenderer };
})(typeof window !== 'undefined' ? window : globalThis);
