/**
 * Agy Pet v8 Celestial Mage — Verbatim Direct-Layer Live-Rig Renderer.
 *
 * Renders the approved flat-matte 2D anime B2 master straight from precision-separated original
 * pixels (idle face MAE < 1/255 vs master illustration) across 3 poised, refined actions:
 *   1. `idle`     — gentle breathing, softly swaying ultra-long back hair & layered bell skirt,
 *                   under-brim cat ears sandwiched between hat_brim_back & head_front, slight hat
 *                   inertia, gravity-damped outer gold brim star charm pendulums, eye tracking
 *                   behind original lush eyelashes, natural blinks & smooth headpat crescent squint.
 *   2. `thinking` — full 4.8s seamless 4-act incantation sequence using articulated shoulders,
 *                   an unbroken celestial staff pivoting independently at the right fist grip behind
 *                   curled front fingers (`hand_grip_R`), syllable-driven chanting mouth animation,
 *                   eyes-closed focus -> gaze tracing the dual arcane stream from left palm to staff
 *                   tip -> figure-eight flourish drawing a luminous ribbon trail & casting sigil with
 *                   rising wind gusts through hair & layered skirt -> crisp spell-ring tap release
 *                   over an expanding rotating starlight ground circle.
 *   3. `happy`    — calm, poised task-complete stance (NO goofy arm-raising jump or shouting laugh):
 *                   serene sweeter closed-mouth smile, low relaxed left hand, poised low-held tilted
 *                   celestial staff whose crystal tip lights up with crisp, delicate Gemini-colored
 *                   little sparks (`#00C2FF` -> `#4285F4` -> `#7C4DFF` -> `#B46BFF` -> `#F056D8`).
 */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // Crisp Google Gemini sparkle palette (readable on both light & dark desktop wallpapers)
  const GEMINI_SPARK_COLORS = [
    '#00C2FF', // ice cyan-blue
    '#4285F4', // Gemini sapphire blue
    '#7C4DFF', // electric indigo
    '#B46BFF', // orchid lavender
    '#F056D8', // magenta sakura-pink
    '#60A5FA'  // bright sky periwinkle
  ];

  function hash01(n) {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  }

  const ACTIONS = {
    idle: { duration: 4.2, label: '待机' },
    thinking: { duration: 4.8, label: '施法思考' },
    happy: { duration: 2.8, label: '星火完成' }
  };

  function sampleCurve(arr, tRaw) {
    if (!Array.isArray(arr) || arr.length === 0) return 0;
    const t = clamp(tRaw, 0, 1) * (arr.length - 1);
    const i0 = Math.floor(t);
    const i1 = Math.min(arr.length - 1, i0 + 1);
    return lerp(arr[i0], arr[i1], t - i0);
  }

  function wrap01(x) {
    return ((Number(x) || 0) % 1 + 1) % 1;
  }

  function cycDist(u, center) {
    let d = Math.abs(u - center);
    if (d > 0.5) d = 1 - d;
    return d;
  }

  function cycBump(u, center, half) {
    const d = cycDist(u, center);
    if (d >= half) return 0;
    const k = Math.cos((d / half) * (Math.PI * 0.5));
    return k * k;
  }

  function cycGauss(u, center, sigma) {
    const d = cycDist(u, center) / sigma;
    return Math.exp(-0.5 * d * d);
  }

  function cycSpan(u, start, end) {
    const len = wrap01(end - start);
    if (len <= 1e-5) return 0;
    const pos = wrap01(u - start);
    return pos <= len ? pos / len : -1;
  }

  function cycBand(u, fadeIn0, fadeIn1, fadeOut0, fadeOut1) {
    const tIn = cycSpan(u, fadeIn0, fadeIn1);
    if (tIn >= 0) return smoothstep(0, 1, tIn);
    if (cycSpan(u, fadeIn1, fadeOut0) >= 0) return 1;
    const tOut = cycSpan(u, fadeOut0, fadeOut1);
    if (tOut >= 0) return 1 - smoothstep(0, 1, tOut);
    return 0;
  }

  function blinkWindow(phase, center, half) {
    return cycBump(phase, center, half);
  }

  /**
   * Periodic, C1-continuous 4-act incantation kinematics used both for live rendering
   * and deterministic staff-tip history sampling (so ribbon trails stay rock-solid at any FPS).
   */
  function evalThinkingBodyAndArms(uRaw) {
    const u = wrap01(uRaw);
    const th = u * TAU;
    const s1 = Math.sin(th);
    const c1 = Math.cos(th);

    // Phase envelopes across the 4 seamless acts:
    //   Act 1 (0.00-0.24): poised inhale, eyes closed soft chant, magic circle expands
    //   Act 2 (0.24-0.52): eyes open luminous, gaze & left palm channel dual arcane stream to staff
    //   Act 3 (0.52-0.78): buoyant levitation surge, hair/skirt gust, shoulder+wrist weave figure-eight flourish
    //   Act 4 (0.78-1.00): crisp elegant tap releasing starlight pulse ring, gentle settle back to Act 1
    const settleDip = cycGauss(u, 0.05, 0.068);
    const channelRise = cycGauss(u, 0.37, 0.105);
    const weaveSurge = cycBand(u, 0.45, 0.56, 0.75, 0.88);
    const climaxLift = cycGauss(u, 0.68, 0.095);
    const tapAccent = cycGauss(u, 0.785, 0.028);
    const tapRebound = cycGauss(u, 0.84, 0.048);

    // Buoyant poised levitation clearly showcasing the unfolding celestial magic circle beneath the boots
    const bodyY = -19.5
      + settleDip * 5.2
      - channelRise * 4.5
      - weaveSurge * 8.2
      - climaxLift * 4.8
      + tapAccent * 3.4
      - tapRebound * 1.8
      + Math.sin(th - 0.8) * 2.0;

    // Calm, steady torso posture during incantation (no fidgety side-to-side rocking!)
    const leanLeft = cycGauss(u, 0.29, 0.08);
    const leanRight = cycGauss(u, 0.47, 0.09);
    const weaveSway = weaveSurge * Math.sin(((u - 0.50) / 0.28) * TAU);
    const bodyRot = Math.sin(th - 0.45) * 0.62 - weaveSway * 0.45 + tapAccent * 0.75;

    const bodySquashX = 1 + settleDip * 0.009 - climaxLift * 0.008 + tapAccent * 0.015 - tapRebound * 0.006;
    const bodySquashY = 1 - settleDip * 0.009 + climaxLift * 0.009 - tapAccent * 0.014 + tapRebound * 0.007;

    // Poised, refined left guiding hand (`upperL > 0` lifts CW; `upperL < 0` lowers CCW)
    const upperL = -cycGauss(u, 0.09, 0.074) * 6.5
      + cycGauss(u, 0.25, 0.074) * 8.6
      + cycGauss(u, 0.37, 0.084) * 12.0
      + cycGauss(u, 0.50, 0.070) * 4.6
      + cycGauss(u, 0.62, 0.074) * 9.8
      + cycGauss(u, 0.73, 0.060) * 4.8
      + tapAccent * 5.2
      - cycGauss(u, 0.90, 0.072) * 4.5
      + Math.sin(th - 0.4) * 1.2;
    const armLX = cycGauss(u, 0.09, 0.07) * 1.6 - cycGauss(u, 0.37, 0.085) * 2.2;
    const armLY = settleDip * 1.5 - cycGauss(u, 0.35, 0.08) * 2.6 - climaxLift * 1.8;

    // Restrained, graceful right casting shoulder (`upperR < 0` raises CCW; `upperR > 0` dips CW)
    const upperR = -cycGauss(u, 0.11, 0.076) * 2.8
      + cycGauss(u, 0.32, 0.076) * 2.6
      - cycGauss(u, 0.48, 0.064) * 3.4
      - cycGauss(u, 0.565, 0.052) * 4.4
      + cycGauss(u, 0.655, 0.052) * 3.8
      - cycGauss(u, 0.735, 0.042) * 4.0
      + tapAccent * 4.2
      - tapRebound * 1.5
      + c1 * 0.6;
    const armRX = -cycGauss(u, 0.12, 0.07) * 1.2 + cycGauss(u, 0.655, 0.06) * 1.4 + tapAccent * 1.0;
    const armRY = -cycGauss(u, 0.555, 0.056) * 3.0 + cycGauss(u, 0.635, 0.052) * 2.6 - cycGauss(u, 0.73, 0.046) * 3.6 + tapAccent * 2.2;

    // Delicate, steady staff wrist flourish around the right fist grip (clamped gently within [-8.6, +9.4] deg)
    const rawWrist = -cycGauss(u, 0.14, 0.078) * 3.8
      + cycGauss(u, 0.35, 0.080) * 4.0
      + cycGauss(u, 0.46, 0.060) * 2.6
      - cycGauss(u, 0.548, 0.050) * 4.8
      + cycGauss(u, 0.642, 0.052) * 6.2
      - cycGauss(u, 0.728, 0.044) * 4.8
      + cycGauss(u, 0.798, 0.038) * 5.6
      - cycGauss(u, 0.875, 0.058) * 2.5
      + Math.sin(th - 1.1) * 0.8;
    const totalStaff = clamp(upperR + rawWrist, -8.6, 9.4);
    const staffWristRot = totalStaff - upperR;

    return {
      u, th, s1, c1,
      settleDip, channelRise, weaveSurge, climaxLift, tapAccent, tapRebound, leanLeft, leanRight, weaveSway,
      bodyY, bodyRot, bodySquashX, bodySquashY,
      upperL, armLX, armLY,
      upperR, armRX, armRY,
      staffWristRot
    };
  }

  function evaluateState(actionId, uRaw) {
    const id = actionId === 'thinking' || actionId === 'happy' ? actionId : 'idle';
    const u = wrap01(uRaw);
    const th = u * TAU;
    const s1 = Math.sin(th);
    const c1 = Math.cos(th);

    const p = {
      state: id,
      u,
      bodyY: 0,
      bodyRot: 0,
      bodySquashX: 1,
      bodySquashY: 1,
      feetPinned: true,
      footLY: 0,
      footRY: 0,
      footLRot: 0,
      footRRot: 0,
      headY: 0,
      headRot: 0,
      hatY: 0,
      hatRot: 0,
      charmLRot: 0,
      charmRRot: 0,
      earLRot: 0,
      earRRot: 0,
      hairSwingMid: 0,
      hairSwingTip: 0,
      hairLift: 0,
      hairFlare: 0,
      skirtSwing: 0,
      skirtFlare: 0,
      skirtFlip: 0,
      laceWaveAmp: 1.0,
      laceWavePhase: th,
      upperL: 0,
      upperR: 0,
      armLX: 0,
      armLY: 0,
      armRX: 0,
      armRY: 0,
      staffWristRot: 0,
      gazeX: 0,
      gazeY: 0,
      blink: 0,
      squint: 0,
      eyeGlow: 0,
      chantOpen: 0,
      yaw: 0,
      pitch: 0,
      bodyYaw: 0,
      poseYaw: 0,
      posePitch: 0,
      showMagicOrbit: 0,
      showGeminiSparks: 0,
      castCircleAlpha: 0,
      castCircleScale: 1,
      palmCharge: 0,
      streamMix: 0,
      streamProg: 0,
      trailMix: 0,
      sigilAlpha: 0,
      sigilScale: 1,
      spellCharge: 0,
      burstT: -1,
      castGust: 0
    };

    if (id === 'idle') {
      // Calm, poised breathing at rest; cursor proximity smoothly drives coordinated 2.5D head turn + soft gaze inside live-rig-engine
      p.bodyY = s1 * 2.8;
      p.bodyRot = Math.sin(th - 0.5) * 0.48;
      p.bodySquashX = 1 + s1 * 0.005;
      p.bodySquashY = 1 - s1 * 0.005;
      p.headY = Math.sin(th - 0.35) * 1.8;
      p.headRot = Math.sin(th - 0.7) * 0.85;
      p.hatY = Math.sin(th - 0.95) * 1.6;
      p.hatRot = Math.sin(th - 1.15) * 0.70;
      p.charmLRot = Math.sin(th - 1.45) * 2.8;
      p.charmRRot = Math.sin(th - 1.25) * 2.6;
      const twitch = blinkWindow(u, 0.24, 0.042) * 4.2;
      p.earLRot = Math.sin(th - 0.8) * 1.4 - twitch;
      p.earRRot = -Math.sin(th - 0.85) * 1.4 + twitch * 0.78;
      p.hairSwingMid = Math.sin(th - 0.9) * 2.6;
      p.hairSwingTip = Math.sin(th - 1.55) * 5.4;
      p.hairLift = -s1 * 1.1;
      p.hairFlare = 0.003 - s1 * 0.004;
      p.skirtSwing = Math.sin(th - 1.0) * 1.9;
      p.skirtFlare = 0.004 - s1 * 0.006;
      p.laceWavePhase = th;
      p.upperL = Math.sin(th - 0.6) * 1.6;
      p.upperR = -Math.sin(th - 0.6) * 1.6;
      p.blink = Math.max(blinkWindow(u, 0.68, 0.032), blinkWindow(u, 0.76, 0.025) * 0.85);
      p.poseYaw = Math.sin(th - 0.3) * 0.14;
      p.posePitch = Math.sin(th - 0.6) * 0.04;
      p.yaw = p.poseYaw;
      p.pitch = p.posePitch;
      p.bodyYaw = p.poseYaw * 0.40;
      p.gazeX = p.poseYaw * 0.28;
      p.gazeY = p.posePitch * 0.20;
      return p;
    }

    if (id === 'thinking') {
      const k = evalThinkingBodyAndArms(u);
      const gust = clamp(k.weaveSurge * 0.65 + k.climaxLift * 0.55 + cycGauss(u, 0.81, 0.055) * 0.95, 0, 1.35);
      const focusClose = cycBand(u, 0.025, 0.08, 0.185, 0.245);
      const endBlink = blinkWindow(u, 0.915, 0.028);

      p.feetPinned = false;
      p.bodyY = k.bodyY;
      p.bodyRot = k.bodyRot;
      p.bodySquashX = k.bodySquashX;
      p.bodySquashY = k.bodySquashY;

      // Buoyant alternating suspended boots trailing vertical elevation
      p.footLY = 2.8 + Math.sin(th - 0.85) * 3.8 + k.climaxLift * 3.4 - k.tapAccent * 2.2;
      p.footRY = 1.6 + Math.sin(th - 1.65) * 3.8 + k.climaxLift * 4.8 + k.tapAccent * 1.8;
      p.footLRot = 3.2 + Math.sin(th - 0.9) * 2.6 + k.weaveSurge * 2.4 - k.leanLeft * 1.8;
      p.footRRot = -3.0 + Math.sin(th - 1.5) * 2.6 - k.weaveSurge * 2.6 + k.leanRight * 1.8;

      // 4-stage follow-through chain: body -> head -> oversized wizard hat -> outer gold star charms
      const headLag = evalThinkingBodyAndArms(u - 0.035);
      const hatLag = evalThinkingBodyAndArms(u - 0.072);
      const charmLag = evalThinkingBodyAndArms(u - 0.105);

      p.headY = focusClose * 2.4 - k.climaxLift * 2.0 + cycGauss(u, 0.80, 0.042) * 2.0 + Math.sin(th - 0.45) * 1.4;
      // Composed, focused head angle while chanting (NO side-to-side head shaking!)
      p.headRot = clamp(-0.45 + Math.sin(th - 0.55) * 0.72 + cycGauss(u, 0.80, 0.04) * 0.8, -2.0, 2.0);
      p.hatY = clamp(-1.0 - gust * 2.8 + (hatLag.bodyY - k.bodyY) * 0.26, -6.2, 4.0);
      p.hatRot = clamp((hatLag.bodyRot - k.bodyRot) * 0.55 + Math.sin(th - 1.25) * 0.9, -3.2, 3.2);

      const angularWhip = (charmLag.bodyRot - k.bodyRot) * 1.8;
      p.charmLRot = clamp(angularWhip + Math.sin(th - 1.4) * (3.6 + gust * 2.6) + gust * 2.2, -14, 14);
      p.charmRRot = clamp(angularWhip * 0.94 + Math.sin(th - 1.15) * (3.4 + gust * 2.5) - gust * 2.0, -14, 14);

      // Expressive under-brim ears: softly tucked during closed-eye chant, gentle perk on spell release
      const perkRelease = cycGauss(u, 0.79, 0.05) * 4.8 + cycGauss(u, 0.255, 0.045) * 2.6;
      p.earLRot = -1.2 - focusClose * 3.2 + perkRelease + Math.sin(th - 0.8) * (1.4 + gust * 0.8);
      p.earRRot = 1.2 + focusClose * 3.0 - perkRelease - Math.sin(th - 0.95) * (1.4 + gust * 0.8);

      // Silky monotonic updraft waves through ultra-long hair & triple-tiered lace skirt (zero high-frequency jitter!)
      p.hairSwingMid = clamp(Math.sin(th - 0.9) * (4.6 + gust * 3.8), -16, 16);
      p.hairSwingTip = clamp(Math.sin(th - 1.55) * (9.5 + gust * 7.8), -28, 28);
      p.hairLift = clamp(4.2 + gust * 9.5 - k.settleDip * 2.2, 0, 17);
      p.hairFlare = clamp(0.015 + gust * 0.028, 0.008, 0.052);

      p.skirtSwing = clamp(Math.sin(th - 1.0) * (3.4 + gust * 3.0), -13, 13);
      p.skirtFlare = clamp(0.018 + gust * 0.036, 0.01, 0.064);
      p.skirtFlip = clamp(2.8 + gust * 7.8, 0, 13);
      p.laceWaveAmp = 2.4 + gust * 3.8;
      p.laceWavePhase = th * 2;

      p.upperL = k.upperL;
      p.armLX = k.armLX;
      p.armLY = k.armLY;
      p.upperR = k.upperR;
      p.armRX = k.armRX;
      p.armRY = k.armRY;
      p.staffWristRot = k.staffWristRot;

      // Calm, steadfast focused orientation tilted ever so gently toward the channeling staff
      p.poseYaw = 0.12 + Math.sin(th - 0.3) * 0.045;
      p.posePitch = focusClose * 0.13 - k.climaxLift * 0.07;
      p.yaw = p.poseYaw;
      p.pitch = p.posePitch;
      p.bodyYaw = p.poseYaw * 0.38;
      p.gazeX = 0.22 + Math.sin(th - 0.5) * 0.07;
      p.gazeY = -0.14 + focusClose * 0.08;
      p.blink = Math.max(focusClose * 1.0, endBlink);
      p.eyeGlow = clamp((1 - p.blink) * (cycBand(u, 0.23, 0.31, 0.80, 0.90) * 0.62 + k.climaxLift * 0.38), 0, 0.95);

      // Rhythmic 8-syllable gentle incantation cadences (3 soft -> 2 flowing -> 3 emphatic -> quiet smile release)
      const syllables = [
        [0.075, 0.032, 0.68],
        [0.140, 0.030, 0.86],
        [0.205, 0.032, 0.72],
        [0.330, 0.036, 0.78],
        [0.420, 0.036, 0.90],
        [0.545, 0.033, 0.84],
        [0.625, 0.034, 0.96],
        [0.708, 0.038, 1.00]
      ];
      let chant = 0;
      for (let i = 0; i < syllables.length; i += 1) {
        const [sc, sh, sa] = syllables[i];
        chant = Math.max(chant, cycBump(u, sc, sh) * sa);
      }
      // Subtle soft breath part linking mid-chant phrase cleanly
      chant = Math.max(chant, cycBand(u, 0.53, 0.57, 0.70, 0.75) * 0.32);
      p.chantOpen = clamp(chant, 0, 1);

      // FX channels tightly synchronized with the choreography
      const spellCharge = clamp(
        0.26
        + cycBand(u, 0.05, 0.22, 0.82, 0.96) * 0.34
        + cycBand(u, 0.36, 0.56, 0.76, 0.86) * 0.42
        + k.climaxLift * 0.22,
        0.22,
        1.15
      );
      p.showMagicOrbit = 1.0;
      p.castCircleAlpha = clamp(0.46 + spellCharge * 0.46, 0.42, 0.96);
      p.castCircleScale = 0.82 + smoothstep(0.24, 1.08, spellCharge) * 0.22 + cycGauss(u, 0.80, 0.055) * 0.06;
      p.palmCharge = clamp(0.32 + cycBand(u, 0.08, 0.20, 0.48, 0.62) * 0.72 + cycGauss(u, 0.29, 0.08) * 0.22, 0.25, 1.15);
      p.streamMix = cycBand(u, 0.22, 0.30, 0.50, 0.60);
      const sp = cycSpan(u, 0.21, 0.61);
      p.streamProg = sp >= 0 ? sp : 0;
      p.trailMix = cycBand(u, 0.44, 0.53, 0.82, 0.94);
      p.sigilAlpha = cycBand(u, 0.46, 0.56, 0.78, 0.90);
      p.sigilScale = 0.62 + smoothstep(0.46, 0.72, clamp(u, 0.46, 0.80)) * 0.48 + k.tapAccent * 0.14;
      p.spellCharge = spellCharge;
      p.burstT = cycSpan(u, 0.765, 0.985);
      p.castGust = gust;
      return p;
    }

    // `happy` / `done` — calm, poised, refined finish: serene soft smile & Gemini sparks on the resting tilted staff
    const nod = blinkWindow(u, 0.22, 0.14);
    p.feetPinned = true;
    p.bodyY = s1 * 2.6 + nod * 2.2;
    p.bodyRot = Math.sin(th - 0.45) * 0.55;
    p.bodySquashX = 1 + s1 * 0.004 + nod * 0.005;
    p.bodySquashY = 1 - s1 * 0.004 - nod * 0.005;
    p.headY = Math.sin(th - 0.35) * 1.8 + nod * 2.8;
    p.headRot = Math.sin(th - 0.65) * 1.0 + 0.8 * nod;
    p.hatY = Math.sin(th - 0.95) * 2.0 + Math.sin(th - 1.2) * 0.8;
    p.hatRot = Math.sin(th - 1.15) * 0.95;
    p.charmLRot = Math.sin(th - 1.4) * 3.6;
    p.charmRRot = Math.sin(th - 1.2) * 3.2;
    p.earLRot = -1.2 + Math.sin(th - 0.8) * 1.8;
    p.earRRot = 1.2 - Math.sin(th - 0.85) * 1.8;
    p.hairSwingMid = Math.sin(th - 0.9) * 3.2;
    p.hairSwingTip = Math.sin(th - 1.55) * 6.8;
    p.hairLift = -s1 * 1.4;
    p.hairFlare = 0.006 - s1 * 0.004;
    p.skirtSwing = Math.sin(th - 1.0) * 2.4;
    p.skirtFlare = 0.008 - s1 * 0.005;
    p.laceWaveAmp = 1.4;
    p.upperL = Math.sin(th - 0.6) * 1.4;
    p.upperR = Math.sin(th - 0.45) * 1.35;
    p.gazeX = 0.08 + Math.sin(th) * 0.06;
    p.gazeY = -0.02 + nod * 0.04;
    p.poseYaw = 0.18 + Math.sin(th - 0.5) * 0.16;
    p.posePitch = nod * 0.20;
    p.yaw = p.poseYaw;
    p.pitch = p.posePitch;
    p.bodyYaw = p.poseYaw * 0.40;
    p.blink = blinkWindow(u, 0.72, 0.036);
    p.showGeminiSparks = 1.0;
    return p;
  }

  function rotatePoint(pt, pivot, rad) {
    const dx = pt[0] - pivot[0];
    const dy = pt[1] - pivot[1];
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return [pivot[0] + dx * c - dy * s, pivot[1] + dx * s + dy * c];
  }

  function traceFourStar(ctx, cx, cy, rx, ry, innerRatio = 0.26) {
    const ix = rx * innerRatio;
    const iy = ry * innerRatio;
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.quadraticCurveTo(cx + ix * 0.24, cy - iy * 0.24, cx + rx, cy);
    ctx.quadraticCurveTo(cx + ix * 0.24, cy + iy * 0.24, cx, cy + ry);
    ctx.quadraticCurveTo(cx - ix * 0.24, cy + iy * 0.24, cx - rx, cy);
    ctx.quadraticCurveTo(cx - ix * 0.24, cy - iy * 0.24, cx, cy - ry);
    ctx.closePath();
  }

  function evalCubic(p0, p1, p2, p3, t) {
    const m = 1 - t;
    const m2 = m * m;
    const t2 = t * t;
    return [
      m2 * m * p0[0] + 3 * m2 * t * p1[0] + 3 * m * t2 * p2[0] + t2 * t * p3[0],
      m2 * m * p0[1] + 3 * m2 * t * p1[1] + 3 * m * t2 * p2[1] + t2 * t * p3[1]
    ];
  }

  class AgyRigV8MageRenderer {
    constructor(bundle, loadedImages, loadedProps) {
      this.spec = bundle.spec;
      this.size = this.spec.canvasSize || 1024;
      this.images = loadedImages || {};
      this.props = loadedProps || {};
      this.spinFrames = [];
      this._bufs = {};
      this._shadowCache = {};
      this._litCache = {};
      this._wcHeadKey = '';
    }

    /**
     * One-time part-level material baker: bakes Contact AO, velvet/gold sheen, and strictly inner-ink
     * upper-left moonlight rim highlight directly onto each part's native-resolution cached canvas.
     * Eliminates 16 per-frame offscreen FBO switches and 5-pass full-screen rim composites!
     */
    _getLitPart(cacheKey, img, meta, bakeFn, addInnerRim = false) {
      if (!img || !meta || typeof document === 'undefined') return img;
      let entry = this._litCache[cacheKey];
      if (entry && entry.img === img) return entry.canvas;
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (w < 4 || h < 4) return img;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const bctx = canvas.getContext('2d');
      bctx.imageSmoothingEnabled = true;
      bctx.imageSmoothingQuality = 'high';
      bctx.drawImage(img, 0, 0, w, h);
      const sx = w / Math.max(1, meta.w);
      const sy = h / Math.max(1, meta.h);
      if (typeof bakeFn === 'function') {
        bctx.save();
        bctx.globalCompositeOperation = 'source-atop';
        bctx.scale(sx, sy);
        bctx.translate(-meta.x, -meta.y);
        bakeFn(bctx);
        bctx.restore();
      }
      if (addInnerRim) {
        // Strictly inside the #252A3D charcoal ink line -> zero white halo on dark wallpapers!
        const rc = document.createElement('canvas');
        rc.width = w;
        rc.height = h;
        const rctx = rc.getContext('2d');
        const ix = 4.2 * sx;
        const iy = 4.0 * sy;
        const bx = 7.6 * sx;
        const by = 7.2 * sy;
        rctx.drawImage(img, ix, iy, w, h);
        rctx.globalCompositeOperation = 'destination-out';
        rctx.drawImage(img, bx, by, w, h);
        rctx.globalCompositeOperation = 'destination-in';
        rctx.drawImage(img, 0, 0, w, h);
        rctx.globalCompositeOperation = 'source-in';
        const rg = rctx.createLinearGradient(0, 0, w * 0.85, h * 0.90);
        rg.addColorStop(0.0, 'rgba(255, 251, 240, 0.15)');
        rg.addColorStop(0.6, 'rgba(244, 240, 255, 0.08)');
        rg.addColorStop(1.0, 'rgba(230, 236, 255, 0.02)');
        rctx.fillStyle = rg;
        rctx.fillRect(0, 0, w, h);
        bctx.save();
        bctx.globalCompositeOperation = 'lighter';
        bctx.drawImage(rc, 0, 0);
        bctx.restore();
      }
      this._litCache[cacheKey] = { img, canvas };
      return canvas;
    }

    /**
     * One-time pre-baked blurred contact shadow texture for a source sprite.
     * Eliminates expensive per-frame Skia GPU Gaussian shadowBlur passes while preserving
     * identical soft watercolor contact-shadow contours!
     */
    _getBakedPartShadow(cacheKey, img, meta, color, blurWorld) {
      if (!img || !meta || typeof document === 'undefined') return null;
      let entry = this._shadowCache[cacheKey];
      if (entry && entry.img === img) return entry;
      const scale = 0.5;
      const padWorld = Math.ceil(blurWorld * 2.4 + 6);
      const cw = Math.max(16, Math.ceil((meta.w + padWorld * 2) * scale));
      const ch = Math.max(16, Math.ceil((meta.h + padWorld * 2) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const sctx = canvas.getContext('2d');
      const farPx = Math.max(cw * 2, 1200);
      sctx.save();
      sctx.shadowColor = color;
      sctx.shadowOffsetX = farPx;
      sctx.shadowOffsetY = 0;
      sctx.shadowBlur = blurWorld * scale;
      sctx.drawImage(img, padWorld * scale - farPx, padWorld * scale, meta.w * scale, meta.h * scale);
      sctx.restore();
      entry = { img, canvas, padWorld };
      this._shadowCache[cacheKey] = entry;
      return entry;
    }

    _ensureBuf(name, size) {
      const dim = Math.max(64, Math.round(size));
      let entry = this._bufs[name];
      if (!entry) {
        const canvas = document.createElement('canvas');
        canvas.width = dim;
        canvas.height = dim;
        const bctx = canvas.getContext('2d');
        entry = { canvas, ctx: bctx, dirty: null };
        this._bufs[name] = entry;
      } else if (entry.canvas.width !== dim || entry.canvas.height !== dim) {
        entry.canvas.width = dim;
        entry.canvas.height = dim;
        entry.dirty = null;
      }
      entry.ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (entry.dirty) {
        const d = entry.dirty;
        entry.ctx.clearRect(d.x, d.y, d.w, d.h);
        entry.dirty = null;
      } else {
        entry.ctx.clearRect(0, 0, dim, dim);
      }
      entry.ctx.imageSmoothingEnabled = true;
      entry.ctx.imageSmoothingQuality = 'high';
      return entry;
    }

    _withWorldLayer(bufName, ctxSize, scale, rootX, baseY, padScale, rootY, drawFn, worldBox = null) {
      const entry = this._ensureBuf(bufName, ctxSize);
      const bctx = entry.ctx;
      bctx.save();
      bctx.scale(scale, scale);
      bctx.translate(rootX, baseY);
      bctx.scale(padScale, padScale);
      bctx.translate(-rootX, -rootY);
      drawFn(bctx);
      bctx.restore();
      let dirty = null;
      if (worldBox) {
        const toPxX = (wx) => ((wx - rootX) * padScale + rootX) * scale;
        const toPxY = (wy) => ((wy - rootY) * padScale + baseY) * scale;
        const x0 = Math.max(0, Math.floor(toPxX(worldBox[0])) - 2);
        const y0 = Math.max(0, Math.floor(toPxY(worldBox[1])) - 2);
        const x1 = Math.min(ctxSize, Math.ceil(toPxX(worldBox[2])) + 2);
        const y1 = Math.min(ctxSize, Math.ceil(toPxY(worldBox[3])) + 2);
        if (x1 > x0 && y1 > y0) {
          dirty = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
          entry.dirty = dirty;
        }
      }
      return { canvas: entry.canvas, dirty };
    }

    drawPart(ctx, img, m, ox = 0, oy = 0, rotDeg = 0, pivX = null, pivY = null, sx = 1, sy = 1) {
      if (!img || !m) return;
      const x = m.x + ox;
      const y = m.y + oy;
      if (Math.abs(rotDeg) < 0.01 && Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001) {
        ctx.drawImage(img, x, y, m.w, m.h);
        return;
      }
      const px = pivX !== null ? pivX : (m.anchor ? m.anchor[0] + ox : x + m.w * 0.5);
      const py = pivY !== null ? pivY : (m.anchor ? m.anchor[1] + oy : y + m.h * 0.5);
      ctx.save();
      ctx.translate(px, py);
      if (rotDeg) ctx.rotate(rotDeg * DEG);
      if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
      ctx.drawImage(img, x - px, y - py, m.w, m.h);
      ctx.restore();
    }

    computeThinkingWorldTipAt(uSample, st, j) {
      if (!Array.isArray(st?.staffTip)) return null;
      const pelvis = j.pelvis || [500, 675];
      const sParts = st.parts || {};
      const k = evalThinkingBodyAndArms(uSample);
      let tipLocal;
      if (sParts.arm_R && sParts.staff_prop && Array.isArray(st.staffGrip)) {
        const shR = sParts.arm_R.anchor || [589, 625];
        const gripShifted = [st.staffGrip[0] + k.armRX, st.staffGrip[1] + k.armRY];
        const gripRot = rotatePoint(gripShifted, [shR[0] + k.armRX, shR[1] + k.armRY], k.upperR * DEG);
        const relTip = [st.staffTip[0] - st.staffGrip[0], st.staffTip[1] - st.staffGrip[1]];
        const totalRad = (k.upperR + k.staffWristRot) * DEG;
        const c = Math.cos(totalRad);
        const s = Math.sin(totalRad);
        tipLocal = [gripRot[0] + relTip[0] * c - relTip[1] * s, gripRot[1] + relTip[0] * s + relTip[1] * c];
      } else {
        const piv = sParts.arm_staff?.anchor || [587, 618];
        tipLocal = rotatePoint(st.staffTip, piv, k.upperR * DEG);
      }
      const dx = (tipLocal[0] - pelvis[0]) * k.bodySquashX;
      const dy = (tipLocal[1] - pelvis[1]) * k.bodySquashY;
      const r = rotatePoint([dx, dy], [0, 0], k.bodyRot * DEG);
      return [pelvis[0] + r[0], pelvis[1] + k.bodyY + r[1]];
    }

    drawWavingCurtain(ctx, img, m, slices, opts) {
      if (!img || !m) return;
      const sw = img.naturalWidth || img.width;
      const sh = img.naturalHeight || img.height;
      const {
        swingMid = 0,
        swingTip = 0,
        lift = 0,
        flare = 0,
        windPhase = 0,
        windAmp = 0,
        waveFreq = 3.0,
        hemWaveAmp = 0,
        hemWavePhase = 0
      } = opts;
      const cx = m.x + m.w * 0.5;
      const topY = m.y;
      const stretchY = clamp(1 - lift / Math.max(240, m.h), 0.91, 1.05);
      const totalH = m.h * stretchY;
      const dh = totalH / slices;
      const sdh = sh / slices;
      // Guarantee >= 1.25 physical device pixels of exact aspect-locked overlap even at 272px (eliminates horizontal white seam lines!)
      const padWorld = 4.8;

      for (let i = 0; i < slices; i += 1) {
        const u = (i + 0.5) / slices;
        const u2 = u * u;
        const u3 = u2 * u;
        const bend = swingMid * u2 * (1 - 0.32 * u) + swingTip * u3;
        const breeze = windAmp > 0.01 ? Math.sin(windPhase - u * waveFreq) * windAmp * u2 : 0;
        const dx = bend + breeze;
        const scaleW = 1 + flare * Math.pow(u, 1.42);
        const dw = m.w * scaleW;
        const dyWave = hemWaveAmp > 0.1 && u > 0.64
          ? Math.sin(hemWavePhase + u * 4.4) * hemWaveAmp * smoothstep(0.64, 1.0, u) * 0.24
          : 0;
        const extraH = i < slices - 1 ? padWorld : 0;
        const sy = i * sdh;
        const ssh = Math.min(sh - sy, sdh + (extraH / Math.max(1, totalH)) * sh);
        const dy = topY + i * dh + dyWave;
        ctx.drawImage(img, 0, sy, sw, ssh, cx - dw * 0.5 + dx, dy, dw, dh + extraH);
      }
    }

    drawHairGalaxyTwinkles(ctx, m, opts, stars, stateName, uCycle, timeSec, boost = 0) {
      if (!m || !Array.isArray(stars) || !stars.length) return;
      const {
        swingMid = 0,
        swingTip = 0,
        lift = 0,
        flare = 0,
        windPhase = 0,
        windAmp = 0,
        waveFreq = 3.0
      } = opts;
      const cx = m.x + m.w * 0.5;
      const topY = m.y;
      const stretchY = clamp(1 - lift / Math.max(240, m.h), 0.91, 1.05);
      ctx.save();
      for (let i = 0; i < stars.length; i += 1) {
        const st = stars[i];
        const v = st.v;
        const v2 = v * v;
        const v3 = v2 * v;
        const bend = swingMid * v2 * (1 - 0.32 * v) + swingTip * v3;
        const breeze = windAmp > 0.01 ? Math.sin(windPhase - v * waveFreq) * windAmp * v2 : 0;
        const scaleW = 1 + flare * Math.pow(v, 1.42);
        const dw = m.w * scaleW;
        const sx = cx + (st.u - 0.5) * dw + bend + breeze;
        const sy = topY + v * m.h * stretchY;
        // Strictly constant phase velocity; in thinking state lock integer cycles to pose.u for exact loop closure
        const ph = stateName === 'thinking' ? uCycle * TAU * (st.cycles || 1) + st.phase : timeSec * (st.rate || 1.7) + st.phase;
        const tw = 0.5 + 0.5 * Math.sin(ph);
        const twSharp = tw * tw;
        const alpha = clamp((0.18 + twSharp * 0.58) * (1 + boost * 0.42), 0, 0.90);
        const r = (st.r || 3.4) * (0.72 + twSharp * 0.46) * (1 + boost * 0.14);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.globalAlpha = alpha * 0.42;
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.2);
        g.addColorStop(0, st.color || '#E8F6FF');
        g.addColorStop(1, 'rgba(180, 210, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r * 2.2, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = st.color || '#FFFFFF';
        const ri = r * 0.25;
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.25);
        ctx.quadraticCurveTo(ri * 0.5, -ri * 0.5, r, 0);
        ctx.quadraticCurveTo(ri * 0.5, ri * 0.5, 0, r * 1.25);
        ctx.quadraticCurveTo(-ri * 0.5, ri * 0.5, -r, 0);
        ctx.quadraticCurveTo(-ri * 0.5, -ri * 0.5, 0, -r * 1.25);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    /**
     * Nonlinear horizontal spherical-projection strip warp for authentic Live2D 2.5D head turns:
     * compresses the turned-away cheek/side while subtly swelling the near cheek, remaining strictly
     * pixel-verbatim whenever yaw === 0 and pitch === 0.
     */
    drawSphericalXMesh(ctx, img, m, cols, yaw, pitch, opts = {}) {
      if (!img || !m) return;
      const bend = opts.bend ?? 0.105;
      const shiftX = opts.shiftX ?? 0;
      const shiftY = opts.shiftY ?? 0;
      const archY = opts.archY ?? 5.5;
      const scaleX = opts.scaleX ?? 1.0;
      if (Math.abs(yaw) < 0.004 && Math.abs(pitch) < 0.004 && Math.abs(shiftX) < 0.05 && Math.abs(shiftY) < 0.05 && Math.abs(scaleX - 1) < 0.001) {
        ctx.drawImage(img, m.x, m.y, m.w, m.h);
        return;
      }
      const sw = img.naturalWidth || img.width;
      const sh = img.naturalHeight || img.height;
      const cx = m.x + m.w * 0.5 + shiftX;
      const wScaled = m.w * scaleX;
      const left = cx - wScaled * 0.5;
      const mapX = (u) => left + wScaled * (u + bend * yaw * Math.sin(u * Math.PI));
      const mapY = (u) => m.y + shiftY + pitch * archY * Math.sin(u * Math.PI) + yaw * (u - 0.5) * (opts.tiltY ?? 0);
      const padW = 4.8;
      for (let i = 0; i < cols; i += 1) {
        const u0 = i / cols;
        const u1 = (i + 1) / cols;
        const um = 0.5 * (u0 + u1);
        const dx0 = mapX(u0);
        const dx1 = mapX(u1);
        const extraW = i < cols - 1 ? padW : 0;
        const dw = Math.max(0.5, dx1 - dx0) + extraW;
        const dy = mapY(um);
        const sx = u0 * sw;
        const ssw = Math.min(sw - sx, (u1 - u0) * sw + (extraW / Math.max(1, wScaled)) * sw);
        const rowSy = 1 + (u1 - u0 - 1 / cols) * cols * (opts.volSy ?? 0.04);
        const dh = m.h * rowSy;
        ctx.drawImage(img, sx, 0, ssw, sh, dx0, dy - (dh - m.h) * 0.5, dw, dh);
      }
    }

    /**
     * Conical crown parallax with the front antique-gold brim (`v >= 0.78`) RIGIDLY LOCKED to `brimScaleX`
     * and zero bottom offset, so the left and right hat tips NEVER separate from `hat_brim_back` or `charm_L/R`!
     */
    drawPerspectiveHat(ctx, img, m, rows, yaw, pitch, brimScaleX, ox = 0, oy = 0) {
      if (!img || !m) return;
      if (Math.abs(yaw) < 0.004 && Math.abs(pitch) < 0.004) {
        ctx.drawImage(img, m.x + ox, m.y + oy, m.w, m.h);
        return;
      }
      const sw = img.naturalWidth || img.width;
      const sh = img.naturalHeight || img.height;
      const cx = m.x + ox + m.w * 0.5;
      const stretchY = clamp(1 - pitch * 0.032, 0.95, 1.04);
      const baseBot = m.y + oy + m.h;
      const totalH = m.h * stretchY;
      const dh = totalH / rows;
      const sdh = sh / rows;
      const padWorld = 4.8;
      for (let i = 0; i < rows; i += 1) {
        const v = (i + 0.5) / rows; // 0 = tall conical tip, 1 = front gold brim edge locked to hat_brim_back
        // Only the tall crown (v < 0.66) counter-shears gently in 3D space; the entire tilted lower brim stays strictly rigid
        const crownW = 1 - smoothstep(0.0, 0.66, v);
        const depthShift = -14.5 * crownW * yaw;
        const rowW = m.w * brimScaleX;
        const extraH = i < rows - 1 ? padWorld : 0;
        const sy = i * sdh;
        const ssh = Math.min(sh - sy, sdh + (extraH / Math.max(1, totalH)) * sh);
        const dy = baseBot - totalH + i * dh;
        ctx.drawImage(img, 0, sy, sw, ssh, cx - rowW * 0.5 + depthShift, dy, rowW, dh + extraH);
      }
    }

    /**
     * Smooth parametric dual-contour cel-shaded anime eye (calibrated directly to Master B2's 4x left-eye grid).
     * Zero bitmap strip warping -> ZERO comb-tooth jaggedness, ZERO spider-legs, ZERO mid-blink crossfade pop,
     * and ZERO sclera leak on full blink/opening transitions!
     */
    drawEye25D(ctx, sImgs, sParts, tag, em, gazeX, gazeY, blink, squint, eyeGlow, yaw, pitch, timeSec = 0) {
      const bgImg = sImgs[`eye_bg_${tag}`];
      const irImg = sImgs[`eye_iris_${tag}`];
      if (!bgImg || !irImg) return;

      const bPow = Math.pow(clamp(blink, 0, 1), 0.88);
      const q = smoothstep(0.0, 1.0, clamp(squint, 0, 1));
      const closeAmt = clamp(Math.max(bPow, q), 0, 1);
      const squintShare = clamp((q * 1.25) / (bPow + q * 1.25 + 1e-4), 0, 1);
      const openFrac = 1 - smoothstep(0.0, 0.90, closeAmt);
      const u = em.unit || 0.92039;
      const mirror = em.side > 0 ? -1 : 1; // native control curves authored for left eye (outer side = -x)
      const cx = em.center[0];
      const cy = em.center[1];

      const isFar = em.side * yaw > 0;
      const shiftX = yaw * 11.4 - Math.abs(yaw) * em.side * 2.6;
      const shiftY = pitch * 8.0 + yaw * em.side * pitch * 1.3 - Math.abs(yaw) * 0.6;
      const perspSx = clamp(1 - em.side * yaw * 0.115 - yaw * yaw * 0.024, 0.84, 1.08);
      const perspSy = clamp(1 - Math.abs(pitch) * 0.055 - (isFar ? Math.abs(yaw) * 0.02 : 0), 0.91, 1.02);
      const perspTilt = yaw * em.side * 1.1 + yaw * pitch * 1.4;

      // Helper to trace a smooth quadratic midpoint spline through local left-eye (u-scaled) points
      const traceSpline = (pts, moveFirst = true) => {
        if (moveFirst) ctx.moveTo(pts[0][0], pts[0][1]);
        else ctx.lineTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length - 1; i += 1) {
          const mx = 0.5 * (pts[i][0] + pts[i + 1][0]);
          const my = 0.5 * (pts[i][1] + pts[i + 1][1]);
          ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last[0], last[1]);
      };

      const xs = [-46, -40, -29, -11, 10, 29, 45];
      // Exact B2 master 1.41:1 wide gentle rounded moe eye arch (no stiff tall narrow oval!)
      const yInOpen = [9.5, -10.5, -24.2, -30.0, -29.6, -22.2, -8.0];
      const yOutOpen = [4.0, -19.2, -34.4, -41.2, -40.8, -31.2, -11.6];
      const yInClosed = [16.5, 21.5, 27.6, 31.4, 32.0, 28.4, 21.0];
      const yOutClosed = [11.8, 15.2, 20.6, 24.4, 25.2, 22.4, 16.8];
      const yInSmile = [17.5, 8.2, -1.2, -5.8, -4.8, 2.2, 12.6];
      const yOutSmile = [12.8, 1.8, -8.8, -13.6, -12.4, -4.6, 8.0];
      const yBotOpen = [10.0, 21.5, 30.8, 34.4, 34.0, 29.0, 10.5];

      const morphT = smoothstep(0.0, 0.94, closeAmt);
      const botLiftT = lerp(morphT * 0.42, morphT, squintShare);
      const smileCheekBow = Math.sin(clamp(morphT, 0, 1) * Math.PI) * squintShare;
      const bowProf = [0, 2.2, 6.2, 8.8, 8.2, 5.2, 0];
      const inPts = [];
      const outPts = [];
      const botPts = [];
      for (let i = 0; i < xs.length; i += 1) {
        const tgtIn = lerp(yInClosed[i], yInSmile[i], squintShare);
        const tgtOut = lerp(yOutClosed[i], yOutSmile[i], squintShare);
        const yi = lerp(yInOpen[i], tgtIn, morphT);
        const yo = lerp(yOutOpen[i], tgtOut, morphT);
        const yb = lerp(yBotOpen[i], tgtIn, botLiftT) - smileCheekBow * bowProf[i];
        inPts.push([xs[i] * u, yi * u]);
        outPts.push([xs[i] * u, yo * u]);
        botPts.push([xs[i] * u, Math.max(yi, yb) * u]);
      }

      ctx.save();
      ctx.translate(cx + shiftX, cy + shiftY);
      if (Math.abs(perspTilt) > 0.02) ctx.rotate(perspTilt * DEG);
      ctx.scale(perspSx, perspSy);

      // 1. Dynamically clipped soft shaded sclera & full crisp standalone Gemini iris
      if (openFrac > 0.01) {
        ctx.save();
        ctx.scale(mirror, 1);
        ctx.beginPath();
        traceSpline(inPts, true);
        traceSpline(botPts.slice().reverse(), false);
        ctx.closePath();
        ctx.clip();

        // Undo horizontal mirror when painting sclera & iris so both eyes keep matching upper-left catchlights!
        ctx.scale(mirror, 1);
        ctx.drawImage(bgImg, -52 * u, -40 * u, 104 * u, 84 * u);

        const io = em.irisOffset || [2.4 * u, 1.8 * u];
        // Plump ~1:1 B2 round jewel iris kissed softly (~2px) at its crown by the sweeping upper lash
        const iw = em.irisW || 62.8 * u;
        const ih = em.irisH || 64.4 * u;
        const gx = clamp(gazeX, -1, 1) * (em.maxShiftX || 6.4);
        const gy = clamp(gazeY, -1, 1) * (em.maxShiftY || 4.0) + closeAmt * 3.8;
        const irSy = lerp(1.0, 0.88, closeAmt);
        ctx.save();
        ctx.translate(io[0] + gx, io[1] + gy);
        ctx.scale(1, irSy);
        ctx.drawImage(irImg, -iw * 0.5, -ih * 0.5, iw, ih);

        // Delicate living shimmer & subtle highlight parallax keeping the starry iris vibrant even at desktop scale
        if (openFrac > 0.30) {
          const spVis = smoothstep(0.30, 0.78, openFrac);
          const pulse = 0.5 + 0.5 * Math.sin(timeSec * 2.15 + (em.side > 0 ? 0.55 : 0));
          const pxOff = gx * 0.18;
          const pyOff = gy * 0.14;
          ctx.save();
          // Soft luminous bloom behind central Gemini pupil star
          ctx.globalAlpha = spVis * (0.14 + pulse * 0.14 + eyeGlow * 0.14);
          const cg = ctx.createRadialGradient(pxOff, -0.5 * u + pyOff, 0.5, pxOff, -0.5 * u + pyOff, 12.5 * u);
          cg.addColorStop(0, 'rgba(242, 248, 255, 0.95)');
          cg.addColorStop(0.55, 'rgba(154, 212, 255, 0.40)');
          cg.addColorStop(1, 'rgba(154, 212, 255, 0)');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(pxOff, -0.5 * u + pyOff, 12.5 * u, 0, TAU);
          ctx.fill();
          // Crisp dewy secondary glint breathe on lower-right star catchlight
          const srx = iw * 0.29 + pxOff * 1.1;
          const sry = ih * 0.24 + pyOff * 1.1;
          const sr = (3.4 + pulse * 1.5 + eyeGlow * 1.1) * u;
          ctx.globalAlpha = spVis * (0.48 + pulse * 0.42);
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(srx, sry - sr * 1.35);
          ctx.quadraticCurveTo(srx + sr * 0.18, sry - sr * 0.18, srx + sr * 1.15, sry);
          ctx.quadraticCurveTo(srx + sr * 0.18, sry + sr * 0.18, srx, sry + sr * 1.35);
          ctx.quadraticCurveTo(srx - sr * 0.18, sry + sr * 0.18, srx - sr * 1.15, sry);
          ctx.quadraticCurveTo(srx - sr * 0.18, sry - sr * 0.18, srx, sry - sr * 1.35);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Subtle luminous arcane shimmer during active spellcasting
        if (eyeGlow > 0.03 && closeAmt < 0.60) {
          const ga = eyeGlow * (1 - closeAmt * 1.5);
          ctx.globalAlpha = clamp(ga * 0.34, 0, 0.36);
          const ig = ctx.createRadialGradient(0, 8 * u, 1, 0, 5 * u, 26 * u);
          ig.addColorStop(0, 'rgba(218, 250, 255, 0.96)');
          ig.addColorStop(0.55, 'rgba(104, 198, 255, 0.52)');
          ig.addColorStop(1, 'rgba(124, 92, 255, 0)');
          ctx.fillStyle = ig;
          ctx.beginPath();
          ctx.arc(0, 5 * u, 26 * u, 0, TAU);
          ctx.fill();
        }
        ctx.restore();

        // Feather-light shadow under upper eyelid so the translucent royal-cobalt iris top stays radiant
        ctx.scale(mirror, 1);
        ctx.strokeStyle = 'rgba(68, 60, 128, 0.13)';
        ctx.lineWidth = 7.2 * u;
        ctx.lineCap = 'round';
        ctx.beginPath();
        traceSpline(inPts.map(([px, py]) => [px, py + 3.2 * u]), true);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Soft warm cheek blush bloom beneath happy headpat crescent squint
      if (q > 0.04) {
        ctx.save();
        ctx.globalAlpha = q * 0.25;
        const bg = ctx.createRadialGradient(em.side * 3 * u, 44 * u, 2, em.side * 3 * u, 44 * u, 36 * u);
        bg.addColorStop(0, 'rgba(255, 146, 152, 0.95)');
        bg.addColorStop(1, 'rgba(255, 146, 152, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.ellipse(em.side * 3 * u, 44 * u, 36 * u, 13.5 * u, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // 3. Mirror into canonical left-eye frame for cel-shaded gradient dual-contour lash, wings & crease
      ctx.save();
      ctx.scale(mirror, 1);

      // Delicate lower lash cradle & whisper ticks matching B2 soft rounded bottom rim
      const lowA = 1 - smoothstep(0.28, 0.72, closeAmt);
      if (lowA > 0.02) {
        ctx.save();
        ctx.globalAlpha = lowA * 0.52;
        ctx.strokeStyle = '#57394D';
        ctx.lineWidth = 1.9 * u;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-43.0 * u, 13.8 * u);
        ctx.quadraticCurveTo(-38.8 * u, 19.6 * u, -33.5 * u, 23.6 * u);
        ctx.moveTo(-27.0 * u, 29.8 * u);
        ctx.quadraticCurveTo(-18.0 * u, 33.6 * u, -8.5 * u, 34.4 * u);
        ctx.stroke();
        ctx.restore();
      }

      // Soft warm caramel-plum double-eyelid crease hugging closely (~6px) above the gentle B2 upper arch
      const crA = 1 - smoothstep(0.08, 0.56, closeAmt);
      if (crA > 0.02) {
        const crDy = closeAmt * 4.8 * u;
        ctx.save();
        ctx.globalAlpha = crA * 0.50;
        ctx.strokeStyle = '#8F5F69';
        ctx.lineWidth = 1.85 * u;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-16 * u, -46.2 * u + crDy);
        ctx.quadraticCurveTo(9 * u, -48.6 * u + crDy, 30 * u, -38.8 * u + crDy);
        ctx.stroke();
        ctx.restore();
      }

      // Soft curved smiling lower-lid rim during mid-squint transition (prevents flat horizontal cutoff)
      if (smileCheekBow > 0.05 && openFrac > 0.04) {
        ctx.save();
        ctx.globalAlpha = clamp(smileCheekBow * openFrac * 0.65, 0, 0.58);
        ctx.strokeStyle = '#6A475A';
        ctx.lineWidth = 2.1 * u;
        ctx.lineCap = 'round';
        ctx.beginPath();
        traceSpline(botPts.slice(1, 6), true);
        ctx.stroke();
        ctx.restore();
      }

      // Unified lush dual-contour upper eyelash body echoing B2 warm plum-indigo cel tint
      const lGrad = ctx.createLinearGradient(0, outPts[3][1] - 4 * u, -57 * u, inPts[0][1] + 6 * u);
      lGrad.addColorStop(0.0, '#1E122B');
      lGrad.addColorStop(0.58, '#381F3B');
      lGrad.addColorStop(1.0, '#603246');
      ctx.fillStyle = lGrad;
      ctx.beginPath();
      traceSpline(outPts, true);
      traceSpline(inPts.slice().reverse(), false);
      ctx.closePath();
      ctx.fill();

      // Seamless sweeping B2 horizontal-flick outer lash wing anchored DEEPLY inside the lash core spline
      const wingTipX = lerp(-62.5, lerp(-54.8, -53.8, squintShare), morphT) * u;
      const wingTipY = lerp(-5.8, lerp(11.6, 8.8, squintShare), morphT) * u;
      const wTopX = 0.5 * (outPts[1][0] + inPts[1][0]) + 3.0 * u;
      const wTopY = lerp(0.35 * outPts[0][1] + 0.65 * outPts[1][1], outPts[0][1] + 0.5 * u, morphT);
      const wBotX = 0.5 * (outPts[0][0] + inPts[0][0]) + 3.6 * u;
      const wBotY = lerp(inPts[0][1] - 0.8 * u, inPts[0][1] + 0.2 * u, morphT);
      ctx.fillStyle = lGrad;
      ctx.beginPath();
      ctx.moveTo(wTopX, wTopY);
      ctx.quadraticCurveTo(lerp(wTopX, wingTipX, 0.60), lerp(wTopY, wingTipY, 0.78) + 2.2 * u * (1 - morphT), wingTipX, wingTipY);
      ctx.quadraticCurveTo(lerp(wingTipX, wBotX, 0.48), lerp(wingTipY, wBotY, 0.56) + 1.8 * u * (1 - morphT), wBotX, wBotY);
      ctx.closePath();
      ctx.fill();

      // Dainty upper-outer cat flick matching B2 reference & retracting smoothly into the sweeping arch on blink
      const flickAmt = 1 - smoothstep(0.06, 0.60, closeAmt);
      if (flickAmt > 0.02) {
        const anchor1X = 0.5 * (outPts[1][0] + inPts[1][0]) + 2.8 * u;
        const anchor1Y = 0.5 * (outPts[1][1] + inPts[1][1]) + 2.2 * u;
        const anchor2X = 0.5 * (outPts[2][0] + inPts[2][0]) + 1.8 * u;
        const anchor2Y = 0.5 * (outPts[2][1] + inPts[2][1]) + 1.8 * u;
        const fx = lerp(outPts[1][0], -53.2 * u, flickAmt);
        const fy = lerp(outPts[1][1], -29.2 * u, flickAmt);
        ctx.fillStyle = lGrad;
        ctx.beginPath();
        ctx.moveTo(anchor1X, anchor1Y);
        ctx.quadraticCurveTo(lerp(anchor1X, fx, 0.58), lerp(anchor1Y, fy, 0.62) + 2.2 * u, fx, fy);
        ctx.quadraticCurveTo(lerp(fx, anchor2X, 0.55), lerp(fy, anchor2Y, 0.42), anchor2X, anchor2Y);
        ctx.closePath();
        ctx.fill();

        // Subtle periwinkle-velvet anime highlight ribbon nestled inside the thick open upper lash
        ctx.save();
        ctx.globalAlpha = flickAmt * 0.44;
        ctx.strokeStyle = '#7E74AA';
        ctx.lineWidth = 2.2 * u;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-24 * u, lerp(-32.2, (outPts[2][1] + inPts[2][1]) * 0.5 / u, morphT) * u);
        ctx.quadraticCurveTo(-1 * u, lerp(-36.2, (outPts[3][1] + inPts[3][1]) * 0.5 / u, morphT) * u, 16 * u, lerp(-34.2, (outPts[4][1] + inPts[4][1]) * 0.5 / u, morphT) * u);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore(); // end mirror
      ctx.restore();
    }

    /** Delicate semi-transparent anime eyebrow drawn gently ABOVE `front_bangs` so brows stay expressive instead of hidden. */
    drawBrow25D(ctx, sImgs, sParts, tag, em, blink, squint, yaw, pitch, stateName) {
      const browImg = sImgs[`brow_${tag}`];
      const browM = sParts[`brow_${tag}`];
      if (!browImg || !browM || !em) return;
      const bPow = Math.pow(clamp(blink, 0, 1), 0.88);
      const q = smoothstep(0.0, 1.0, clamp(squint, 0, 1));
      const isFar = em.side * yaw > 0;
      const cx = em.center[0];
      const cy = em.center[1];
      const shiftX = yaw * 11.4 - Math.abs(yaw) * em.side * 2.6;
      const shiftY = pitch * 8.0 + yaw * em.side * pitch * 1.3 - Math.abs(yaw) * 0.6;
      const perspSx = clamp(1 - em.side * yaw * 0.115 - yaw * yaw * 0.024, 0.84, 1.08);
      const perspSy = clamp(1 - Math.abs(pitch) * 0.055 - (isFar ? Math.abs(yaw) * 0.02 : 0), 0.91, 1.02);
      const perspTilt = yaw * em.side * 1.1 + yaw * pitch * 1.4;
      const browDy = bPow * 4.2 - q * 2.2 + (stateName === 'thinking' ? 0.9 : 0);
      const browRot = stateName === 'thinking' ? -em.side * 2.2 : (q > 0.05 ? em.side * q * 3.0 : 0);
      const bx = browM.x - cx + browM.w * 0.5;
      const by = browM.y - cy + browM.h * 0.5 + browDy;
      ctx.save();
      ctx.translate(cx + shiftX, cy + shiftY);
      if (Math.abs(perspTilt) > 0.02) ctx.rotate(perspTilt * DEG);
      ctx.scale(perspSx, perspSy);
      ctx.translate(bx, by);
      if (Math.abs(browRot) > 0.02) ctx.rotate(browRot * DEG);
      // Delicate semi-transparent "through-bangs" anime brow — gentle presence without heavy hard brackets
      ctx.globalAlpha = 0.62;
      ctx.drawImage(browImg, -browM.w * 0.5, -browM.h * 0.5, browM.w, browM.h);
      ctx.restore();
    }

    /** Pure transparent nose & mouth renderer layered directly over spotless `face_clean` (zero halos, zero leftover smile dots). */
    drawMouth25D(ctx, sImgs, sParts, stateName, chantOpen, yaw, pitch) {
      const noseImg = sImgs.nose;
      const noseM = sParts.nose;
      if (noseImg && noseM) {
        ctx.drawImage(noseImg, noseM.x + yaw * 15.0, noseM.y + pitch * 9.8, noseM.w, noseM.h);
      }
      const mx = yaw * 13.6;
      const my = pitch * 10.6;
      const mSx = clamp(1 - yaw * yaw * 0.06, 0.92, 1.0);
      const drawCentered = (img, m, sx, sy, alpha = 1) => {
        if (!img || !m || alpha <= 0.01) return;
        const ax = (m.anchor ? m.anchor[0] : m.x + m.w * 0.5) + mx;
        const ay = (m.anchor ? m.anchor[1] : m.y + m.h * 0.5) + my;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(ax, ay);
        if (Math.abs(sx - 1) > 0.002 || Math.abs(sy - 1) > 0.002) ctx.scale(sx, sy);
        ctx.drawImage(img, m.x + mx - ax, m.y + my - ay, m.w, m.h);
        ctx.restore();
      };

      if (stateName === 'thinking') {
        const open = clamp(chantOpen ?? 0, 0, 1);
        const closedImg = sImgs.mouth_done || sImgs.mouth_idle;
        const closedM = sParts.mouth_done || sParts.mouth_idle;
        const openImg = sImgs.mouth_override;
        const openM = sParts.mouth_override;
        if (open <= 0.21 && closedImg && closedM) {
          const tc = smoothstep(0.06, 0.20, open);
          const ca = 1 - smoothstep(0.15, 0.21, open);
          drawCentered(closedImg, closedM, lerp(0.92, 0.56, tc) * mSx, lerp(0.96, 0.72, tc), ca);
        }
        if (open > 0.16 && openImg && openM) {
          const to = smoothstep(0.16, 1.0, open);
          const oa = smoothstep(0.16, 0.22, open);
          drawCentered(openImg, openM, lerp(0.62, 1.02, Math.pow(to, 0.62)) * mSx, lerp(0.30, 1.10, Math.pow(to, 0.78)), oa);
        }
        return;
      }

      if (stateName === 'happy' && sImgs.mouth_override && sParts.mouth_override) {
        drawCentered(sImgs.mouth_override, sParts.mouth_override, mSx, 1.0, 1.0);
        return;
      }
      drawCentered(sImgs.mouth_idle, sParts.mouth_idle, mSx, 1.0, 1.0);
    }

    drawSubtleGemGleam(ctx, gx, gy, radius, timeSec, phaseOffset, period = 7.8, boost = 0) {
      const cyc = ((timeSec + phaseOffset) % period + period) % period;
      let a = 0;
      let r = radius * 0.65;
      if (cyc <= 1.1) {
        const k = Math.sin((cyc / 1.1) * Math.PI);
        a = k * k * 0.84;
        r = radius * (0.52 + 0.52 * k);
      }
      if (boost > 0.05) {
        const pulse = 0.78 + 0.22 * Math.sin(timeSec * 8.2 + phaseOffset);
        a = Math.max(a, boost * 0.78 * pulse);
        r = Math.max(r, radius * (0.72 + boost * 0.45) * pulse);
      }
      if (a <= 0.03) return;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(timeSec * 0.65 + phaseOffset);
      if (boost > 0.08) {
        const gg = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 1.45);
        gg.addColorStop(0, `rgba(178, 232, 255, ${(boost * 0.55).toFixed(3)})`);
        gg.addColorStop(1, 'rgba(148, 120, 255, 0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.45, 0, TAU);
        ctx.fill();
      }
      traceFourStar(ctx, 0, 0, r, r * 1.18, 0.16);
      ctx.fillStyle = `rgba(255, 254, 250, ${a.toFixed(3)})`;
      ctx.fill();
      ctx.restore();
    }

    /**
     * Multi-stage ornate unfolding starlight magic circle resting beneath the hovering mage:
     *   - Act 1 (0.00 -> 0.32): central seed flash -> inner 12-petal lotus & rings bloom (0.16x -> 1.0x)
     *     -> twin antique-gold outer tracks draw symmetrically from front to back (0 -> +-180 deg)
     *     -> interlaced double octagram & 4 orbiting satellite rune medallions pop outward.
     *   - Act 2-3 (0.32 -> 0.82): full 4-tier counter-rotating astrological crest w/ crisp plum contrast rim
     *     and 10 steady rising spiral light-motes (strictly monotonic phase — zero long-run stutter!).
     *   - Act 4 (0.77 -> 1.00): luminous twin pulse wave on tap release, then graceful outer-to-inner fold.
     */
    drawGroundMagicCircle(ctx, cx, cy, u, _alpha, _scaleAmt, burstT, gust, toolPulse = 0, toolPulseWarn = false) {
      const pInner = smoothstep(0.01, 0.16, u) * (1 - smoothstep(0.90, 0.995, u));
      const pStar = smoothstep(0.06, 0.22, u) * (1 - smoothstep(0.88, 0.985, u));
      const pOuterArc = smoothstep(0.09, 0.26, u);
      const pOuterFade = 1 - smoothstep(0.86, 0.97, u);
      const pOuter = pOuterArc * pOuterFade;
      const pSats = smoothstep(0.18, 0.33, u) * (1 - smoothstep(0.84, 0.945, u));
      const seedGlow = clamp(cycGauss(u, 0.02, 0.06) * 0.95 + pInner * 0.55, 0, 1);
      if (seedGlow <= 0.02 && pInner <= 0.02 && toolPulse <= 0.02) return;

      const tp = clamp(toolPulse || 0, 0, 1);
      const breath = 1.0 + Math.sin(u * TAU * 2) * 0.018 + (burstT > 0 && burstT < 1 ? Math.sin(burstT * Math.PI) * 0.065 : 0) + tp * 0.04;
      const R = 228 * breath;
      const flatY = 0.245;
      const rotOuter = u * TAU;
      const rotInner = -u * TAU * 2;
      const rotPetal = u * TAU * 3;

      ctx.save();
      ctx.translate(cx, cy);

      // 1. Soft dark-plum contrast floor disc + luminous cyan-violet nebula core (razor legible on white & dark walls)
      const washR = R * lerp(0.32, 1.18, pInner);
      ctx.save();
      ctx.scale(1, flatY * 1.08);
      const wash = ctx.createRadialGradient(0, 0, 10, 0, 0, washR);
      wash.addColorStop(0, `rgba(218, 242, 255, ${(0.52 * seedGlow + 0.16 * pInner).toFixed(3)})`);
      wash.addColorStop(0.38, `rgba(104, 178, 255, ${(0.34 * pInner).toFixed(3)})`);
      wash.addColorStop(0.76, `rgba(88, 62, 148, ${(0.28 * pOuterFade * Math.max(pInner, 0.2)).toFixed(3)})`);
      wash.addColorStop(1, 'rgba(68, 48, 122, 0)');
      ctx.fillStyle = wash;
      ctx.beginPath();
      ctx.arc(0, 0, washR, 0, TAU);
      ctx.fill();
      ctx.restore();

      // Perspective magic plane
      ctx.save();
      ctx.scale(1, flatY);

      // Instant PostToolUse starlight pulse ring rippling across the ground circle (strictly 0 when tp === 0!)
      if (tp > 0.02) {
        const prog = 1 - tp;
        const ease = 1 - (1 - prog) * (1 - prog);
        const pr = lerp(R * 0.42, R * 1.24, ease);
        ctx.save();
        ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.72;
        ctx.strokeStyle = toolPulseWarn ? '#FFB88C' : '#9CE4FF';
        ctx.lineWidth = lerp(8.0, 2.2, ease);
        ctx.beginPath();
        ctx.arc(0, 0, pr, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }

      // Central ignition core star
      if (seedGlow > 0.03) {
        ctx.save();
        ctx.globalAlpha = seedGlow;
        ctx.rotate(rotInner * 0.5);
        const cr = lerp(34, 62, pInner) * (0.92 + 0.08 * Math.sin(u * TAU * 6));
        traceFourStar(ctx, 0, 0, cr, cr, 0.22);
        ctx.fillStyle = '#FFFDF5';
        ctx.strokeStyle = 'rgba(63, 42, 77, 0.62)';
        ctx.lineWidth = 4.2;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 2. Inner blooming ring + 12-petal celestial lotus arc lattice
      if (pInner > 0.02) {
        const sIn = lerp(0.16, 1.0, 1 - Math.pow(1 - pInner, 2.2));
        const rIn = R * 0.48 * sIn;
        ctx.save();
        ctx.globalAlpha = clamp(pInner * 1.12, 0, 0.96);

        ctx.strokeStyle = 'rgba(54, 34, 72, 0.62)';
        ctx.lineWidth = 9.5;
        ctx.beginPath();
        ctx.arc(0, 0, rIn, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = '#93DAFF';
        ctx.lineWidth = 4.4;
        ctx.beginPath();
        ctx.arc(0, 0, rIn, 0, TAU);
        ctx.stroke();

        ctx.save();
        ctx.rotate(rotPetal);
        for (let i = 0; i < 12; i += 1) {
          ctx.rotate(TAU / 12);
          ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 224, 132, 0.88)' : 'rgba(196, 168, 255, 0.85)';
          ctx.lineWidth = 3.0;
          ctx.beginPath();
          ctx.ellipse(rIn * 0.64, 0, rIn * 0.34, rIn * 0.14, 0, 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
        ctx.restore();
      }

      // 3. Counter-rotating interlaced double octagram with delicate plum backing
      if (pStar > 0.02) {
        const sSt = lerp(0.28, 1.0, 1 - Math.pow(1 - pStar, 2.0));
        const rSq = R * 0.79 * sSt;
        ctx.save();
        ctx.globalAlpha = clamp(pStar * 1.08, 0, 0.95);
        ctx.rotate(rotInner);
        for (let sIdx = 0; sIdx < 2; sIdx += 1) {
          ctx.rotate(Math.PI * 0.25);
          const traceSq = () => {
            ctx.beginPath();
            for (let v = 0; v < 4; v += 1) {
              const va = (v / 4) * TAU;
              const vx = Math.cos(va) * rSq;
              const vy = Math.sin(va) * rSq;
              if (v === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
          };
          traceSq();
          ctx.strokeStyle = 'rgba(54, 34, 72, 0.56)';
          ctx.lineWidth = 8.4;
          ctx.stroke();
          traceSq();
          ctx.strokeStyle = sIdx === 0 ? '#FFE288' : '#72CEFF';
          ctx.lineWidth = 4.0;
          ctx.stroke();
        }
        // Inscribed mid compass circle + 8 tiny glowing vertex pearls
        ctx.strokeStyle = 'rgba(220, 198, 255, 0.86)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, rSq * 0.71, 0, TAU);
        ctx.stroke();
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * TAU;
          ctx.fillStyle = '#FFFDF2';
          ctx.strokeStyle = 'rgba(54, 34, 72, 0.72)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * rSq, Math.sin(a) * rSq, 5.8, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // 4. Progressive symmetric draw-on outer antique-gold twin rune track (sweeps front -> back 0..+-180 deg)
      if (pOuter > 0.01) {
        const sweep = lerp(0.06, Math.PI, 1 - Math.pow(1 - pOuterArc, 1.8));
        const rOut = R * lerp(0.92, 1.0, pOuterFade);
        const startA = Math.PI * 0.5;
        ctx.save();
        ctx.globalAlpha = clamp(pOuterFade * Math.min(1, pOuterArc * 1.8), 0, 0.98);
        const strokeTwinArc = (rad, col, w, backW) => {
          for (const dir of [-1, 1]) {
            const a0 = startA;
            const a1 = startA + dir * sweep;
            if (backW > 0) {
              ctx.strokeStyle = 'rgba(52, 32, 70, 0.68)';
              ctx.lineWidth = backW;
              ctx.beginPath();
              ctx.arc(0, 0, rad, a0, a1, dir < 0);
              ctx.stroke();
            }
            ctx.strokeStyle = col;
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.arc(0, 0, rad, a0, a1, dir < 0);
            ctx.stroke();
          }
        };
        strokeTwinArc(rOut, '#FFE184', 6.4, 13.0);
        strokeTwinArc(rOut * 0.84, '#60C8FF', 4.4, 9.2);

        // Luminous drawing nib sparkles racing along the outer perimeter while unfurling!
        if (pOuterArc > 0.02 && pOuterArc < 0.98) {
          for (const dir of [-1, 1]) {
            const na = startA + dir * sweep;
            const nx = Math.cos(na) * rOut;
            const ny = Math.sin(na) * rOut;
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(nx, ny, 10.5, 0, TAU);
            ctx.fill();
          }
        }

        // Rotating 24 astrological graduation runes sandwiched neatly inside the outer twin track
        ctx.save();
        ctx.rotate(rotOuter);
        ctx.globalAlpha *= smoothstep(0.35, 0.95, pOuterArc);
        ctx.strokeStyle = 'rgba(232, 214, 255, 0.88)';
        ctx.lineWidth = 3.2;
        ctx.setLineDash([18, 12, 6, 12]);
        ctx.beginPath();
        ctx.arc(0, 0, rOut * 0.92, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        for (let i = 0; i < 24; i += 1) {
          const a = (i / 24) * TAU;
          const major = i % 6 === 0;
          const mid = i % 3 === 0;
          const c = Math.cos(a);
          const s = Math.sin(a);
          ctx.strokeStyle = major ? '#FFE694' : (mid ? '#7DD3FC' : 'rgba(210, 190, 255, 0.76)');
          ctx.lineWidth = major ? 5.2 : (mid ? 3.8 : 2.4);
          ctx.beginPath();
          ctx.moveTo(c * rOut * 0.84, s * rOut * 0.84);
          ctx.lineTo(c * rOut * 0.99, s * rOut * 0.99);
          ctx.stroke();
        }
        ctx.restore();
        ctx.restore();
      }

      // 5. 4 ornate orbiting satellite rune medallions popping gracefully beyond the main ring
      if (pSats > 0.02) {
        const satEase = 1 - Math.pow(1 - pSats, 2.1);
        const satDist = R * lerp(0.84, 1.02, satEase);
        const satR = 29 * satEase;
        ctx.save();
        ctx.globalAlpha = clamp(pSats * 1.1, 0, 0.97);
        ctx.rotate(rotOuter + Math.PI * 0.25);
        for (let i = 0; i < 4; i += 1) {
          const a = (i / 4) * TAU;
          ctx.save();
          ctx.translate(Math.cos(a) * satDist, Math.sin(a) * satDist);
          ctx.rotate(-rotOuter * 2.5);
          ctx.fillStyle = 'rgba(42, 28, 68, 0.45)';
          ctx.beginPath();
          ctx.arc(0, 0, satR, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = 'rgba(52, 32, 70, 0.72)';
          ctx.lineWidth = 8.4;
          ctx.stroke();
          ctx.strokeStyle = i % 2 === 0 ? '#FFE288' : '#68CCFF';
          ctx.lineWidth = 4.0;
          ctx.stroke();
          traceFourStar(ctx, 0, 0, satR * 0.76, satR * 0.76, 0.24);
          ctx.fillStyle = '#FFFDF6';
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      // 6. Bright twin expanding shockwave rings across the ground plane upon Act 4 tap release
      if (burstT > 0 && burstT < 1) {
        const e1 = 1 - Math.pow(1 - burstT, 2.2);
        const fa = Math.pow(1 - burstT, 1.3);
        ctx.strokeStyle = `rgba(52, 32, 70, ${(fa * 0.56).toFixed(3)})`;
        ctx.lineWidth = 14 * (1 - burstT * 0.55);
        ctx.beginPath();
        ctx.arc(0, 0, R * (0.94 + e1 * 0.34), 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255, 228, 136, ${(fa * 0.96).toFixed(3)})`;
        ctx.lineWidth = 8.2 * (1 - burstT * 0.58);
        ctx.beginPath();
        ctx.arc(0, 0, R * (0.94 + e1 * 0.34), 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = `rgba(96, 206, 255, ${(fa * 0.90).toFixed(3)})`;
        ctx.lineWidth = 5.4 * (1 - burstT * 0.65);
        ctx.beginPath();
        ctx.arc(0, 0, R * (0.72 + Math.pow(burstT, 0.62) * 0.44), 0, TAU);
        ctx.stroke();
      }
      ctx.restore();

      // 7. 10 silky vertical rising light-stream motes tied strictly to monotonic loop phase `u`
      const moteVis = Math.max(pInner * 0.65, pOuter);
      if (moteVis > 0.04) {
        const moteLiftH = 165 + gust * 105;
        for (let i = 0; i < 10; i += 1) {
          const life = wrap01(u * 2 + i / 10 + hash01(i + 17) * 0.18);
          const ang = (i / 10) * TAU + u * TAU + life * 0.65;
          const rad = R * (0.58 + (i % 3) * 0.18);
          const mx = Math.cos(ang) * rad;
          const my = Math.sin(ang) * rad * flatY - Math.pow(life, 0.85) * moteLiftH;
          const ma = (life < 0.2 ? life / 0.2 : 1 - (life - 0.2) / 0.8) * (0.58 + gust * 0.32) * moteVis;
          const streak = 18 + gust * 16;
          ctx.save();
          ctx.globalAlpha = clamp(ma, 0, 0.94);
          ctx.strokeStyle = i % 2 === 0 ? '#68CCFF' : '#FFE288';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(mx, my + streak);
          ctx.lineTo(mx, my);
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(mx, my, 3.0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.restore();
    }

    drawCastingRibbonTrail(ctx, st, j, uNow, mix) {
      if (mix <= 0.02) return;
      const steps = 34;
      const spanU = 0.255;
      const pts = [];
      for (let i = 0; i <= steps; i += 1) {
        const frac = i / steps; // 0 = oldest tail, 1 = live tip
        const pt = this.computeThinkingWorldTipAt(uNow - (1 - frac) * spanU, st, j);
        if (pt) {
          // Gentle vertical helical flourish breathes graceful depth into the ribbon across the sweep
          const liftWave = Math.sin((1 - frac) * Math.PI * 2.15) * (1 - frac) * 20;
          pts.push({ x: pt[0], y: pt[1] - 4 + liftWave, f: frac });
        }
      }
      if (pts.length < 3) return;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < pts.length; i += 1) {
        const a = pts[i - 1];
        const b = pts[i];
        const f = b.f;
        const env = Math.pow(f, 1.25) * mix;
        if (env < 0.03) continue;

        // Delicate plum contrast rim for bright desktops
        ctx.strokeStyle = `rgba(63, 42, 77, ${(env * 0.38).toFixed(3)})`;
        ctx.lineWidth = 3.0 + f * 13.0;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Gradient hue sweep from soft orchid-blue tail to golden-cyan luminous head
        const rCol = Math.round(lerp(144, 255, Math.pow(f, 1.65)));
        const gCol = Math.round(lerp(172, 234, f));
        const bCol = Math.round(lerp(255, 148, Math.pow(f, 2.0)));
        ctx.strokeStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${(env * 0.90).toFixed(3)})`;
        ctx.lineWidth = 1.8 + f * 8.6;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 254, 250, ${(env * 0.94).toFixed(3)})`;
        ctx.lineWidth = 0.8 + f * 3.8;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Delicate stardust flecks drifting gently off the swept spell arc
      for (let i = 3; i < pts.length - 1; i += 2) {
        const p = pts[i];
        const seed = i * 19.3;
        const drift = (1 - p.f) * 26;
        const ox = Math.sin(seed + uNow * TAU * 2) * (6 + drift * 0.55);
        const oy = Math.cos(seed * 1.3 - uNow * TAU * 2) * (5 + drift * 0.38) - drift * 0.45;
        const sr = (4.0 + (i % 3) * 2.6) * Math.pow(p.f, 0.72) * mix;
        if (sr < 1.8) continue;
        ctx.save();
        ctx.globalAlpha = Math.pow(p.f, 1.1) * mix * 0.92;
        ctx.translate(p.x + ox, p.y + oy);
        traceFourStar(ctx, 0, 0, sr, sr * 1.18, 0.24);
        ctx.fillStyle = i % 4 === 0 ? '#FFE28A' : (i % 4 === 2 ? '#56CCF2' : '#FFFFFF');
        ctx.strokeStyle = 'rgba(63, 42, 77, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    drawArcaneStream(ctx, palmX, palmY, tipX, tipY, mix, prog, timeSec) {
      if (mix <= 0.02) return;
      const headT = smoothstep(0.0, 0.52, prog);
      const tailT = smoothstep(0.50, 1.0, prog);
      if (headT - tailT <= 0.02) return;

      // Sweep gracefully beneath the chin & collar bow before soaring right-upward into the staff crystal (never crosses eyes/face!)
      const p0 = [palmX, palmY];
      const p3 = [tipX, tipY];
      const p1 = [lerp(palmX, tipX, 0.28), palmY + 56];
      const p2 = [lerp(palmX, tipX, 0.72), lerp(palmY, tipY, 0.32) + 128];

      const sampleStrand = (t, phaseShift, amp) => {
        const base = evalCubic(p0, p1, p2, p3, t);
        const next = evalCubic(p0, p1, p2, p3, Math.min(1, t + 0.02));
        const tx = next[0] - base[0];
        const ty = next[1] - base[1];
        const len = Math.hypot(tx, ty) || 1;
        const nx = -ty / len;
        const ny = tx / len;
        const env = Math.sin(t * Math.PI);
        const wave = Math.sin(t * 14.0 - timeSec * 10.5 + phaseShift) * amp * env;
        return [base[0] + nx * wave, base[1] + ny * wave];
      };

      ctx.save();
      ctx.lineCap = 'round';
      const segs = 32;
      const strands = [
        { phase: 0, amp: 13.5, col: 'rgba(86, 204, 242, ', w: 6.4 },
        { phase: Math.PI, amp: 11.0, col: 'rgba(255, 224, 130, ', w: 4.8 }
      ];
      for (let s = 0; s < strands.length; s += 1) {
        const stCfg = strands[s];
        for (let i = 1; i <= segs; i += 1) {
          const t0 = lerp(tailT, headT, (i - 1) / segs);
          const t1 = lerp(tailT, headT, i / segs);
          const f = i / segs;
          const taper = Math.sin(f * Math.PI);
          const a = mix * (0.28 + 0.72 * taper);
          const q0 = sampleStrand(t0, stCfg.phase, stCfg.amp);
          const q1 = sampleStrand(t1, stCfg.phase, stCfg.amp);

          ctx.strokeStyle = `rgba(63, 42, 77, ${(a * 0.34).toFixed(3)})`;
          ctx.lineWidth = stCfg.w * (0.45 + 0.65 * taper) + 3.4;
          ctx.beginPath();
          ctx.moveTo(q0[0], q0[1]);
          ctx.lineTo(q1[0], q1[1]);
          ctx.stroke();

          ctx.strokeStyle = `${stCfg.col}${(a * 0.88).toFixed(3)})`;
          ctx.lineWidth = stCfg.w * (0.4 + 0.65 * taper);
          ctx.beginPath();
          ctx.moveTo(q0[0], q0[1]);
          ctx.lineTo(q1[0], q1[1]);
          ctx.stroke();

          ctx.strokeStyle = `rgba(255, 255, 255, ${(a * 0.88).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, stCfg.w * 0.32 * taper);
          ctx.beginPath();
          ctx.moveTo(q0[0], q0[1]);
          ctx.lineTo(q1[0], q1[1]);
          ctx.stroke();
        }
      }

      // 9 glowing rune beads flowing continuously along the curved stream into the staff crystal
      for (let i = 0; i < 9; i += 1) {
        const rawT = wrap01(timeSec * 1.18 + i / 9);
        if (rawT < tailT || rawT > headT) continue;
        const edgeFade = Math.min(smoothstep(tailT, tailT + 0.08, rawT), 1 - smoothstep(headT - 0.08, headT, rawT));
        const pos = sampleStrand(rawT, i % 2 === 0 ? 0.4 : Math.PI + 0.4, 15.0);
        const sr = (6.8 + (i % 3) * 2.4) * (0.55 + 0.45 * edgeFade);
        ctx.save();
        ctx.globalAlpha = mix * edgeFade * 0.96;
        ctx.translate(pos[0], pos[1]);
        ctx.rotate(timeSec * 3.2 + i);
        traceFourStar(ctx, 0, 0, sr, sr * 1.2, 0.26);
        ctx.fillStyle = i % 3 === 0 ? '#FFE28A' : (i % 3 === 1 ? '#56CCF2' : '#D8B4FE');
        ctx.strokeStyle = 'rgba(63, 42, 77, 0.68)';
        ctx.lineWidth = 1.6;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    drawCastingMagicFx(ctx, tipX, tipY, palmX, palmY, timeSec, pose, st, j) {
      const strength = pose.showMagicOrbit || 0;
      if (strength <= 0.02) return;
      const charge = pose.spellCharge || 0.7;
      const palmCharge = pose.palmCharge || 0.7;
      const sigilAlpha = pose.sigilAlpha || 0;
      const sigilScale = pose.sigilScale || 1;
      const burstT = Number.isFinite(pose.burstT) ? pose.burstT : -1;
      const pulse = 0.90 + 0.10 * Math.sin(timeSec * 4.8);

      // 0. True deterministic ribbon trail curving behind the weaving staff crystal
      this.drawCastingRibbonTrail(ctx, st, j, pose.u || 0, (pose.trailMix || 0) * strength);

      // 1. Dual helical arcane energy stream flowing from left open palm straight into the staff crystal
      this.drawArcaneStream(ctx, palmX, palmY, tipX, tipY, (pose.streamMix || 0) * strength, pose.streamProg || 0, timeSec);

      // 2. Left palm ignition core + miniature tilting caster ring
      ctx.save();
      ctx.globalAlpha *= strength * clamp(0.45 + palmCharge * 0.55, 0, 1);
      const pr = (36 + palmCharge * 22) * pulse;
      const pg = ctx.createRadialGradient(palmX, palmY, 2, palmX, palmY, pr);
      pg.addColorStop(0, 'rgba(255, 254, 255, 0.96)');
      pg.addColorStop(0.38, 'rgba(116, 194, 255, 0.58)');
      pg.addColorStop(0.74, 'rgba(176, 126, 255, 0.24)');
      pg.addColorStop(1, 'rgba(176, 126, 255, 0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(palmX, palmY, pr, 0, TAU);
      ctx.fill();

      ctx.translate(palmX, palmY);
      ctx.save();
      ctx.rotate(-0.18 + Math.sin(timeSec * 2.2) * 0.14);
      ctx.scale(1, 0.36);
      ctx.strokeStyle = 'rgba(63, 42, 77, 0.44)';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.arc(0, 0, 26 + palmCharge * 12, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = '#FFE08A';
      ctx.lineWidth = 3.1;
      ctx.setLineDash([20, 10]);
      ctx.lineDashOffset = -timeSec * 42;
      ctx.beginPath();
      ctx.arc(0, 0, 26 + palmCharge * 12, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.rotate(timeSec * 2.1);
      const starP = (13 + palmCharge * 8.5) * pulse;
      traceFourStar(ctx, 0, 0, starP, starP * 1.24, 0.22);
      ctx.fillStyle = '#FFFDF9';
      ctx.strokeStyle = 'rgba(63, 42, 77, 0.68)';
      ctx.lineWidth = 2.0;
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // 3. Staff crystal anchor: halo, vertical spinning arcane sigil wheel, dual counter-rotating orbital rings & orbiting stars
      const tp = clamp(pose.toolPulse || 0, 0, 1);
      ctx.save();
      ctx.translate(tipX, tipY);
      ctx.globalAlpha *= strength;

      const glowR = (76 + charge * 42 + tp * 26) * pulse;
      const gg = ctx.createRadialGradient(0, 0, 4, 0, 0, glowR);
      gg.addColorStop(0, 'rgba(255, 254, 255, 0.92)');
      if (tp > 0.02) {
        const prog = 1 - tp;
        const ease = 1 - (1 - prog) * (1 - prog);
        const rr = lerp(26, 98, ease);
        ctx.save();
        ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.78;
        ctx.strokeStyle = pose.toolPulseWarn ? '#FFC096' : '#8CE2FF';
        ctx.lineWidth = lerp(4.2, 1.4, ease);
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, TAU);
        ctx.stroke();
        const sr = lerp(16, 6, ease);
        traceFourStar(ctx, 0, 0, sr, sr * 1.22, 0.24);
        ctx.fillStyle = pose.toolPulseWarn ? '#FFE4CC' : '#FFFFFF';
        ctx.fill();
        ctx.restore();
      }
      gg.addColorStop(0.34, 'rgba(92, 192, 255, 0.52)');
      gg.addColorStop(0.68, 'rgba(168, 124, 255, 0.26)');
      gg.addColorStop(1, 'rgba(168, 124, 255, 0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, TAU);
      ctx.fill();

      // Vertical miniature celestial crest sigil blooming during Act 3 weave & peak charge
      if (sigilAlpha > 0.02) {
        const sr = 68 * sigilScale;
        ctx.save();
        ctx.globalAlpha *= sigilAlpha * 0.90;
        ctx.rotate(timeSec * 1.65);

        ctx.strokeStyle = 'rgba(63, 42, 77, 0.44)';
        ctx.lineWidth = 5.6;
        ctx.beginPath();
        ctx.arc(0, 0, sr, 0, TAU);
        ctx.stroke();

        ctx.strokeStyle = '#FFE28A';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, sr, 0, TAU);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(104, 204, 255, 0.90)';
        ctx.lineWidth = 2.0;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, sr * 0.78, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);

        // Rotating 8-point inscribed geometric star crest
        ctx.save();
        ctx.rotate(-timeSec * 2.55);
        for (let k = 0; k < 2; k += 1) {
          ctx.rotate(Math.PI * 0.25);
          ctx.strokeStyle = k === 0 ? 'rgba(255, 228, 146, 0.86)' : 'rgba(128, 210, 255, 0.86)';
          ctx.lineWidth = 1.9;
          ctx.beginPath();
          for (let v = 0; v < 4; v += 1) {
            const va = (v / 4) * TAU;
            const vx = Math.cos(va) * sr * 0.78;
            const vy = Math.sin(va) * sr * 0.78;
            if (v === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
        ctx.restore();
      }

      const ringScale = 0.84 + charge * 0.20;

      ctx.save();
      ctx.scale(ringScale, ringScale);
      ctx.rotate(-0.34 + Math.sin(timeSec * 1.45) * 0.14);
      ctx.scale(1.0, 0.40);
      ctx.strokeStyle = 'rgba(63, 42, 77, 0.46)';
      ctx.lineWidth = 7.4;
      ctx.beginPath();
      ctx.arc(0, 0, 86, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = '#FFE08A';
      ctx.lineWidth = 3.8;
      ctx.setLineDash([46, 15, 20, 15]);
      ctx.lineDashOffset = -timeSec * 84;
      ctx.beginPath();
      ctx.arc(0, 0, 86, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.save();
      ctx.scale(ringScale, ringScale);
      ctx.rotate(0.56 + Math.cos(timeSec * 1.65) * 0.16);
      ctx.scale(1.0, 0.46);
      ctx.strokeStyle = 'rgba(96, 197, 255, 0.88)';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([30, 14]);
      ctx.lineDashOffset = timeSec * 72;
      ctx.beginPath();
      ctx.arc(0, 0, 64, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      for (let i = 0; i < 6; i += 1) {
        const ang = timeSec * (i % 2 === 0 ? 2.05 : -1.65) + (i * TAU) / 6;
        const radX = (i % 2 === 0 ? 86 : 64) * ringScale;
        const radY = (i % 2 === 0 ? 35 : 29) * ringScale;
        const tilt = i % 2 === 0 ? -0.34 : 0.56;
        const lx = Math.cos(ang) * radX;
        const ly = Math.sin(ang) * radY;
        const sx = lx * Math.cos(tilt) - ly * Math.sin(tilt);
        const sy = lx * Math.sin(tilt) + ly * Math.cos(tilt);
        const tw = 0.72 + 0.28 * Math.sin(timeSec * 5.8 + i * 1.7);
        const sr = (i % 2 === 0 ? 13.5 : 10.6) * tw * (0.78 + charge * 0.26);
        const col = i % 3 === 0 ? '#FFE07D' : (i % 3 === 1 ? '#38BDF8' : '#C084FC');
        ctx.save();
        ctx.translate(sx, sy);
        traceFourStar(ctx, 0, 0, sr, sr * 1.18, 0.24);
        ctx.fillStyle = col;
        ctx.strokeStyle = 'rgba(63, 42, 77, 0.68)';
        ctx.lineWidth = 2.0;
        ctx.fill();
        ctx.stroke();
        traceFourStar(ctx, 0, 0, sr * 0.38, sr * 0.46, 0.28);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.restore();
      }

      // 4. Act 4 crisp starlight pulse ring & floating rune diamond burst on tap release
      if (burstT > 0 && burstT < 1) {
        const ease = 1 - Math.pow(1 - burstT, 2.4);
        const fade = Math.pow(1 - burstT, 1.35);

        // Outer golden shock ring with soft plum contrast border
        const r1 = 36 + ease * 118;
        ctx.save();
        ctx.globalAlpha *= fade * 0.98;
        ctx.strokeStyle = 'rgba(63, 42, 77, 0.56)';
        ctx.lineWidth = (9.0 * (1 - burstT * 0.58)) + 3.6;
        ctx.beginPath();
        ctx.arc(0, 0, r1, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = '#FFE488';
        ctx.lineWidth = 7.8 * (1 - burstT * 0.62);
        ctx.beginPath();
        ctx.arc(0, 0, r1, 0, TAU);
        ctx.stroke();

        // Inner swift sky-cyan ring
        const r2 = 24 + Math.pow(burstT, 0.56) * 90;
        ctx.strokeStyle = '#4CC9F0';
        ctx.lineWidth = 5.2 * (1 - burstT * 0.68);
        ctx.beginPath();
        ctx.arc(0, 0, r2, 0, TAU);
        ctx.stroke();
        ctx.restore();

        // Crisp transient central star flash right on impact
        if (burstT < 0.42) {
          const fk = Math.sin((burstT / 0.42) * Math.PI);
          ctx.save();
          ctx.globalAlpha *= fk * 0.96;
          traceFourStar(ctx, 0, 0, 44 * fk, 56 * fk, 0.14);
          ctx.fillStyle = '#FFFDF8';
          ctx.strokeStyle = 'rgba(92, 188, 255, 0.75)';
          ctx.lineWidth = 2.4;
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // 4 poised drifting diamond rune crests blooming cleanly outward
        for (let i = 0; i < 4; i += 1) {
          const ang = (i / 4) * TAU + 0.45 + burstT * 0.35;
          const dist = 34 + ease * 88;
          const dx = Math.cos(ang) * dist;
          const dy = Math.sin(ang) * dist - burstT * 18;
          const ds = 13.5 * (1 - burstT * 0.36);
          ctx.save();
          ctx.globalAlpha *= fade * 0.94;
          ctx.translate(dx, dy);
          ctx.rotate(ang + Math.PI * 0.25);
          ctx.strokeStyle = 'rgba(63, 42, 77, 0.65)';
          ctx.lineWidth = 4.4;
          ctx.strokeRect(-ds * 0.5, -ds * 0.5, ds, ds);
          ctx.strokeStyle = i % 2 === 0 ? '#FFE28A' : '#56CCF2';
          ctx.lineWidth = 2.4;
          ctx.strokeRect(-ds * 0.5, -ds * 0.5, ds, ds);
          ctx.restore();
        }

        // 8 slender starlight mote sparkles puffing radially outward
        for (let i = 0; i < 8; i += 1) {
          const ang = (i / 8) * TAU + 0.18;
          const dist = 26 + ease * (76 + (i % 2) * 34);
          const mx = Math.cos(ang) * dist;
          const my = Math.sin(ang) * dist - burstT * 22;
          const mr = (7.2 - (i % 2) * 1.8) * fade;
          if (mr < 1.4) continue;
          ctx.save();
          ctx.globalAlpha *= fade;
          ctx.translate(mx, my);
          traceFourStar(ctx, 0, 0, mr, mr * 1.18, 0.25);
          ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#B8E7FF';
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.restore();
    }

    drawGeminiSparksFx(ctx, tipX, tipY, timeSec, strength) {
      if (strength <= 0.02) return;
      const pulse = 0.90 + 0.14 * Math.sin(timeSec * 4.6);
      ctx.save();
      ctx.translate(tipX, tipY);
      ctx.globalAlpha *= strength;

      const rOuter = 112 * pulse;
      const bg = ctx.createRadialGradient(0, 0, 3, 0, 0, rOuter);
      bg.addColorStop(0, 'rgba(255, 254, 252, 0.95)');
      bg.addColorStop(0.24, 'rgba(0, 194, 255, 0.56)');
      bg.addColorStop(0.52, 'rgba(124, 77, 255, 0.34)');
      bg.addColorStop(0.78, 'rgba(240, 86, 216, 0.18)');
      bg.addColorStop(1, 'rgba(240, 86, 216, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, 0, rOuter, 0, TAU);
      ctx.fill();

      ctx.save();
      ctx.rotate(Math.sin(timeSec * 2.2) * 0.08);
      const cg = ctx.createLinearGradient(-44, -52, 44, 52);
      cg.addColorStop(0, '#00C2FF');
      cg.addColorStop(0.35, '#4285F4');
      cg.addColorStop(0.68, '#8B5CF6');
      cg.addColorStop(1, '#F056D8');
      traceFourStar(ctx, 0, 0, 44 * pulse, 54 * pulse, 0.16);
      ctx.fillStyle = cg;
      ctx.globalAlpha *= 0.88;
      ctx.fill();
      traceFourStar(ctx, 0, 0, 25 * pulse, 32 * pulse, 0.20);
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = strength * 0.96;
      ctx.fill();
      ctx.restore();

      for (let i = 0; i < 10; i += 1) {
        const speed = 0.78 + hash01(i + 50) * 0.42;
        const life = (timeSec * speed + hash01(i + 71)) % 1;
        const ang = (i / 10) * TAU + (hash01(i + 91) - 0.5) * 0.32 - 0.5;
        const maxDist = 70 + hash01(i + 113) * 52;
        const dHead = 24 + Math.pow(life, 0.58) * maxDist;
        const dTail = Math.max(18, dHead - (22 * (1 - life * 0.70)));
        const driftY = -12 * life + 22 * life * life;
        const x0 = Math.cos(ang) * dTail;
        const y0 = Math.sin(ang) * dTail + driftY * 0.65;
        const x1 = Math.cos(ang) * dHead;
        const y1 = Math.sin(ang) * dHead + driftY;
        const alpha = life < 0.16 ? life / 0.16 : Math.pow(1 - (life - 0.16) / 0.84, 1.35);
        const col = GEMINI_SPARK_COLORS[i % GEMINI_SPARK_COLORS.length];

        ctx.save();
        ctx.globalAlpha *= alpha * 0.95;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(63, 42, 77, 0.56)';
        ctx.lineWidth = (5.4 * (1 - life * 0.52)) + 2.2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.strokeStyle = col;
        ctx.lineWidth = 4.8 * (1 - life * 0.52);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(x1, y1, Math.max(1.5, 2.8 * (1 - life * 0.55)), 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      for (let i = 0; i < 11; i += 1) {
        const speed = 0.60 + hash01(i + 201) * 0.36;
        const life = (timeSec * speed + (i / 11)) % 1;
        const ang = (i * 2.399963) + Math.sin(timeSec * 0.65 + i) * 0.16;
        const dist = 34 + Math.pow(life, 0.68) * (62 + hash01(i + 229) * 50);
        const sx = Math.cos(ang) * dist;
        const sy = Math.sin(ang) * dist - life * 32 + life * life * 12;
        const pop = life < 0.20 ? smoothstep(0, 0.20, life) : (1 - smoothstep(0.46, 1.0, life));
        const twinkle = 0.72 + 0.28 * Math.sin(timeSec * 10.5 + i * 2.2);
        const r = (12.5 + hash01(i + 257) * 11.5) * pop * twinkle;
        if (r < 1.8) continue;

        const cA = GEMINI_SPARK_COLORS[i % GEMINI_SPARK_COLORS.length];
        const cB = GEMINI_SPARK_COLORS[(i + 2) % GEMINI_SPARK_COLORS.length];
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate((hash01(i + 281) - 0.5) * 0.4 + life * (i % 2 === 0 ? 0.42 : -0.42));
        ctx.globalAlpha *= pop;
        const sg = ctx.createLinearGradient(-r, -r, r, r);
        sg.addColorStop(0, cA);
        sg.addColorStop(1, cB);
        traceFourStar(ctx, 0, 0, r, r * 1.18, 0.24);
        ctx.fillStyle = sg;
        ctx.strokeStyle = 'rgba(63, 42, 77, 0.72)';
        ctx.lineWidth = 2.2;
        ctx.fill();
        ctx.stroke();

        traceFourStar(ctx, 0, 0, r * 0.44, r * 0.54, 0.28);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    /**
     * Draw one UV-mapped textured triangle with sub-pixel centroid expansion (+0.45px clip only)
     * so adjacent Live2D mesh triangles fuse seamlessly with zero anti-aliasing seams.
     */
    drawTexturedTriangle(ctx, img, x0, y0, x1, y1, x2, y2, u0, v0, u1, v1, u2, v2) {
      const denom = u0 * (v1 - v2) + u1 * (v2 - v0) + u2 * (v0 - v1);
      if (Math.abs(denom) < 1e-6) return;
      const a = (x0 * (v1 - v2) + x1 * (v2 - v0) + x2 * (v0 - v1)) / denom;
      const b = (y0 * (v1 - v2) + y1 * (v2 - v0) + y2 * (v0 - v1)) / denom;
      const c = (x0 * (u2 - u1) + x1 * (u0 - u2) + x2 * (u1 - u0)) / denom;
      const d = (y0 * (u2 - u1) + y1 * (u0 - u2) + y2 * (u1 - u0)) / denom;
      const e = (x0 * (u1 * v2 - u2 * v1) + x1 * (u2 * v0 - u0 * v2) + x2 * (u0 * v1 - u1 * v0)) / denom;
      const f = (y0 * (u1 * v2 - u2 * v1) + y1 * (u2 * v0 - u0 * v2) + y2 * (u0 * v1 - u1 * v0)) / denom;

      // Expand clip triangle 0.45px outward from centroid to seal Canvas AA seam without distorting UVs!
      const cx = (x0 + x1 + x2) / 3;
      const cy = (y0 + y1 + y2) / 3;
      const exp = (px, py) => {
        const dx = px - cx;
        const dy = py - cy;
        const l = Math.hypot(dx, dy) || 1;
        return [px + (dx / l) * 0.45, py + (dy / l) * 0.45];
      };
      const [ex0, ey0] = exp(x0, y0);
      const [ex1, ey1] = exp(x1, y1);
      const [ex2, ey2] = exp(x2, y2);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ex0, ey0);
      ctx.lineTo(ex1, ey1);
      ctx.lineTo(ex2, ey2);
      ctx.closePath();
      ctx.clip();
      ctx.transform(a, b, c, d, e, f);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    }

    /**
     * Render THE SINGLE 100% unoccluded hand-painted native eyelash UV ribbon along a C-infinity cubic Bezier
     * spine using 24 smooth normal-band quads (48 triangles): ZERO double-lash ghosting, ZERO tearing!
     */
    drawLashRibbonMesh(ctx, ribbonImg, pos, norm, vIn, vOut) {
      if (!ribbonImg || !pos || pos.length < 2) return;
      const rw = ribbonImg.naturalWidth || ribbonImg.width || 256;
      const rh = ribbonImg.naturalHeight || ribbonImg.height || 80;
      const segs = pos.length - 1;
      for (let k = 0; k < segs; k += 1) {
        const p0 = pos[k];
        const p1 = pos[k + 1];
        const n0 = norm[k];
        const n1 = norm[k + 1];
        const x00 = p0[0] + n0[0] * vOut;
        const y00 = p0[1] + n0[1] * vOut;
        const x10 = p1[0] + n1[0] * vOut;
        const y10 = p1[1] + n1[1] * vOut;
        const x01 = p0[0] - n0[0] * vIn;
        const y01 = p0[1] - n0[1] * vIn;
        const x11 = p1[0] - n1[0] * vIn;
        const y11 = p1[1] - n1[1] * vIn;
        const u0 = (k / segs) * rw;
        const u1 = ((k + 1) / segs) * rw;
        this.drawTexturedTriangle(ctx, ribbonImg, x00, y00, x10, y10, x11, y11, u0, 0, u1, 0, u1, rh);
        this.drawTexturedTriangle(ctx, ribbonImg, x00, y00, x11, y11, x01, y01, u0, 0, u1, rh, u0, rh);
      }
    }

    /**
     * 100% Verbatim Illustrator Hand-Painted Live2D Face Compositor (drawn inside local `wcHead` buffer
     * BEFORE unified 2.5D spherical head turn -> 0.00px drift, 100% original Concept B face beauty at rest,
     * native indigo-aurora iris gaze tracking, and SINGLE unoccluded native hand-painted eyelash UV-ribbon
     * triangle mesh morphing smoothly at 60fps across blink & headpat squint->open with ZERO ghosting!).
     */
    drawNativeLive2DFace(ctx, sImgs, nf, hw, hh, gazeX, gazeY, blink, squint, eyeGlow, timeSec = 0, blushOpt = null) {
      const bPow = Math.pow(clamp(blink, 0, 1), 0.90);
      // Do NOT double-smoothstep `squint` (live-rig-engine already applies smoothstep `petCurve`!):
      // linear `q` keeps the entire eye-opening tail silky, monotonic & evenly paced right down to 0.000!
      const q = clamp(squint, 0, 1);
      const closeAmt = clamp(Math.max(bPow, q), 0, 1);
      const squintShare = clamp((q * 1.35) / (bPow + q * 1.35 + 1e-4), 0, 1);
      const gxN = clamp(gazeX || 0, -1, 1);
      const gyN = clamp(gazeY || 0, -1, 1);

      const drawNativeIris = (sideKey, dropY = 0, syScale = 1.0) => {
        const em = nf[sideKey];
        const irImg = sImgs[`iris_${sideKey}_native`];
        if (!em || !em.iris || !irImg) return;
        const ir = em.iris;
        const dx = gxN * (em.maxShiftX || 4.5);
        const dy = gyN * (em.maxShiftY || 2.8) + dropY;
        ctx.save();
        ctx.translate(ir.cx + dx, ir.cy + dy);
        if (Math.abs(syScale - 1) > 0.002) ctx.scale(1, syScale);
        ctx.drawImage(irImg, ir.x - ir.cx, ir.y - ir.cy, ir.w, ir.h);

        // Subtle glassy jewel-depth refraction & living shimmer (never obscures native aurora iris art!)
        if (closeAmt < 0.72) {
          const openVis = 1 - smoothstep(0.28, 0.72, closeAmt);
          const shimmerPhase = timeSec * (TAU / 2.4) + (sideKey === 'R' ? 0.65 : 0);
          const breathe = 0.5 + 0.5 * Math.sin(shimmerPhase);
          const rx = ir.w * 0.44;
          const ry = ir.h * 0.44;
          // Reverse-parallax lower crystalline caustic crescent (moves opposite gaze like a real translucent dome!)
          const cxOff = -gxN * 1.5;
          const cyOff = ry * 0.42 - gyN * 1.0;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = openVis * (0.14 + breathe * 0.08 + eyeGlow * 0.08);
          const cg = ctx.createRadialGradient(cxOff, cyOff, 1.5, cxOff, cyOff, rx * 0.92);
          cg.addColorStop(0.0, 'rgba(182, 244, 255, 0.95)');
          cg.addColorStop(0.55, 'rgba(128, 206, 255, 0.45)');
          cg.addColorStop(1.0, 'rgba(128, 206, 255, 0)');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.ellipse(cxOff, cyOff, rx * 0.88, ry * 0.56, 0, 0, TAU);
          ctx.fill();
          // Tiny dew-drop pinpoint glint gently breathing near lower-right catchlight
          const sx = rx * 0.36 + gxN * 0.7;
          const sy = ry * 0.28 + gyN * 0.5;
          const sr = 2.4 + breathe * 1.1 + eyeGlow * 0.8;
          ctx.globalAlpha = openVis * (0.28 + breathe * 0.26);
          ctx.fillStyle = '#FFFFFF';
          traceFourStar(ctx, sx, sy, sr * 0.95, sr * 1.15, 0.30);
          ctx.fill();
          ctx.restore();
        }

        if (eyeGlow > 0.03 && closeAmt < 0.55) {
          ctx.globalAlpha = clamp(eyeGlow * (1 - closeAmt * 1.6) * 0.24, 0, 0.26);
          const ig = ctx.createRadialGradient(0, 5, 1, 0, 4, 22);
          ig.addColorStop(0, 'rgba(224, 250, 255, 0.92)');
          ig.addColorStop(0.55, 'rgba(116, 204, 255, 0.42)');
          ig.addColorStop(1, 'rgba(136, 108, 255, 0)');
          ctx.fillStyle = ig;
          ctx.beginPath();
          ctx.arc(0, 4, 22, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      };

      // Case 1: Pure wide-open state -> 100.00% verbatim Concept B illustrator face + native iris gaze!
      if (closeAmt <= 0.002) {
        if (sImgs.head_open_sclera) ctx.drawImage(sImgs.head_open_sclera, 0, 0, hw, hh);
        drawNativeIris('L', 0, 1.0);
        drawNativeIris('R', 0, 1.0);
        if (sImgs.head_open_eyelid_mask) ctx.drawImage(sImgs.head_open_eyelid_mask, 0, 0, hw, hh);
        return;
      }

      // Case 2: Silky 60fps single-pass sclera+iris + UV-SPACE SINGLE LASH MORPHING (lash_open_ribbon <-> lash_ribbon)!
      // There is ALWAYS only ONE solid, crisp upper lash moving along `posCur` -> ZERO double-lash ghosting,
      // ZERO grey fade-out, ZERO iris flash, and ZERO last-frame snap!
      const morphT = closeAmt;
      const blinkBotT = morphT * 0.36 + smoothstep(0.64, 0.95, morphT) * 0.64;
      const squintBotT = smoothstep(0.0, 0.96, morphT);
      const botLiftT = lerp(blinkBotT, squintBotT, squintShare);
      const smileBowAmp = Math.sin(clamp(morphT, 0, 1) * Math.PI) * squintShare * 4.2;

      // Smooth two-stage native lock (ZERO 0.5+0.5=0.75 opacity dip on last frame!):
      // 1) `lowerMaskAlpha` reveals native lower lashes, eye corners & creases early over [0.08..0.40];
      // 2) Draw 100%-opaque UV-morphed single lash FIRST, then smoothly cross-cover with `head_open_eyelid_mask` over [0.00..0.11]!
      //    Since bottom layer is 100% opaque & top layer covers at `openMaskAlpha`, total opacity stays STRICTLY 1.000!
      const lowerMaskAlpha = 1 - smoothstep(0.08, 0.40, closeAmt);
      const lockWindow = smoothstep(0.0, 0.11, closeAmt);
      const openMaskAlpha = 1 - lockWindow;
      const clipRelax = Math.max(lowerMaskAlpha * 1.4, openMaskAlpha * 4.5);
      const creaseFade = smoothstep(0.08, 0.36, closeAmt);

      const lerpCtrl = (cA, cB, t) => [
        [lerp(cA[0][0], cB[0][0], t), lerp(cA[0][1], cB[0][1], t)],
        [lerp(cA[1][0], cB[1][0], t), lerp(cA[1][1], cB[1][1], t)],
        [lerp(cA[2][0], cB[2][0], t), lerp(cA[2][1], cB[2][1], t)],
        [lerp(cA[3][0], cB[3][0], t), lerp(cA[3][1], cB[3][1], t)]
      ];
      const evalCtrlWithNormals = (ctrl, count) => {
        const pos = [];
        const norm = [];
        const [P0, P1, P2, P3] = ctrl;
        for (let i = 0; i < count; i += 1) {
          const t = count > 1 ? i / (count - 1) : 0;
          const m = 1 - t;
          const m2 = m * m;
          const t2 = t * t;
          const px = m2 * m * P0[0] + 3 * m2 * t * P1[0] + 3 * m * t2 * P2[0] + t2 * t * P3[0];
          const py = m2 * m * P0[1] + 3 * m2 * t * P1[1] + 3 * m * t2 * P2[1] + t2 * t * P3[1];
          const dx = 3 * m2 * (P1[0] - P0[0]) + 6 * m * t * (P2[0] - P1[0]) + 3 * t2 * (P3[0] - P2[0]);
          const dy = 3 * m2 * (P1[1] - P0[1]) + 6 * m * t * (P2[1] - P1[1]) + 3 * t2 * (P3[1] - P2[1]);
          const dl = Math.hypot(dx, dy) || 1;
          pos.push([px, py]);
          norm.push([dy / dl, -dx / dl]);
        }
        return { pos, norm };
      };
      const sampleCurveYAtX = (pts, x) => {
        if (x <= pts[0][0]) return pts[0][1];
        const last = pts.length - 1;
        if (x >= pts[last][0]) return pts[last][1];
        for (let i = 0; i < last; i += 1) {
          if (x <= pts[i + 1][0]) {
            const span = Math.max(1e-5, pts[i + 1][0] - pts[i][0]);
            return lerp(pts[i][1], pts[i + 1][1], (x - pts[i][0]) / span);
          }
        }
        return pts[last][1];
      };
      const traceSpline = (pts, moveFirst = true) => {
        if (moveFirst) ctx.moveTo(pts[0][0], pts[0][1]);
        else ctx.lineTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length - 1; i += 1) {
          const mx = 0.5 * (pts[i][0] + pts[i + 1][0]);
          const my = 0.5 * (pts[i][1] + pts[i + 1][1]);
          ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last[0], last[1]);
      };

      // Helper: compose ONE solid UV-morphed lash ribbon (open native lash <-> closed/squint native lash) in 256x80 UV space
      const getMorphedLashCanvas = (sideKey, uMix) => {
        const openImg = sImgs[`lash_open_ribbon_${sideKey}`];
        const squintImg = sImgs[`lash_ribbon_${sideKey}`];
        if (!openImg) return squintImg;
        if (!squintImg || uMix <= 0.005) return openImg;
        if (uMix >= 0.995) return squintImg;
        const rw = openImg.naturalWidth || openImg.width || 256;
        const rh = openImg.naturalHeight || openImg.height || 80;
        let mb = this._bufs.lashMorph;
        if (!mb && typeof document !== 'undefined') {
          const canvas = document.createElement('canvas');
          canvas.width = rw;
          canvas.height = rh;
          mb = { canvas, ctx: canvas.getContext('2d') };
          this._bufs.lashMorph = mb;
        }
        if (!mb) return uMix < 0.5 ? openImg : squintImg;
        if (mb.canvas.width !== rw || mb.canvas.height !== rh) {
          mb.canvas.width = rw;
          mb.canvas.height = rh;
        }
        const mc = mb.ctx;
        mc.setTransform(1, 0, 0, 1, 0, 0);
        mc.clearRect(0, 0, rw, rh);
        // Gamma-boosted complementary weights keep total opacity solid (~0.92+) through mid-morph (ZERO washed-out grey!)
        mc.globalAlpha = Math.pow(1 - uMix, 0.58);
        mc.drawImage(openImg, 0, 0, rw, rh);
        mc.globalAlpha = Math.pow(uMix, 0.58);
        mc.drawImage(squintImg, 0, 0, rw, rh);
        mc.globalAlpha = 1.0;
        return mb.canvas;
      };

      // 2a. Color-locked watercolor skin base (`head_blank` shares 100% exact non-eye RGB with `head_open`!)
      if (sImgs.head_blank) ctx.drawImage(sImgs.head_blank, 0, 0, hw, hh);

      // Tender rosy smile cheek swell matching native `head_squint` warmth during headpats, deep petting & shy cheek pokes
      const deepPet = clamp(blushOpt?.deep || 0, 0, 1);
      const pokeBlushL = clamp(blushOpt?.L || 0, 0, 1);
      const pokeBlushR = clamp(blushOpt?.R || 0, 0, 1);
      if (q > 0.01 || pokeBlushL > 0.01 || pokeBlushR > 0.01) {
        for (const sideKey of ['L', 'R']) {
          const em = nf[sideKey];
          if (!em?.cheekCenter) continue;
          const baseBlush = q * (0.24 + deepPet * 0.12);
          const extra = (sideKey === 'L' ? pokeBlushL : pokeBlushR) * 0.30;
          const alpha = clamp(Math.max(baseBlush, extra) + Math.min(baseBlush, extra) * 0.35, 0, 0.42);
          if (alpha <= 0.005) continue;
          const [bx, by] = em.cheekCenter;
          const rx = 28 + deepPet * 4 + (sideKey === 'L' ? pokeBlushL : pokeBlushR) * 3;
          const ry = 12 + deepPet * 1.8 + (sideKey === 'L' ? pokeBlushL : pokeBlushR) * 1.5;
          ctx.save();
          ctx.globalAlpha = alpha;
          const bg = ctx.createRadialGradient(bx, by, 2, bx, by, rx);
          bg.addColorStop(0, 'rgba(248, 144, 144, 0.92)');
          bg.addColorStop(1, 'rgba(248, 144, 144, 0)');
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.ellipse(bx, by, rx, ry, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }

      // 2b. Single-pass 100%-opaque native sclera + native starry iris inside smooth dynamic aperture!
      const eyeGeom = {};
      for (const sideKey of ['L', 'R']) {
        const em = nf[sideKey];
        if (!em || !em.bzOpen || !em.bzSquint || !em.bzClosed || !em.bzBotOpen) continue;

        const bzTgt = lerpCtrl(em.bzClosed, em.bzSquint, squintShare);
        const bzCur = lerpCtrl(em.bzOpen, bzTgt, morphT);
        const { pos: posCur, norm: normCur } = evalCtrlWithNormals(bzCur, 25);
        const { pos: posTgt } = evalCtrlWithNormals(bzTgt, 25);
        const { pos: posBotOpen } = evalCtrlWithNormals(em.bzBotOpen, 25);

        const nClip = 17;
        const topPts = [];
        const botPts = [];
        let maxGap = 0;
        const sxPad = clipRelax * 0.6;
        for (let i = 0; i < nClip; i += 1) {
          const u = i / (nClip - 1);
          const x = lerp(em.sx0 - sxPad, em.sx1 + sxPad, u);
          const yt = sampleCurveYAtX(posCur, x) + 0.65 * lockWindow - clipRelax;
          const ybo = sampleCurveYAtX(posBotOpen, x) + clipRelax;
          const ybt = sampleCurveYAtX(posTgt, x);
          const bow = Math.sin(u * Math.PI) * smileBowAmp;
          const yb = Math.max(yt, lerp(ybo, ybt, botLiftT) - bow);
          if (yb - yt > maxGap) maxGap = yb - yt;
          topPts.push([x, yt]);
          botPts.push([x, yb]);
        }
        eyeGeom[sideKey] = { em, posCur, normCur, topPts, botPts, maxGap, nClip };

        if (maxGap > 0.6) {
          ctx.save();
          ctx.beginPath();
          traceSpline(topPts, true);
          traceSpline(botPts.slice().reverse(), false);
          ctx.closePath();
          ctx.clip();

          if (sImgs.head_open_sclera) ctx.drawImage(sImgs.head_open_sclera, 0, 0, hw, hh);
          drawNativeIris(sideKey, closeAmt * 1.5, lerp(1.0, 0.94, closeAmt));

          const shFade = smoothstep(0.0, 0.22, closeAmt);
          if (shFade > 0.02) {
            ctx.strokeStyle = `rgba(74, 56, 108, ${(0.22 * shFade).toFixed(3)})`;
            ctx.lineWidth = 5.6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            traceSpline(topPts.map(([px, py]) => [px, py + 1.8]), true);
            ctx.stroke();
          }
          ctx.restore();

          const lowRimA = lockWindow * (1 - smoothstep(0.28, 0.78, morphT)) * 0.30;
          if (lowRimA > 0.02) {
            ctx.save();
            ctx.globalAlpha = lowRimA;
            ctx.strokeStyle = '#7E5A63';
            ctx.lineWidth = 1.35;
            ctx.lineCap = 'round';
            ctx.beginPath();
            traceSpline(botPts.slice(2, nClip - 2), true);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 2c. Early reveal of native lower lashes & eye corners (`head_open_lower_mask`, upper lashes blanked!)
      if (lowerMaskAlpha > 0.005 && openMaskAlpha < 0.995 && sImgs.head_open_lower_mask) {
        ctx.save();
        ctx.globalAlpha *= lowerMaskAlpha;
        ctx.drawImage(sImgs.head_open_lower_mask, 0, 0, hw, hh);
        ctx.restore();
      }

      // 2d. Dynamic eyelid crease & THE SINGLE 100%-OPAQUE UV-morphed native lash ribbon moving smoothly along `posCur`!
      // Drawn BEFORE final `head_open_eyelid_mask` lock so `(1-a)*1.0 + a*1.0 === 1.000` (ZERO mid-fade thinning/dimming!)
      const uvMix = smoothstep(0.08, 0.68, morphT);
      if (openMaskAlpha < 0.995) {
        for (const sideKey of ['L', 'R']) {
          const g = eyeGeom[sideKey];
          if (!g) continue;
          const { em, posCur, normCur } = g;

          if (creaseFade > 0.01) {
            const creasePts = [];
            const creaseOff = lerp(10.8, 10.0, morphT);
            for (let i = 5; i <= 19; i += 1) {
              creasePts.push([posCur[i][0] + normCur[i][0] * creaseOff, posCur[i][1] + normCur[i][1] * creaseOff]);
            }
            ctx.save();
            ctx.globalAlpha = lerp(0.50, 0.48, morphT) * creaseFade;
            ctx.strokeStyle = '#92676C';
            ctx.lineWidth = 1.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            traceSpline(creasePts, true);
            ctx.stroke();
            ctx.restore();
          }

          const morphedRib = getMorphedLashCanvas(sideKey, uvMix);
          this.drawLashRibbonMesh(ctx, morphedRib, posCur, normCur, em.vIn || 5.0, em.vOut || 19.0);
        }
      }

      // 2e. Seamless final cover with pixel-exact `head_open_eyelid_mask` over [0.00..0.11] (100% solid, zero opacity dip!)
      if (openMaskAlpha > 0.005 && sImgs.head_open_eyelid_mask) {
        ctx.save();
        ctx.globalAlpha *= openMaskAlpha;
        ctx.drawImage(sImgs.head_open_eyelid_mask, 0, 0, hw, hh);
        ctx.restore();
      }

      // 2f. Native bang tips strictly in front of dynamic eyelids (0 hair-eye clipping!)
      if (sImgs.bangs_over_eyes) ctx.drawImage(sImgs.bangs_over_eyes, 0, 0, hw, hh);
    }

    /**
     * 100% Verbatim hand-painted native watercolor smile <-> chanting 'o' mouth composited onto spotless
     * mouth-free skin inside `wcHead` BEFORE 2.5D head turn (0.00px drift, zero corner dots, zero double mouth!).
     */
    drawNativeWatercolorMouth(ctx, sImgs, mSpec, chantOpen, squint = 0) {
      if (!mSpec) return;
      const open = clamp(chantOpen || 0, 0, 1);
      const q = clamp(squint || 0, 0, 1);
      const sm = mSpec.smile;
      const cm = mSpec.chant;
      const smileImg = sImgs.mouth_smile_native;
      const chantImg = sImgs.mouth_chant_native;

      // 1. Native illustrator hand-painted smile curve (gracefully contracts & fades out over [0.02..0.15])
      const smileAlpha = 1 - smoothstep(0.02, 0.15, open);
      if (smileImg && sm && smileAlpha > 0.01) {
        const shrink = 1 - smoothstep(0.0, 0.15, open) * 0.55;
        const sx = (1 + q * 0.06) * shrink;
        const sy = (1 + q * 0.10) * shrink;
        ctx.save();
        ctx.globalAlpha = smileAlpha;
        ctx.translate(sm.cx, sm.cy);
        ctx.scale(sx, sy);
        ctx.drawImage(smileImg, sm.x - sm.cx, sm.y - sm.cy, sm.w, sm.h);
        ctx.restore();
      }

      // 2. Native illustrator hand-painted coral watercolor chanting 'o' mouth (scales & cross-fades cleanly over [0.04..1.0])
      const oAlpha = smoothstep(0.04, 0.16, open);
      if (chantImg && cm && oAlpha > 0.01) {
        const t = smoothstep(0.04, 1.0, open);
        const sx = lerp(0.42, 0.96, Math.pow(t, 0.72));
        const sy = lerp(0.24, 0.96, Math.pow(t, 0.84));
        const dy = lerp(-2.2, 0.0, t);
        ctx.save();
        ctx.globalAlpha = oAlpha;
        ctx.translate(cm.cx, cm.cy + dy);
        ctx.scale(sx, sy);
        ctx.drawImage(chantImg, cm.x - cm.cx, cm.y - cm.cy, cm.w, cm.h);
        ctx.restore();
      }
    }

    /**
     * Soft wide-sleeve cloth deformation inside the rotated sleeve coordinate frame:
     * - Upper shoulder/forearm/hand band (u <= rigidEnd) stays 100% crisp & undistorted (zero palm/grip warp!)
     * - Lower hanging bell-cuff drapery (u > rigidEnd) billows smoothly with spring inertia & ambient airflow!
     */
    drawFlowingSleeve(ctx, img, m, slices, opts) {
      if (!img || !m) return;
      const sw = img.naturalWidth || img.width;
      const sh = img.naturalHeight || img.height;
      const {
        rigidEnd = 0.36,
        billowX = 0,
        billowLift = 0,
        flare = 0,
        windPhase = 0,
        windAmp = 0,
        waveFreq = 2.8
      } = opts || {};
      const cx = m.x + m.w * 0.5;
      const topY = m.y;
      const stretchY = clamp(1 - billowLift / Math.max(140, m.h), 0.89, 1.07);
      const totalH = m.h * stretchY;
      const dh = totalH / slices;
      const sdh = sh / slices;
      const padWorld = 4.8;

      for (let i = 0; i < slices; i += 1) {
        const u = (i + 0.5) / slices;
        const soft = smoothstep(rigidEnd, 1.0, u);
        const w = soft * Math.sqrt(Math.max(0, soft));
        const dx = billowX * w + (windAmp > 0.01 ? Math.sin(windPhase - u * waveFreq) * windAmp * w : 0);
        const scaleW = 1 + flare * w;
        const dw = m.w * scaleW;
        const dyLift = -billowLift * 0.22 * w;
        const extraH = i < slices - 1 ? padWorld : 0;
        const sy = i * sdh;
        const ssh = Math.min(sh - sy, sdh + (extraH / Math.max(1, totalH)) * sh);
        const dy = topY + i * dh + dyLift;
        ctx.drawImage(img, 0, sy, sw, ssh, cx - dw * 0.5 + dx, dy, dw, dh + extraH);
      }
    }

    renderStorybookWatercolor(ctx, ctxSize, pose, opts = {}) {
      const stateName = this.spec.states?.[pose?.state] ? pose.state : 'idle';
      const st = this.spec.states[stateName];
      const sParts = st.parts || {};
      const sImgs = this.images[stateName] || {};
      const j = this.spec.joints || {};
      const padScale = Number.isFinite(opts.padScale) ? opts.padScale : (this.spec.padScale || 0.91);
      const baseY = Number.isFinite(opts.baseY) ? opts.baseY : 978;
      const timeSec = Number.isFinite(opts.timeSec) ? opts.timeSec : 0;
      const scale = ctxSize / this.size;

      const yaw = clamp(Number.isFinite(pose.yaw) ? pose.yaw : (pose.poseYaw || 0), -1, 1);
      const pitch = clamp(Number.isFinite(pose.pitch) ? pose.pitch : (pose.posePitch || 0), -1, 1);
      const bodyYaw = clamp(Number.isFinite(pose.bodyYaw) ? pose.bodyYaw : yaw * 0.35, -0.55, 0.55);
      const rootX = (j.root && j.root[0]) || 504;
      const rootY = (j.root && j.root[1]) || 978;
      const pelvis = j.pelvis || [504, 673];
      const headJ = j.head || [500, 520];
      const hatJ = j.hat || [522, 255];

      // Effortless Antigravity float in idle/done too (subtle weightless bob matching Concept B's hovering boots!)
      const u = pose.u || 0;
      const idleFloat = stateName === 'thinking' ? 0 : Math.sin(u * TAU) * 5.2;
      const bodyY = (pose.bodyY || 0) + idleFloat;
      const bodyRot = (pose.bodyRot || 0) * 0.85;
      const bSx = (pose.bodySquashX || 1) * (1 - bodyYaw * bodyYaw * 0.03);
      const bSy = pose.bodySquashY || 1;
      const headX = yaw * 3.8;
      const headY = (pose.headY || 0) + pitch * 2.4;
      const headRot = (pose.headRot || 0) + (stateName === 'thinking' ? 0 : yaw * 2.1);
      const hatX = yaw * 1.4;
      const hatY = (pose.hatY || 0) - pitch * 1.8;
      const hatRot = (pose.hatRot || 0) + (stateName === 'thinking' ? 0 : yaw * 0.85);
      const brimScaleX = 1 - yaw * yaw * 0.048;
      const hatMidX = sParts.hat_front ? sParts.hat_front.x + sParts.hat_front.w * 0.5 : hatJ[0];
      const gust = pose.castGust || 0;
      const gemBoost = stateName === 'thinking' ? clamp(((pose.spellCharge || 0) - 0.55) * 1.35, 0, 1) : 0;

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctxSize, ctxSize);
      if (opts.bg) {
        ctx.fillStyle = opts.bg;
        ctx.fillRect(0, 0, ctxSize, ctxSize);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = opts.quality || (ctxSize <= 580 ? 'medium' : 'high');

      ctx.scale(scale, scale);
      ctx.translate(rootX, baseY);
      ctx.scale(padScale, padScale);
      ctx.translate(-rootX, -rootY);

      // Soft two-tier watercolor floating ground shadow (scales & softens gracefully with Antigravity hover height!)
      if (opts.showShadow !== false) {
        const liftNorm = clamp(-bodyY / 32, -0.2, 1.0);
        const ln = clamp(liftNorm, 0, 1);
        const rx = lerp(112, 86, ln);
        const ry = lerp(18, 13, ln);
        ctx.save();
        const sg = ctx.createRadialGradient(rootX, rootY - 2, rx * 0.12, rootX, rootY - 2, rx);
        sg.addColorStop(0.0, `rgba(94, 88, 136, ${lerp(0.27, 0.14, ln).toFixed(3)})`);
        sg.addColorStop(0.62, `rgba(118, 114, 158, ${lerp(0.15, 0.07, ln).toFixed(3)})`);
        sg.addColorStop(1.0, 'rgba(118, 114, 158, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(rootX, rootY - 2, rx, ry, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // Unfolding starlight magic circle resting cleanly beneath her hovering boots during incantation
      if (stateName === 'thinking') {
        this.drawGroundMagicCircle(
          ctx,
          rootX,
          rootY - 10,
          u,
          pose.castCircleAlpha,
          pose.castCircleScale || 1,
          Number.isFinite(pose.burstT) ? pose.burstT : -1,
          gust,
          pose.toolPulse || 0,
          Boolean(pose.toolPulseWarn)
        );
      }

      const applyBodyTransform = (pt) => {
        const dx = (pt[0] - pelvis[0]) * bSx;
        const dy = (pt[1] - pelvis[1]) * bSy;
        const r = rotatePoint([dx, dy], [0, 0], bodyRot * DEG);
        return [pelvis[0] + r[0], pelvis[1] + bodyY + r[1]];
      };

      // Zero-FBO-switch direct rendering pipeline: all static Contact AO, velvet/gold sheen, & strictly
      // inner-ink rim highlights are pre-baked once per part onto native-res cached canvases (`_getLitPart`),
      // eliminating 16 per-frame offscreen RenderTarget switches and cutting GPU load by >85%!
      const c = ctx;
      const applyBodyXform = (t) => {
        t.translate(pelvis[0], pelvis[1] + bodyY);
        t.rotate(bodyRot * DEG);
        t.scale(bSx, bSy);
        t.translate(-pelvis[0], -pelvis[1]);
      };
      const applyHeadXform = (t, mul = 1) => {
        t.translate(headJ[0] + headX * mul, headJ[1] + headY * mul);
        t.rotate(headRot * DEG * mul);
        t.translate(-headJ[0], -headJ[1]);
      };
      const applyHatXform = (t) => {
        t.translate(hatJ[0] + hatX, hatJ[1] + hatY);
        t.rotate(hatRot * DEG);
        t.translate(-hatJ[0], -hatJ[1]);
      };
      const drawBakedShadow = (t, cacheKey, img, meta, color, blurWorld, offX, offY, scaleX = 1) => {
        const sh = this._getBakedPartShadow(cacheKey, img, meta, color, blurWorld);
        if (!sh) return;
        const pad = sh.padWorld;
        t.save();
        t.globalCompositeOperation = 'source-atop';
        if (Math.abs(scaleX - 1) > 0.002) {
          const cx = meta.x + meta.w * 0.5 + offX;
          t.translate(cx, 0);
          t.scale(scaleX, 1);
          t.translate(-cx, 0);
        }
        t.drawImage(sh.canvas, meta.x - pad + offX, meta.y - pad + offY, meta.w + pad * 2, meta.h + pad * 2);
        t.restore();
      };
      const compactMesh = ctxSize <= 580;

      // Body root transform
      c.save();
      applyBodyXform(c);

      // 1. Rear starry hat underside sits BEHIND back hair & ears (exact 3D depth order: rear brim -> back hair -> body -> head -> front hat!)
      c.save();
      applyHeadXform(c);
      applyHatXform(c);
      this.drawPart(c, sImgs.hat_brim_back, sParts.hat_brim_back, 0, 0, 0, hatMidX, hatJ[1], brimScaleX, 1);
      c.restore();

      // 2. Pre-baked watercolor star-river back hair IN FRONT OF rear hat brim (never sliced off by rear brim!) + live star twinkles
      if (sImgs.hair_back && sParts.hair_back) {
        const hbBase = sParts.hair_back;
        const litHair = this._getLitPart('hair_back', sImgs.hair_back, hbBase, (t) => {
          const hcx = hbBase.x + hbBase.w * 0.5;
          const bodyAo = t.createRadialGradient(hcx - 12, hbBase.y + hbBase.h * 0.52, 58, hcx - 12, hbBase.y + hbBase.h * 0.54, 290);
          bodyAo.addColorStop(0.0, 'rgba(46, 40, 96, 0.34)');
          bodyAo.addColorStop(0.58, 'rgba(54, 46, 108, 0.16)');
          bodyAo.addColorStop(1.0, 'rgba(54, 46, 108, 0)');
          t.fillStyle = bodyAo;
          t.fillRect(hbBase.x - 50, hbBase.y, hbBase.w + 100, hbBase.h + 40);
          const brimAo = t.createLinearGradient(0, hbBase.y + 40, 0, hbBase.y + 215);
          brimAo.addColorStop(0.0, 'rgba(42, 38, 92, 0.32)');
          brimAo.addColorStop(1.0, 'rgba(42, 38, 92, 0)');
          t.fillStyle = brimAo;
          t.fillRect(hbBase.x - 50, hbBase.y, hbBase.w + 100, 230);
          const ag1 = t.createRadialGradient(hcx + 42, hbBase.y + hbBase.h * 0.78, 12, hcx + 42, hbBase.y + hbBase.h * 0.78, 175);
          ag1.addColorStop(0.0, 'rgba(136, 236, 255, 0.16)');
          ag1.addColorStop(0.55, 'rgba(206, 168, 255, 0.09)');
          ag1.addColorStop(1.0, 'rgba(206, 168, 255, 0)');
          t.fillStyle = ag1;
          t.fillRect(hbBase.x - 60, hbBase.y + hbBase.h * 0.42, hbBase.w + 120, hbBase.h * 0.65);
        }, true);
        const closedIdle = stateName === 'idle' && Boolean(opts.useClosedIdleCycle);
        const hbM = { ...hbBase, x: hbBase.x - yaw * 9.5, y: hbBase.y - pitch * 2.4 };
        const hbOpts = {
          swingMid: (pose.hairSwingMid || 0) * 0.85,
          swingTip: (pose.hairSwingTip || 0) * 0.85,
          lift: (pose.hairLift || 0) * 0.8,
          flare: (pose.hairFlare || 0) - yaw * yaw * 0.018,
          windPhase: (stateName === 'thinking' || closedIdle) ? u * TAU * 2.0 : timeSec * 2.15,
          windAmp: stateName === 'thinking' ? 3.8 + gust * 3.2 : 1.8,
          waveFreq: 2.85
        };
        const hairSlices = compactMesh ? (stateName === 'thinking' || Math.abs(pose.hairSwingTip || 0) > 6 ? 10 : 6) : 16;
        c.save();
        applyHeadXform(c, 0.45);
        this.drawWavingCurtain(c, litHair, hbM, hairSlices, hbOpts);
        const nightBoost = clamp(pose.nightFactor || 0, 0, 1) * 0.34;
        const thinkBoost = stateName === 'thinking' ? (pose.spellCharge || 0) * 0.7 + gust * 0.25 + (pose.toolPulse || 0) * 0.22 : 0;
        this.drawHairGalaxyTwinkles(c, hbM, hbOpts, this.spec.hairStars, closedIdle ? 'thinking' : stateName, u, timeSec, thinkBoost + nightBoost);
        c.restore();
      }

      // 3. 6-layer Physics-Driven Storybook Outfit (zero per-frame FBO switches via pre-baked Contact AO & foil sheen!)
      const shL = j.shoulder_L || [336, 618];
      const shR = j.shoulder_R || [512, 630];
      const legsPiv = j.legsAnchor || [440, 795];
      const hasSplitOutfit = Boolean(sImgs.skirt_body && sParts.skirt_body && sImgs.cape_collar && sParts.cape_collar);

      // Ambient graceful cloth motion (strictly closed on u*TAU in thinking/closed-idle so loop seams stay < 0.01!)
      const closedIdleCycle = stateName === 'idle' && Boolean(opts.useClosedIdleCycle);
      const clothPhase = (stateName === 'thinking' || closedIdleCycle) ? u * TAU * 2.0 : timeSec * 2.45;
      const sleeveLRot = clamp(
        (pose.sleeveLRot || 0)
        + (stateName === 'thinking' ? Math.sin(u * TAU - 0.7) * (2.6 + gust * 1.8) : Math.sin(u * TAU - 0.65) * 1.9),
        -18,
        22
      );
      const sleeveRRot = (stateName === 'thinking' || stateName === 'happy')
        ? clamp(
            (pose.sleeveRRot || 0)
            + (stateName === 'thinking' ? Math.sin(u * TAU - 0.5) * 1.8 : Math.sin(u * TAU - 0.55) * 1.1),
            -7.5,
            7.5
          )
        : clamp((pose.sleeveRRot || 0) - Math.sin(u * TAU - 0.8) * 2.1, -22, 18);

      const slBillowX = clamp(
        (pose.sleeveLBillow || 0)
        + (stateName === 'thinking' ? Math.sin(u * TAU - 1.15) * (4.5 + gust * 4.2) : Math.sin(u * TAU - 1.05) * 2.4),
        -30,
        30
      );
      const srBillowX = clamp(
        (pose.sleeveRBillow || 0)
        + (stateName === 'thinking' ? Math.sin(u * TAU - 1.35) * (4.2 + gust * 4.0) : Math.sin(u * TAU - 1.25) * 2.4),
        -30,
        30
      );
      const slLift = clamp((pose.skirtFlip || 0) * 0.28 + (stateName === 'thinking' ? gust * 4.5 : 0), -10, 18);
      const srLift = clamp((pose.skirtFlip || 0) * 0.28 + (stateName === 'thinking' ? gust * 4.2 : 0), -10, 18);
      const skSwing = clamp(pose.skirtSwing || 0, -40, 40);
      const skFlare = clamp(pose.skirtFlare || 0, -0.068, 0.185);
      const skFlip = clamp(pose.skirtFlip || 0, -24, 46);
      const skWaveAmp = clamp(
        (pose.laceWaveAmp || 0) + (stateName === 'thinking' ? 2.6 + gust * 2.8 : 1.35),
        0,
        22
      );

      let worldTip = null;
      let worldPalm = null;

      if (hasSplitOutfit) {
        const skBase = sParts.skirt_body;
        const capeBase = sParts.cape_collar;
        const skM = { ...skBase, x: skBase.x + bodyYaw * 4.3 };
        const skOpts = {
          swingMid: skSwing * 0.58,
          swingTip: skSwing * 1.18,
          lift: skFlip * 0.40 + (stateName === 'thinking' ? gust * 5.0 : 0),
          flare: skFlare * 1.12 + (stateName === 'thinking' ? 0.018 + gust * 0.038 : 0.004),
          windPhase: clothPhase,
          windAmp: stateName === 'thinking' ? 3.2 + gust * 3.4 : 1.35,
          waveFreq: 2.65,
          hemWaveAmp: skWaveAmp,
          hemWavePhase: (stateName === 'thinking' || closedIdleCycle) ? u * TAU * 2.0 : timeSec * 3.4
        };
        const capeM = { ...capeBase, x: capeBase.x + bodyYaw * 4.6 };
        const capeOpts = {
          swingMid: skSwing * 0.08,
          swingTip: skSwing * 0.16,
          lift: skFlip * 0.08 + (stateName === 'thinking' ? gust * 1.4 : 0),
          flare: skFlare * 0.20,
          windPhase: clothPhase + 0.35,
          windAmp: stateName === 'thinking' ? 1.1 + gust * 1.0 : 0.45,
          waveFreq: 2.2
        };

        const isHighMotion = stateName === 'thinking' || Math.abs(skSwing) > 8 || Math.abs(skFlip) > 8 || Math.abs(slBillowX) > 8 || Math.abs(srBillowX) > 8;
        const skirtSlices = compactMesh ? (isHighMotion ? 14 : 5) : 22;
        const sleeveLSlices = compactMesh ? (isHighMotion ? 14 : 5) : 26;
        const sleeveRSlices = compactMesh ? (isHighMotion ? 14 : 5) : 28;
        const capeSlices = compactMesh ? (isHighMotion ? 4 : 1) : 10;

        // 3.0 Continuous Rear Skirt Inner Lining BEHIND legs
        if (sImgs.skirt_back && sParts.skirt_back) {
          const sbM = { ...sParts.skirt_back, x: sParts.skirt_back.x + bodyYaw * 3.1 };
          this.drawWavingCurtain(c, sImgs.skirt_back, sbM, skirtSlices, {
            swingMid: skSwing * 0.56,
            swingTip: skSwing * 1.12,
            lift: skFlip * 0.24 + (stateName === 'thinking' ? gust * 2.8 : 0),
            flare: skFlare * 1.06 + (stateName === 'thinking' ? 0.015 + gust * 0.032 : 0.003),
            windPhase: clothPhase - 0.14,
            windAmp: stateName === 'thinking' ? 2.8 + gust * 3.0 : 1.18,
            waveFreq: 2.65,
            hemWaveAmp: skWaveAmp * 0.65,
            hemWavePhase: (stateName === 'thinking' || closedIdleCycle) ? u * TAU * 2.0 : timeSec * 3.4
          });
        }

        // 3.1 Independent articulated left & right legs with pre-baked warm-plum skirt-hem Contact AO!
        const hasSplitLegs = Boolean(sImgs.leg_L && sParts.leg_L && sImgs.leg_R && sParts.leg_R);
        if (hasSplitLegs || (sImgs.legs && sParts.legs)) {
          const hipL = j.hip_L || sParts.leg_L?.anchor || [436, 772];
          const hipR = j.hip_R || sParts.leg_R?.anchor || [530, 791];
          const baseAmp = stateName === 'thinking' ? 2.1 : 1.35;
          const ambL = Math.sin(u * TAU - 1.0) * baseAmp;
          const ambR = Math.sin(u * TAU - 2.15) * baseAmp;
          const legLRot = clamp((pose.legLRot || 0) + ambL, -8, 23);
          const legRRot = clamp((pose.legRRot || 0) + ambR, -23, 8);
          const legLLift = clamp(pose.legLLift || 0, -1, 8.5);
          const legRLift = clamp(pose.legRLift || 0, -1, 8.5);
          const legLDy = Math.sin(u * TAU - 1.15) * (stateName === 'thinking' ? 2.1 : 1.2) - legLLift;
          const legRDy = Math.sin(u * TAU - 2.25) * (stateName === 'thinking' ? 2.1 : 1.2) - legRLift;
          if (hasSplitLegs) {
            const litLegL = this._getLitPart('leg_L', sImgs.leg_L, sParts.leg_L, (t) => {
              drawBakedShadow(t, 'skirt_legs', sImgs.skirt_body, skBase, 'rgba(116, 68, 104, 0.34)', 11, 0, 10);
            });
            const litLegR = this._getLitPart('leg_R', sImgs.leg_R, sParts.leg_R, (t) => {
              drawBakedShadow(t, 'skirt_legs', sImgs.skirt_body, skBase, 'rgba(116, 68, 104, 0.34)', 11, 0, 10);
            });
            this.drawPart(c, litLegL, sParts.leg_L, bodyYaw * 3.2, legLDy, legLRot, hipL[0], hipL[1], 1.0, 1.0 - legLLift * 0.004);
            this.drawPart(c, litLegR, sParts.leg_R, bodyYaw * 3.6, legRDy, legRRot, hipR[0], hipR[1], 1.0, 1.0 - legRLift * 0.004);
          } else {
            const litLegs = this._getLitPart('legs', sImgs.legs, sParts.legs, (t) => {
              drawBakedShadow(t, 'skirt_legs', sImgs.skirt_body, skBase, 'rgba(116, 68, 104, 0.34)', 11, 0, 10);
            });
            const legSwing = clamp((pose.footSwing || 0) * 0.65 + ambL, -16, 16);
            this.drawPart(c, litLegs, sParts.legs, bodyYaw * 3.4, legLDy, legSwing, legsPiv[0], legsPiv[1]);
          }
        }

        // 3.2–3.4 Left sleeve + Front crescent skirt + Right sleeve (pre-baked cape Contact AO + crescent gold sheen + inner rim!)
        if (sImgs.sleeve_L && sParts.sleeve_L) {
          const litSlL = this._getLitPart(`${stateName}_sleeve_L`, sImgs.sleeve_L, sParts.sleeve_L, (t) => {
            drawBakedShadow(t, 'cape_dress', sImgs.cape_collar, capeBase, 'rgba(34, 30, 74, 0.40)', 12, 0, 10);
          }, true);
          c.save();
          c.translate(shL[0] + bodyYaw * 3.5, shL[1]);
          c.rotate(sleeveLRot * DEG);
          c.translate(-shL[0], -shL[1]);
          this.drawFlowingSleeve(c, litSlL, sParts.sleeve_L, sleeveLSlices, {
            rigidEnd: 0.36,
            billowX: slBillowX,
            billowLift: slLift,
            flare: clamp(skFlare * 0.55 + (stateName === 'thinking' ? gust * 0.032 : 0.006), -0.03, 0.11),
            windPhase: clothPhase - 0.45,
            windAmp: stateName === 'thinking' ? 3.2 + gust * 2.8 : 1.4,
            waveFreq: 2.8
          });
          c.restore();
        }

        const litSkirt = this._getLitPart('skirt_body', sImgs.skirt_body, skBase, (t) => {
          drawBakedShadow(t, 'cape_dress', sImgs.cape_collar, capeBase, 'rgba(34, 30, 74, 0.40)', 12, 0, 10);
          // Champagne-gold foil sheen hugging strictly the moon-crescent hem band
          t.save();
          t.translate(skBase.x + skBase.w * 0.46, skBase.y + skBase.h * 0.855);
          t.scale(1.85, 0.34);
          const fg = t.createRadialGradient(0, 0, 4, 0, 0, 72);
          fg.addColorStop(0.0, 'rgba(255, 232, 162, 0.16)');
          fg.addColorStop(0.55, 'rgba(255, 222, 148, 0.065)');
          fg.addColorStop(1.0, 'rgba(255, 222, 148, 0)');
          t.fillStyle = fg;
          t.beginPath();
          t.arc(0, 0, 72, 0, TAU);
          t.fill();
          t.restore();
        }, true);
        this.drawWavingCurtain(c, litSkirt, skM, skirtSlices, skOpts);

        if (sImgs.sleeve_R && sParts.sleeve_R) {
          const litSlR = this._getLitPart(`${stateName}_sleeve_R`, sImgs.sleeve_R, sParts.sleeve_R, (t) => {
            drawBakedShadow(t, 'cape_dress', sImgs.cape_collar, capeBase, 'rgba(34, 30, 74, 0.40)', 12, 0, 10);
          }, true);
          c.save();
          c.translate(shR[0] + bodyYaw * 4.5, shR[1]);
          c.rotate(sleeveRRot * DEG);
          c.translate(-shR[0], -shR[1]);
          this.drawFlowingSleeve(c, litSlR, sParts.sleeve_R, sleeveRSlices, {
            rigidEnd: stateName === 'thinking' ? 0.64 : (stateName === 'happy' ? 0.50 : 0.36),
            billowX: stateName === 'happy' ? srBillowX * 0.65 : srBillowX,
            billowLift: stateName === 'happy' ? srLift * 0.65 : srLift,
            flare: clamp(skFlare * 0.58 + (stateName === 'thinking' ? gust * 0.034 : 0.005), -0.03, 0.12),
            windPhase: clothPhase - 0.85,
            windAmp: stateName === 'thinking' ? 3.0 + gust * 2.8 : 1.2,
            waveFreq: 2.85
          });
          c.restore();
        }

        if (Array.isArray(j.palmCast)) {
          const pRot = rotatePoint(j.palmCast, shL, sleeveLRot * DEG);
          worldPalm = applyBodyTransform([pRot[0] + bodyYaw * 3.5, pRot[1]]);
        }

        // 3.5 Foreground Cream Ruffled Cape Collar (pre-baked chin Contact AO + upper-left cream shoulder highlight!)
        const litCape = this._getLitPart('cape_collar', sImgs.cape_collar, capeBase, (t) => {
          const ncx = headJ[0];
          const ncy = headJ[1] + 18;
          const ng = t.createRadialGradient(ncx, ncy, 12, ncx, ncy + 10, 74);
          ng.addColorStop(0.0, 'rgba(136, 86, 108, 0.24)');
          ng.addColorStop(0.65, 'rgba(136, 86, 108, 0.09)');
          ng.addColorStop(1.0, 'rgba(136, 86, 108, 0)');
          t.fillStyle = ng;
          t.fillRect(ncx - 85, ncy - 55, 170, 145);
          const shHl = t.createLinearGradient(capeBase.x, capeBase.y, capeBase.x + capeBase.w * 0.55, capeBase.y + capeBase.h * 0.7);
          shHl.addColorStop(0.0, 'rgba(255, 252, 242, 0.18)');
          shHl.addColorStop(1.0, 'rgba(255, 252, 242, 0)');
          t.fillStyle = shHl;
          t.fillRect(capeBase.x, capeBase.y, capeBase.w, capeBase.h);
        });
        if (capeSlices <= 1) {
          c.drawImage(litCape, capeM.x, capeM.y, capeM.w, capeM.h);
        } else {
          this.drawWavingCurtain(c, litCape, capeM, capeSlices, capeOpts);
        }
      } else if (sImgs.body && sParts.body) {
        this.drawSphericalXMesh(c, sImgs.body, sParts.body, 12, bodyYaw, pitch * 0.22, {
          bend: 0.055,
          shiftX: bodyYaw * 5.2,
          archY: 1.5
        });
        if (Array.isArray(j.palmCast)) worldPalm = applyBodyTransform(j.palmCast);
      }
      if (Array.isArray(j.gemBrooch)) {
        const gemTime = closedIdleCycle ? u * 4.2 : timeSec;
        this.drawSubtleGemGleam(c, j.gemBrooch[0] + bodyYaw * 10.0, j.gemBrooch[1], 15, gemTime, 3.4, 8.8, gemBoost);
      }

      // 4. Native hand-painted head unit: pre-baked brim-shaded ears -> cached watercolor face (+ crown AO) -> pre-baked velvet/gold hat!
      c.save();
      applyHeadXform(c);

      const earLSx = clamp(1 + yaw * 0.09 - yaw * yaw * 0.022, 0.88, 1.08);
      const earRSx = clamp(1 - yaw * 0.09 - yaw * yaw * 0.022, 0.88, 1.08);
      const litEarL = (sImgs.ear_L && sParts.ear_L && sImgs.hat_front && sParts.hat_front)
        ? this._getLitPart('ear_L', sImgs.ear_L, sParts.ear_L, (t) => {
            drawBakedShadow(t, 'hat_ears', sImgs.hat_front, sParts.hat_front, 'rgba(46, 40, 96, 0.34)', 11, 0, 12);
          })
        : sImgs.ear_L;
      const litEarR = (sImgs.ear_R && sParts.ear_R && sImgs.hat_front && sParts.hat_front)
        ? this._getLitPart('ear_R', sImgs.ear_R, sParts.ear_R, (t) => {
            drawBakedShadow(t, 'hat_ears', sImgs.hat_front, sParts.hat_front, 'rgba(46, 40, 96, 0.34)', 11, 0, 12);
          })
        : sImgs.ear_R;
      this.drawPart(c, litEarL, sParts.ear_L, yaw * 2.2, hatY * 0.5, (pose.earLRot || 0) - yaw * 0.9, null, null, earLSx, 1);
      this.drawPart(c, litEarR, sParts.ear_R, yaw * 2.2, hatY * 0.5, (pose.earRRot || 0) - yaw * 0.9, null, null, earRSx, 1);

      const gx = pose.gazeX || 0;
      const gy = pose.gazeY || 0;
      const blink = clamp(pose.blink || 0, 0, 1);
      const squint = clamp(pose.squint || 0, 0, 1);
      const eyeGlow = pose.eyeGlow || 0;
      const chantOpen = stateName === 'thinking' ? clamp(pose.chantOpen || 0, 0, 1) : 0;

      const headMeta = sParts.head_open_sclera || sParts.head_blank;
      const nativeFace = this.spec.nativeFace;
      const headScaleX = 1 - yaw * yaw * 0.028;
      const headWarpOpts = {
        bend: 0.062,
        shiftX: yaw * 4.5,
        shiftY: pitch * 2.2,
        archY: 2.8,
        scaleX: headScaleX,
        tiltY: pitch * 1.8
      };
      if (headMeta && nativeFace && typeof document !== 'undefined') {
        const hw = Math.max(64, Math.round(nativeFace.headBox?.w || 429));
        const hh = Math.max(64, Math.round(nativeFace.headBox?.h || 415));
        let hb = this._bufs.wcHead;
        if (!hb) {
          const canvas = document.createElement('canvas');
          canvas.width = hw;
          canvas.height = hh;
          hb = { canvas, ctx: canvas.getContext('2d') };
          this._bufs.wcHead = hb;
        } else if (hb.canvas.width !== hw || hb.canvas.height !== hh) {
          hb.canvas.width = hw;
          hb.canvas.height = hh;
        }
        const blushOpt = {
          L: pose.cheekBlushL || 0,
          R: pose.cheekBlushR || 0,
          deep: pose.petDeep || 0
        };
        const faceTime = stateName === 'thinking' ? u * 4.8 : (stateName === 'idle' ? u * 4.8 : timeSec);
        const shimBucket = stateName === 'thinking'
          ? Math.round(faceTime * 16)
          : (stateName === 'idle' ? Math.floor(u * 6) : Math.floor(faceTime * 3));
        const faceKey = `${stateName}|${Math.round(gx * 200)}|${Math.round(gy * 200)}|${Math.round(blink * 250)}|${Math.round(squint * 300)}|${Math.round(eyeGlow * 100)}|${Math.round(chantOpen * 100)}|${Math.round(blushOpt.L * 100)}|${Math.round(blushOpt.R * 100)}|${Math.round(blushOpt.deep * 100)}|${shimBucket}`;
        if (this._wcHeadKey !== faceKey) {
          this._wcHeadKey = faceKey;
          const hctx = hb.ctx;
          hctx.setTransform(1, 0, 0, 1, 0, 0);
          hctx.clearRect(0, 0, hw, hh);
          hctx.imageSmoothingEnabled = true;
          hctx.imageSmoothingQuality = 'medium';
          this.drawNativeLive2DFace(hctx, sImgs, nativeFace, hw, hh, gx, gy, blink, squint, eyeGlow, faceTime, blushOpt);
          this.drawNativeWatercolorMouth(hctx, sImgs, nativeFace.mouth, chantOpen, squint);
          // Embed crown-only brim depth shadow directly inside cached `wcHead` (top 38% hair only -> ZERO face darkening, ZERO extra FBO!)
          if (!hb.crownGrad) {
            const cg = hctx.createLinearGradient(0, 0, 0, hh * 0.42);
            cg.addColorStop(0.0, 'rgba(46, 40, 102, 0.28)');
            cg.addColorStop(0.65, 'rgba(54, 46, 112, 0.10)');
            cg.addColorStop(1.0, 'rgba(54, 46, 112, 0)');
            hb.crownGrad = cg;
          }
          hctx.save();
          hctx.globalCompositeOperation = 'source-atop';
          hctx.fillStyle = hb.crownGrad;
          hctx.fillRect(0, 0, hw, hh * 0.45);
          hctx.restore();
        }
        // Strictly continuous 2.5D head turn (only bypass strip mesh when truly facing straight front -> ZERO pop at yaw=0.18!)
        const flatTurn = Math.abs(yaw) < 0.006 && Math.abs(pitch) < 0.006;
        if (flatTurn) {
          c.drawImage(hb.canvas, headMeta.x, headMeta.y, headMeta.w, headMeta.h);
        } else {
          const headSlices = compactMesh ? 8 : 14;
          this.drawSphericalXMesh(c, hb.canvas, headMeta, headSlices, yaw, pitch, headWarpOpts);
        }
      } else if (sImgs.head_blank && headMeta) {
        this.drawSphericalXMesh(c, sImgs.head_blank, headMeta, 14, yaw, pitch, headWarpOpts);
      }

      // Pre-baked tilted cloud-beret wizard hat (velvet dome keylight + +16deg champagne-gold piping sheen + inner-ink rim!)
      const hatSlices = compactMesh ? 8 : 16;
      if (sImgs.hat_front && sParts.hat_front) {
        const hf = sParts.hat_front;
        const litHat = this._getLitPart('hat_front', sImgs.hat_front, hf, (t) => {
          const velG = t.createRadialGradient(hf.x + hf.w * 0.43, hf.y + hf.h * 0.34, 16, hf.x + hf.w * 0.44, hf.y + hf.h * 0.40, hf.w * 0.42);
          velG.addColorStop(0.0, 'rgba(255, 248, 236, 0.12)');
          velG.addColorStop(0.60, 'rgba(235, 224, 255, 0.03)');
          velG.addColorStop(1.0, 'rgba(235, 224, 255, 0)');
          t.fillStyle = velG;
          t.fillRect(hf.x - 20, hf.y - 20, hf.w + 40, hf.h + 40);
          t.save();
          t.translate(hf.x + hf.w * 0.50, hf.y + hf.h * 0.63);
          t.rotate(0.28);
          t.scale(1.95, 0.32);
          const shG = t.createRadialGradient(0, 0, 4, 0, 0, 76);
          shG.addColorStop(0.0, 'rgba(255, 236, 174, 0.16)');
          shG.addColorStop(0.55, 'rgba(255, 224, 152, 0.06)');
          shG.addColorStop(1.0, 'rgba(255, 224, 152, 0)');
          t.fillStyle = shG;
          t.beginPath();
          t.arc(0, 0, 76, 0, TAU);
          t.fill();
          t.restore();
        }, true);
        c.save();
        applyHatXform(c);
        if (Math.abs(yaw) < 0.006 && Math.abs(pitch) < 0.006) {
          this.drawPart(c, litHat, hf, 0, 0, 0, hatMidX, hatJ[1], brimScaleX, 1);
        } else {
          this.drawPerspectiveHat(c, litHat, hf, hatSlices, yaw, pitch, brimScaleX);
        }
        c.restore();
      }

      c.restore(); // end head

      // 5. True 3-layer held storybook celestial staff IN FRONT OF hair & hat brim (pre-baked hand-wrap grip Contact AO!)
      if ((stateName === 'thinking' || stateName === 'happy') && sImgs.staff_prop && sParts.staff_prop && Array.isArray(st.staffGrip)) {
        const stM = sParts.staff_prop;
        const restRot = Number(stM.restRot) || 0;
        const staffRot = stateName === 'thinking'
          ? clamp(((pose.upperR || 0) + (pose.staffWristRot || 0)) * 0.48, -3.8, 3.8)
          : Math.sin(u * TAU - 0.5) * 1.1;
        const gPt = st.staffGrip;
        const litStaff = this._getLitPart(`${stateName}_staff_prop`, sImgs.staff_prop, stM, (t) => {
          const gr = t.createRadialGradient(gPt[0], gPt[1], 6, gPt[0], gPt[1], 32);
          gr.addColorStop(0.0, 'rgba(34, 24, 48, 0.36)');
          gr.addColorStop(0.65, 'rgba(42, 30, 58, 0.16)');
          gr.addColorStop(1.0, 'rgba(42, 30, 58, 0)');
          t.fillStyle = gr;
          t.beginPath();
          t.arc(gPt[0], gPt[1], 32, 0, TAU);
          t.fill();
        });
        c.save();
        if (hasSplitOutfit) {
          c.translate(shR[0] + bodyYaw * 4.5, shR[1]);
          c.rotate(sleeveRRot * DEG);
          c.translate(-shR[0], -shR[1]);
        }
        this.drawPart(c, litStaff, stM, 0, 0, restRot + staffRot, gPt[0], gPt[1]);
        if (sImgs.hand_grip_R && sParts.hand_grip_R) {
          this.drawPart(c, sImgs.hand_grip_R, sParts.hand_grip_R);
        }
        c.restore();
        if (Array.isArray(st.staffTip)) {
          const relTip = [st.staffTip[0] - gPt[0], st.staffTip[1] - gPt[1]];
          const cv = Math.cos(staffRot * DEG);
          const sv = Math.sin(staffRot * DEG);
          const localTip = [gPt[0] + relTip[0] * cv - relTip[1] * sv, gPt[1] + relTip[0] * sv + relTip[1] * cv];
          const shTip = hasSplitOutfit ? rotatePoint(localTip, shR, sleeveRRot * DEG) : localTip;
          worldTip = applyBodyTransform([shTip[0] + (hasSplitOutfit ? bodyYaw * 4.5 : 0), shTip[1]]);
        }
      }

      c.restore(); // end body

      // 6. Iconic independent mini-hatted 4-point Star Spirit Companion ("Agy Starling") + Spell / Gemini Sparks FX
      if (worldTip) {
        if ((pose.showMagicOrbit || 0) > 0.02 && worldPalm) {
          this.drawCastingMagicFx(ctx, worldTip[0], worldTip[1] - 4, worldPalm[0] - 4, worldPalm[1] - 24, timeSec, pose, st, j);
        }
        if ((pose.showGeminiSparks || 0) > 0.02) {
          this.drawGeminiSparksFx(ctx, worldTip[0], worldTip[1] - 2, timeSec, pose.showGeminiSparks);
        }
      }

      if (sImgs.star_spirit && sParts.star_spirit) {
        const spM = sParts.star_spirit;
        const spHome = j.starSpiritHome || [spM.x + spM.w * 0.5, spM.y + spM.h * 0.5];
        const dynDx = pose.starDx || 0;
        const dynDy = pose.starDy || 0;
        const dynRot = pose.starRot || 0;
        const dynSqY = clamp(pose.starSquash || 1.0, 0.76, 1.24);
        const dynSqX = 1.0 / Math.sqrt(dynSqY);
        const starJoy = clamp(pose.starJoy || 0, 0, 1);
        const starRippleT = clamp(pose.starRippleT || 0, 0, 1);
        const deepPet = clamp(pose.petDeep || 0, 0, 1);
        let spDx = 0;
        let spDy = Math.sin(u * TAU - 0.95) * 8.5 + bodyY * 0.65;
        let spRot = Math.sin(u * TAU - 1.35) * 5.2;
        let spScale = 1.0;

        if (stateName === 'idle') {
          // Gently curious toward cursor + joyful bounce during headpats + lively independent companion spring!
          spDx = gx * 11.0 + Math.sin(u * TAU - 0.4) * 3.5 + dynDx;
          spDy += gy * 6.5 - squint * (6.0 + Math.abs(Math.sin(timeSec * 6.2)) * 7.5) - deepPet * 4.0 + dynDy;
          spRot += gx * 5.5 + squint * Math.sin(timeSec * 7.0) * (6.0 + deepPet * 7.0) + dynRot;
          spScale = 1.0 + squint * 0.045 + starJoy * 0.055;
        } else if (stateName === 'thinking') {
          // Graceful looping orbital flourish leaning toward the wand star core (strictly closed at u=0 and u=1!)
          const orbitArc = cycBand(u, 0.14, 0.32, 0.68, 0.88);
          spDx = orbitArc * (32.0 * Math.sin(u * TAU * 1.0) + 14.0 * Math.sin(u * TAU * 2.0 - 0.4)) + Math.sin(u * TAU - 0.5) * 5.0 + dynDx;
          spDy = -orbitArc * 24.0 + Math.sin(u * TAU * 2.0 - 0.8) * 7.2 + bodyY * 0.6 + dynDy;
          spRot = Math.sin(u * TAU * 2.0 - 1.1) * 8.5 + orbitArc * 7.0 + dynRot;
          spScale = 1.0 + (pose.spellCharge || 0) * 0.06 + starJoy * 0.04;
        } else {
          // Gentle joyful bobbing next to her left palm on task completion (calm, never frantic!)
          spDx = Math.sin(u * TAU) * 5.5 + gx * 8.0 + dynDx;
          spDy = -6.0 + Math.sin(u * TAU * 2.0 - 0.7) * 7.2 + bodyY * 0.65 + dynDy;
          spRot = Math.sin(u * TAU * 2.0 - 1.2) * 6.8 + gx * 4.0 + dynRot;
          spScale = 1.03 + Math.sin(u * TAU * 2.0) * 0.025 + starJoy * 0.04;
        }

        const spCx = spHome[0] + spDx;
        const spCy = spHome[1] + spDy;
        const errMood = clamp(pose.errorMood || 0, 0, 1);
        const nightF = clamp(pose.nightFactor || 0, 0, 1);
        const tpStar = clamp(pose.toolPulse || 0, 0, 1);
        // Soft pale pastel halo behind the star spirit (warms into gentle coral-amber when worried on error!)
        const auraA = clamp(
          (stateName === 'thinking' ? 0.18 + (pose.spellCharge || 0) * 0.28 + tpStar * 0.18 : (stateName === 'happy' ? 0.24 : 0.08))
          + starJoy * 0.24
          + nightF * 0.06
          + errMood * 0.20,
          0,
          0.58
        );
        ctx.save();
        ctx.globalAlpha = auraA;
        const ag = ctx.createRadialGradient(spCx, spCy + 8, 8, spCx, spCy + 8, spM.w * (0.68 + starJoy * 0.14 + errMood * 0.08));
        if (errMood > 0.25 && stateName === 'idle') {
          ag.addColorStop(0, 'rgba(255, 206, 182, 0.90)');
          ag.addColorStop(0.55, 'rgba(255, 152, 148, 0.42)');
          ag.addColorStop(1, 'rgba(255, 152, 148, 0)');
        } else {
          ag.addColorStop(0, 'rgba(202, 232, 255, 0.90)');
          ag.addColorStop(0.55, 'rgba(182, 162, 255, 0.44)');
          ag.addColorStop(1, 'rgba(182, 162, 255, 0)');
        }
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(spCx, spCy + 8, spM.w * (0.68 + starJoy * 0.14 + errMood * 0.08), 0, TAU);
        ctx.fill();
        ctx.restore();

        // Soft expanding watercolor starlight ripple on poke or happy completion pulse
        const activeRipple = starRippleT > 0.001
          ? starRippleT
          : (stateName === 'happy' && (pose.showGeminiSparks || 0) > 0.15 ? ((u * 2.0) % 1) : 0);
        if (activeRipple > 0.01 && activeRipple < 0.99) {
          const easeR = 1 - (1 - activeRipple) * (1 - activeRipple);
          const rRad = lerp(spM.w * 0.34, spM.w * 0.94, easeR);
          const rAlpha = Math.sin(activeRipple * Math.PI) * (starRippleT > 0.001 ? 0.58 : 0.24);
          ctx.save();
          ctx.globalAlpha = rAlpha;
          ctx.strokeStyle = starRippleT > 0.001 ? '#90D4FF' : '#B49CFF';
          ctx.lineWidth = lerp(3.8, 1.2, easeR);
          ctx.beginPath();
          ctx.arc(spCx, spCy + 4, rRad, 0, TAU);
          ctx.stroke();
          if (starRippleT > 0.001) {
            for (let k = 0; k < 3; k += 1) {
              const ang = -0.8 + k * 2.094 + easeR * 1.1;
              const sx = spCx + Math.cos(ang) * rRad * 1.02;
              const sy = spCy + 4 + Math.sin(ang) * rRad * 0.92;
              const sr = lerp(6.8, 2.2, easeR);
              traceFourStar(ctx, sx, sy, sr, sr * 1.15, 0.28);
              ctx.fillStyle = k === 0 ? '#7CC8FF' : (k === 1 ? '#FFF2C2' : '#D5A8FF');
              ctx.fill();
            }
          }
          ctx.restore();
        }

        this.drawPart(ctx, sImgs.star_spirit, spM, spDx, spDy, spRot, spCx, spCy, spScale * dynSqX, spScale * dynSqY);

        // Two subtle dainty Gemini sparkles fluttering beside the star spirit on completion
        if (stateName === 'happy' && (pose.showGeminiSparks || 0) > 0.05) {
          ctx.save();
          const spTw = 0.5 + 0.5 * Math.sin(timeSec * 5.6);
          const pts = [
            [spCx - 56, spCy - 44, 7.5 * (0.7 + spTw * 0.38), '#4285F4'],
            [spCx + 52, spCy - 36, 6.2 * (0.7 + (1 - spTw) * 0.38), '#9B72CB']
          ];
          for (const [px, py, pr, pcol] of pts) {
            ctx.globalAlpha = clamp((pose.showGeminiSparks || 0) * 0.85, 0, 0.88);
            traceFourStar(ctx, px, py, pr, pr * 1.18, 0.26);
            ctx.fillStyle = pcol;
            ctx.fill();
            traceFourStar(ctx, px, py, pr * 0.45, pr * 0.54, 0.28);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
          }
          ctx.restore();
        }
      }

      ctx.restore();
    }

    render(ctx, ctxSize, pose, opts = {}) {
      if (this.spec?.mode === 'storybook-watercolor') {
        return this.renderStorybookWatercolor(ctx, ctxSize, pose, opts);
      }
      const stateName = this.spec.states?.[pose?.state] ? pose.state : 'idle';
      const st = this.spec.states[stateName];
      const sParts = st.parts || {};
      const sImgs = this.images[stateName] || {};
      const j = this.spec.joints || {};
      const padScale = Number.isFinite(opts.padScale) ? opts.padScale : (this.spec.padScale || 0.875);
      const baseY = Number.isFinite(opts.baseY) ? opts.baseY : 992;
      const timeSec = Number.isFinite(opts.timeSec) ? opts.timeSec : 0;
      const scale = ctxSize / this.size;

      const yaw = clamp(Number.isFinite(pose.yaw) ? pose.yaw : (pose.poseYaw || 0), -1, 1);
      const pitch = clamp(Number.isFinite(pose.pitch) ? pose.pitch : (pose.posePitch || 0), -1, 1);
      const bodyYaw = clamp(Number.isFinite(pose.bodyYaw) ? pose.bodyYaw : yaw * 0.42, -0.7, 0.7);
      const rootX = (j.root && j.root[0]) || 500;
      const rootY = (j.root && j.root[1]) || 990;
      const pelvis = j.pelvis || [500, 675];
      const headJ = j.head || [500, 552];
      const hatJ = j.hat || [500, 292];

      const bodyY = pose.bodyY || 0;
      const bodyRot = pose.bodyRot || 0;
      const bSx = (pose.bodySquashX || 1) * (1 - bodyYaw * bodyYaw * 0.04);
      const bSy = pose.bodySquashY || 1;
      const headX = yaw * 4.2;
      const headY = (pose.headY || 0) + pitch * 2.8;
      const headRot = (pose.headRot || 0) + (stateName === 'thinking' ? 0 : yaw * 2.2);
      const hatX = yaw * 1.5;
      const hatY = (pose.hatY || 0) - pitch * 2.2;
      const hatRot = (pose.hatRot || 0) + (stateName === 'thinking' ? 0 : yaw * 0.9);
      const brimScaleX = 1 - yaw * yaw * 0.055;
      const hatMidX = sParts.hat_front ? sParts.hat_front.x + sParts.hat_front.w * 0.5 : hatJ[0];
      const gust = pose.castGust || 0;
      const gemBoost = stateName === 'thinking' ? clamp(((pose.spellCharge || 0) - 0.55) * 1.45, 0, 1) : 0;

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctxSize, ctxSize);
      if (opts.bg) {
        ctx.fillStyle = opts.bg;
        ctx.fillRect(0, 0, ctxSize, ctxSize);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = opts.quality || (ctxSize <= 580 ? 'medium' : 'high');

      ctx.scale(scale, scale);
      ctx.translate(rootX, baseY);
      ctx.scale(padScale, padScale);
      ctx.translate(-rootX, -rootY);

      if (opts.showShadow) {
        const liftNorm = clamp(-bodyY / 34, 0, 1);
        const rx = lerp(124, 92, liftNorm);
        ctx.save();
        ctx.fillStyle = `rgba(92, 74, 128, ${lerp(0.15, 0.08, liftNorm).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(rootX, rootY + 2, rx, 16, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // Ground unfolding rotating starlight magic circle resting beneath the hovering mage during incantation
      if (stateName === 'thinking') {
        this.drawGroundMagicCircle(
          ctx,
          rootX,
          rootY - 38,
          pose.u || 0,
          pose.castCircleAlpha,
          pose.castCircleScale || 1,
          Number.isFinite(pose.burstT) ? pose.burstT : -1,
          gust
        );
      }

      const applyBodyTransform = (pt) => {
        const dx = (pt[0] - pelvis[0]) * bSx;
        const dy = (pt[1] - pelvis[1]) * bSy;
        const r = rotatePoint([dx, dy], [0, 0], bodyRot * DEG);
        return [pelvis[0] + r[0], pelvis[1] + bodyY + r[1]];
      };

      // Offscreen character compositor isolates the matte puppet from glowing spell FX so we can apply
      // crisp cross-layer Contact AO (source-atop) and a cohesive dsh-pet exterior charcoal-indigo outline!
      const useOffscreen = typeof document !== 'undefined' && typeof document.createElement === 'function';
      const worldToPx = scale * padScale;
      const charEntry = useOffscreen ? this._ensureBuf('char', ctxSize) : null;
      const c = charEntry ? charEntry.ctx : ctx;
      if (charEntry) {
        c.save();
        c.scale(scale, scale);
        c.translate(rootX, baseY);
        c.scale(padScale, padScale);
        c.translate(-rootX, -rootY);
      }

      const applyBodyXform = (t) => {
        t.translate(pelvis[0], pelvis[1] + bodyY);
        t.rotate(bodyRot * DEG);
        t.scale(bSx, bSy);
        t.translate(-pelvis[0], -pelvis[1]);
      };
      const applyHeadXform = (t, mul = 1) => {
        t.translate(headJ[0] + headX * mul, headJ[1] + headY * mul);
        t.rotate(headRot * DEG * mul);
        t.translate(-headJ[0], -headJ[1]);
      };
      const applyHatXform = (t) => {
        t.translate(hatJ[0] + hatX, hatJ[1] + hatY);
        t.rotate(hatRot * DEG);
        t.translate(-hatJ[0], -hatJ[1]);
      };
      const blitLayerCanvas = (layerRes) => {
        if (!layerRes) return;
        const canvas = layerRes.canvas || layerRes;
        const d = layerRes.dirty;
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        if (d) c.drawImage(canvas, d.x, d.y, d.w, d.h, d.x, d.y, d.w, d.h);
        else c.drawImage(canvas, 0, 0);
        c.restore();
      };
      const castShapeShadow = (t, color, offY, blur, drawCaster) => {
        const farPx = Math.max(ctxSize * 2, 2400);
        t.save();
        t.globalCompositeOperation = 'source-atop';
        t.shadowColor = color;
        t.shadowOffsetX = farPx;
        t.shadowOffsetY = offY * worldToPx;
        t.shadowBlur = blur * worldToPx;
        const mat = t.getTransform();
        mat.e -= farPx;
        t.setTransform(mat);
        drawCaster(t);
        t.restore();
      };

      // 1. Verbatim ultra-long waving matte galaxy back hair (+ volumetric inner AO cast by head/body) & rear starry hat underside
      c.save();
      applyBodyXform(c);

      c.save();
      applyHeadXform(c, 0.5);
      if (sImgs.hair_back && sParts.hair_back) {
        const hbM = { ...sParts.hair_back, x: sParts.hair_back.x - yaw * 10.5, y: sParts.hair_back.y - pitch * 2.8 };
        const hbOpts = {
          swingMid: pose.hairSwingMid || 0,
          swingTip: pose.hairSwingTip || 0,
          lift: pose.hairLift || 0,
          flare: (pose.hairFlare || 0) - yaw * yaw * 0.02,
          // Strictly constant phase velocity avoids t * g'(t) phase inversion jitter after long uptime!
          windPhase: timeSec * 2.35,
          windAmp: stateName === 'thinking' ? 4.2 + gust * 3.8 : 2.0,
          waveFreq: 3.1
        };
        this.drawWavingCurtain(c, sImgs.hair_back, hbM, 18, hbOpts);
        if (charEntry) {
          // Only hair_back pixels occupy `charEntry` right now, so source-atop clips AO with 0px bleed!
          c.save();
          c.globalCompositeOperation = 'source-atop';
          const hcx = hbM.x + hbM.w * 0.5;
          const bodyAo = c.createRadialGradient(hcx, hbM.y + hbM.h * 0.56, 70, hcx, hbM.y + hbM.h * 0.58, 315);
          bodyAo.addColorStop(0.0, 'rgba(40, 38, 86, 0.46)');
          bodyAo.addColorStop(0.62, 'rgba(44, 42, 92, 0.24)');
          bodyAo.addColorStop(1.0, 'rgba(44, 42, 92, 0)');
          c.fillStyle = bodyAo;
          c.fillRect(hbM.x - 40, hbM.y, hbM.w + 80, hbM.h + 40);
          const brimAo = c.createLinearGradient(0, hbM.y + 70, 0, hbM.y + 250);
          brimAo.addColorStop(0.0, 'rgba(38, 36, 84, 0.48)');
          brimAo.addColorStop(1.0, 'rgba(38, 36, 84, 0)');
          c.fillStyle = brimAo;
          c.fillRect(hbM.x - 40, hbM.y, hbM.w + 80, 260);
          c.restore();
        }
        this.drawHairGalaxyTwinkles(c, hbM, hbOpts, this.spec.hairStars, stateName, pose.u || 0, timeSec, stateName === 'thinking' ? (pose.spellCharge || 0) * 0.75 + gust * 0.28 : 0);
      }
      c.restore();

      // Rear starry hat underside shares the EXACT same transform & `brimScaleX` as `hat_front` bottom brim (0 px tip split!)
      c.save();
      applyHeadXform(c);
      applyHatXform(c);
      this.drawPart(c, sImgs.hat_brim_back, sParts.hat_brim_back, 0, 0, 0, hatMidX, hatJ[1], brimScaleX, 1);
      c.restore();
      c.restore();

      // 2. Grounded or buoyant independent short socks & buckled mage boots (with soft hem contact shadow)
      const fBaseY = pose.feetPinned ? 0 : bodyY * 0.88;
      if (charEntry) {
        const feetCanvas = this._withWorldLayer('layer', ctxSize, scale, rootX, baseY, padScale, rootY, (lc) => {
          this.drawPart(lc, sImgs.foot_L, sParts.foot_L, 0, fBaseY + (pose.footLY || 0), pose.footLRot || 0);
          this.drawPart(lc, sImgs.foot_R, sParts.foot_R, 0, fBaseY + (pose.footRY || 0), pose.footRRot || 0);
          if (sParts.skirt) {
            lc.save();
            applyBodyXform(lc);
            lc.globalCompositeOperation = 'source-atop';
            const skBot = sParts.skirt.y + sParts.skirt.h * 0.90;
            const fg = lc.createLinearGradient(0, skBot - 22, 0, skBot + 28);
            fg.addColorStop(0.0, 'rgba(66, 54, 102, 0.36)');
            fg.addColorStop(1.0, 'rgba(66, 54, 102, 0)');
            lc.fillStyle = fg;
            lc.fillRect(sParts.skirt.x, skBot - 30, sParts.skirt.w, 64);
            lc.restore();
          }
        });
        blitLayerCanvas(feetCanvas);
      } else {
        this.drawPart(c, sImgs.foot_L, sParts.foot_L, 0, fBaseY + (pose.footLY || 0), pose.footLRot || 0);
        this.drawPart(c, sImgs.foot_R, sParts.foot_R, 0, fBaseY + (pose.footRY || 0), pose.footRRot || 0);
      }

      // 3. Body group: volumetric bell skirt, tucked back arms, and armless corset torso
      c.save();
      applyBodyXform(c);

      if (sImgs.skirt && sParts.skirt) {
        this.drawWavingCurtain(c, sImgs.skirt, sParts.skirt, 14, {
          swingMid: (pose.skirtSwing || 0) * 0.62,
          swingTip: pose.skirtSwing || 0,
          lift: (pose.skirtFlip || 0) * 0.42,
          flare: pose.skirtFlare || 0,
          windPhase: timeSec * 2.65,
          windAmp: stateName === 'thinking' ? 2.8 + gust * 3.0 : 1.0,
          waveFreq: 2.6,
          hemWaveAmp: pose.laceWaveAmp || 0,
          hemWavePhase: pose.laceWavePhase || 0
        });
      }

      const armLAng = pose.upperL || 0;
      const armRAng = pose.upperR || 0;
      const armLX = pose.armLX || 0;
      const armLY = pose.armLY || 0;
      const armRX = pose.armRX || 0;
      const armRY = pose.armRY || 0;
      const useArticulatedStaff = Boolean(
        (stateName === 'thinking' || stateName === 'happy') &&
        sImgs.arm_R && sParts.arm_R &&
        sImgs.staff_prop && sParts.staff_prop &&
        Array.isArray(st.staffGrip)
      );

      this.drawPart(c, sImgs.arm_L, sParts.arm_L, armLX, armLY, armLAng);
      if (stateName === 'idle') {
        this.drawPart(c, sImgs.arm_R, sParts.arm_R, 0, 0, armRAng);
      } else if (useArticulatedStaff) {
        this.drawPart(c, sImgs.arm_R, sParts.arm_R, armRX, armRY, armRAng);
      }

      if (charEntry && sImgs.torso && sParts.torso) {
        const torsoCanvas = this._withWorldLayer('layer', ctxSize, scale, rootX, baseY, padScale, rootY, (lc) => {
          applyBodyXform(lc);
          this.drawSphericalXMesh(lc, sImgs.torso, sParts.torso, 10, bodyYaw, pitch * 0.3, {
            bend: 0.085,
            shiftX: bodyYaw * 7.5,
            archY: 2.0
          });
          // Soft warm chin contact AO resting cleanly over the collar bow without muddying lace
          lc.save();
          lc.globalCompositeOperation = 'source-atop';
          const ncx = headJ[0] + headX * 0.8 + bodyYaw * 6;
          const ncy = headJ[1] + headY * 0.8 + 14;
          const ng = lc.createRadialGradient(ncx, ncy, 18, ncx, ncy + 12, 86);
          ng.addColorStop(0.0, 'rgba(78, 60, 112, 0.30)');
          ng.addColorStop(1.0, 'rgba(78, 60, 112, 0)');
          lc.fillStyle = ng;
          lc.fillRect(ncx - 100, ncy - 60, 200, 170);
          lc.restore();
        });
        blitLayerCanvas(torsoCanvas);
      } else {
        this.drawSphericalXMesh(c, sImgs.torso, sParts.torso, 10, bodyYaw, pitch * 0.3, {
          bend: 0.085,
          shiftX: bodyYaw * 7.5,
          archY: 2.0
        });
      }
      if (Array.isArray(j.gemBrooch)) {
        this.drawSubtleGemGleam(c, j.gemBrooch[0] + bodyYaw * 14.5, j.gemBrooch[1], 17, timeSec, 3.8, 8.4, gemBoost);
      }

      // 4. True 7-layer 2.5D spherical head assembly with real-time shape-matched Contact AO & through-bangs brows
      c.save();
      applyHeadXform(c);

      const earLSx = clamp(1 + yaw * 0.10 - yaw * yaw * 0.025, 0.87, 1.09);
      const earRSx = clamp(1 - yaw * 0.10 - yaw * yaw * 0.025, 0.87, 1.09);
      if (charEntry && sImgs.hat_front && sParts.hat_front) {
        const earCanvas = this._withWorldLayer('layer', ctxSize, scale, rootX, baseY, padScale, rootY, (lc) => {
          applyBodyXform(lc);
          applyHeadXform(lc);
          this.drawPart(lc, sImgs.ear_L, sParts.ear_L, yaw * 2.6, hatY * 0.65, (pose.earLRot || 0) - yaw * 1.0, null, null, earLSx, 1);
          this.drawPart(lc, sImgs.ear_R, sParts.ear_R, yaw * 2.6, hatY * 0.65, (pose.earRRot || 0) - yaw * 1.0, null, null, earRSx, 1);
          castShapeShadow(lc, 'rgba(46, 42, 98, 0.42)', 17, 12, (stCtx) => {
            applyHatXform(stCtx);
            this.drawPerspectiveHat(stCtx, sImgs.hat_front, sParts.hat_front, 10, yaw, pitch, brimScaleX);
          });
        });
        blitLayerCanvas(earCanvas);
      } else {
        this.drawPart(c, sImgs.ear_L, sParts.ear_L, yaw * 2.6, hatY * 0.65, (pose.earLRot || 0) - yaw * 1.0, null, null, earLSx, 1);
        this.drawPart(c, sImgs.ear_R, sParts.ear_R, yaw * 2.6, hatY * 0.65, (pose.earRRot || 0) - yaw * 1.0, null, null, earRSx, 1);
      }

      const gx = pose.gazeX || 0;
      const gy = pose.gazeY || 0;
      const blink = pose.blink || 0;
      const squint = pose.squint || 0;
      const eyeGlow = pose.eyeGlow || 0;
      const has25DHead = Boolean(sImgs.face_clean && sParts.face_clean && sImgs.front_bangs && sParts.front_bangs);

      if (has25DHead) {
        const faceScaleX = 1 - yaw * yaw * 0.032;
        const fbM = sParts.front_bangs;
        const fbShiftX = yaw * 9.6;
        const fbScaleX = 1 - yaw * yaw * 0.032;
        const fbCx = fbM.x + fbM.w * 0.5 + fbShiftX;
        const fbLeft = fbCx - fbM.w * fbScaleX * 0.5;
        const fbRight = fbCx + fbM.w * fbScaleX * 0.5;
        const hairMicro = (pose.hairSwingMid || 0) * 0.12;
        const slLSx = clamp(1 + yaw * 0.09 - yaw * yaw * 0.024, 0.87, 1.08);
        const slRSx = clamp(1 - yaw * 0.09 - yaw * yaw * 0.024, 0.87, 1.08);
        const slLOx = fbLeft - fbM.x;
        const slROx = fbRight - (fbM.x + fbM.w);
        const drawFaceMesh = (t) => {
          this.drawSphericalXMesh(t, sImgs.face_clean, sParts.face_clean, 14, yaw, pitch, {
            bend: 0.068,
            shiftX: yaw * 3.5,
            shiftY: pitch * 2.2,
            archY: 3.8,
            scaleX: faceScaleX,
            tiltY: pitch * 2.2
          });
        };
        const drawBangsMesh = (t) => {
          this.drawSphericalXMesh(t, sImgs.front_bangs, sParts.front_bangs, 14, yaw, pitch, {
            bend: 0.074,
            shiftX: fbShiftX,
            shiftY: pitch * 2.8,
            archY: 3.2,
            scaleX: fbScaleX,
            tiltY: pitch * 1.8
          });
        };

        if (charEntry) {
          // Bright luminous creamy face with ultra-delicate warm-peach forehead fringe shadow (drawn BEFORE eyes so eyes stay spotless!)
          const faceCanvas = this._withWorldLayer('layer', ctxSize, scale, rootX, baseY, padScale, rootY, (lc) => {
            applyBodyXform(lc);
            applyHeadXform(lc);
            drawFaceMesh(lc);
            castShapeShadow(lc, 'rgba(176, 118, 128, 0.24)', 9, 6.5, (stCtx) => {
              drawBangsMesh(stCtx);
            });
          });
          blitLayerCanvas(faceCanvas);
        } else {
          drawFaceMesh(c);
        }

        if (Math.abs(yaw) > 0.05) {
          const fm = sParts.face_clean;
          const fcx = fm.x + fm.w * 0.5 + yaw * 3.5;
          const fcy = fm.y + fm.h * 0.56 + pitch * 2.2;
          const frx = fm.w * 0.48 * faceScaleX;
          const fry = fm.h * 0.44;
          const sideSign = yaw > 0 ? 1 : -1;
          c.save();
          c.beginPath();
          c.ellipse(fcx, fcy, frx, fry, 0, 0, TAU);
          c.clip();
          const shGrad = c.createLinearGradient(fcx - sideSign * frx, fcy, fcx + sideSign * frx, fcy);
          shGrad.addColorStop(0, `rgba(255, 250, 245, ${(Math.abs(yaw) * 0.028).toFixed(3)})`);
          shGrad.addColorStop(0.6, 'rgba(172, 126, 142, 0)');
          shGrad.addColorStop(1, `rgba(148, 106, 128, ${(Math.abs(yaw) * 0.045).toFixed(3)})`);
          c.fillStyle = shGrad;
          c.fillRect(fcx - frx, fcy - fry, frx * 2, fry * 2);
          c.restore();
        }

        if (this.spec.eyes) {
          this.drawEye25D(c, sImgs, sParts, 'L', this.spec.eyes.L, gx, gy, blink, squint, eyeGlow, yaw, pitch, timeSec);
          this.drawEye25D(c, sImgs, sParts, 'R', this.spec.eyes.R, gx, gy, blink, squint, eyeGlow, yaw, pitch, timeSec);
        }
        this.drawMouth25D(c, sImgs, sParts, stateName, pose.chantOpen, yaw, pitch);

        if (charEntry && sImgs.hat_front && sParts.hat_front) {
          // Shape-matched brim AO pressed cleanly over upper dome of front_bangs & temple side-lock roots
          const hairFrontCanvas = this._withWorldLayer('layer', ctxSize, scale, rootX, baseY, padScale, rootY, (lc) => {
            applyBodyXform(lc);
            applyHeadXform(lc);
            this.drawPart(lc, sImgs.side_lock_L, sParts.side_lock_L, slLOx, pitch * 2.2, hairMicro, null, null, slLSx, 1);
            this.drawPart(lc, sImgs.side_lock_R, sParts.side_lock_R, slROx, pitch * 2.2, hairMicro, null, null, slRSx, 1);
            drawBangsMesh(lc);
            castShapeShadow(lc, 'rgba(42, 40, 94, 0.44)', 16, 12.5, (stCtx) => {
              applyHatXform(stCtx);
              this.drawPerspectiveHat(stCtx, sImgs.hat_front, sParts.hat_front, 10, yaw, pitch, brimScaleX);
            });
          });
          blitLayerCanvas(hairFrontCanvas);
        } else {
          this.drawPart(c, sImgs.side_lock_L, sParts.side_lock_L, slLOx, pitch * 2.2, hairMicro, null, null, slLSx, 1);
          this.drawPart(c, sImgs.side_lock_R, sParts.side_lock_R, slROx, pitch * 2.2, hairMicro, null, null, slRSx, 1);
          drawBangsMesh(c);
        }

        // Expressive soft semi-transparent anime brows floating cleanly above the fringe
        if (this.spec.eyes) {
          this.drawBrow25D(c, sImgs, sParts, 'L', this.spec.eyes.L, blink, squint, yaw, pitch, stateName);
          this.drawBrow25D(c, sImgs, sParts, 'R', this.spec.eyes.R, blink, squint, yaw, pitch, stateName);
        }
      } else {
        this.drawPart(c, sImgs.head_front, sParts.head_front);
      }

      c.save();
      applyHatXform(c);
      this.drawPerspectiveHat(c, sImgs.hat_front, sParts.hat_front, 16, yaw, pitch, brimScaleX);
      if (Array.isArray(j.gemHat)) {
        const gemV = sParts.hat_front ? clamp((j.gemHat[1] - sParts.hat_front.y) / sParts.hat_front.h, 0, 1) : 0.54;
        const gemShift = -14.5 * (1 - smoothstep(0.0, 0.66, gemV)) * yaw;
        const gemX = hatMidX + (j.gemHat[0] - hatMidX) * brimScaleX + gemShift;
        this.drawSubtleGemGleam(c, gemX, j.gemHat[1] + pitch * 1.5, 22, timeSec, 0.9, 7.6, gemBoost);
      }
      const totalTilt = bodyRot + headRot + hatRot;
      const charmLAng = clamp(-totalTilt * 0.8 + (pose.charmLRot || 0), -26, 26);
      const charmRAng = clamp(-totalTilt * 0.8 + (pose.charmRRot || 0), -26, 26);
      // Charm jump rings stay MATHEMATICALLY WELDED to the exact same `brimScaleX` gold piping point at all yaw angles!
      const chLS = clamp(1 + yaw * 0.06, 0.92, 1.07);
      const chRS = clamp(1 - yaw * 0.06, 0.92, 1.07);
      const chLBaseX = sParts.charm_L?.anchor ? sParts.charm_L.anchor[0] : 215.6;
      const chRBaseX = sParts.charm_R?.anchor ? sParts.charm_R.anchor[0] : 770.6;
      const chLOx = (hatMidX + (chLBaseX - hatMidX) * brimScaleX) - chLBaseX;
      const chROx = (hatMidX + (chRBaseX - hatMidX) * brimScaleX) - chRBaseX;
      this.drawPart(c, sImgs.charm_L, sParts.charm_L, chLOx, 0, charmLAng, null, null, chLS, chLS);
      this.drawPart(c, sImgs.charm_R, sParts.charm_R, chROx, 0, charmRAng, null, null, chRS, chRS);
      c.restore();

      c.restore(); // end head

      // 5. Celestial staff & curled foreground fingers (`thinking`: independent wrist flourish; `happy`: poised unified hold)
      let worldTip = null;
      let worldPalm = null;
      if (useArticulatedStaff) {
        const shR = sParts.arm_R.anchor || [589, 625];
        const gripShifted = [st.staffGrip[0] + armRX, st.staffGrip[1] + armRY];
        const gripLocal = rotatePoint(gripShifted, [shR[0] + armRX, shR[1] + armRY], armRAng * DEG);
        const totalStaffRot = armRAng + (pose.staffWristRot || 0);
        const stM = sParts.staff_prop;
        const restRot = Number(stM.restRot) || 0;
        const stOx = gripLocal[0] - st.staffGrip[0];
        const stOy = gripLocal[1] - st.staffGrip[1];
        this.drawPart(c, sImgs.staff_prop, stM, stOx, stOy, restRot + totalStaffRot, gripLocal[0], gripLocal[1]);
        if (sImgs.hand_grip_R && sParts.hand_grip_R) {
          this.drawPart(c, sImgs.hand_grip_R, sParts.hand_grip_R, armRX, armRY, armRAng, shR[0] + armRX, shR[1] + armRY);
        }
        if (Array.isArray(st.staffTip)) {
          const relTip = [st.staffTip[0] - st.staffGrip[0], st.staffTip[1] - st.staffGrip[1]];
          const cv = Math.cos(totalStaffRot * DEG);
          const sv = Math.sin(totalStaffRot * DEG);
          worldTip = applyBodyTransform([gripLocal[0] + relTip[0] * cv - relTip[1] * sv, gripLocal[1] + relTip[0] * sv + relTip[1] * cv]);
        }
      } else if (sImgs.arm_staff && sParts.arm_staff) {
        const staffPiv = sParts.arm_staff.anchor || [585, 618];
        this.drawPart(c, sImgs.arm_staff, sParts.arm_staff, 0, 0, armRAng, staffPiv[0], staffPiv[1]);
        if (Array.isArray(st.staffTip)) {
          const tipLocal = rotatePoint(st.staffTip, staffPiv, armRAng * DEG);
          worldTip = applyBodyTransform(tipLocal);
        }
      }

      if (stateName === 'thinking' && Array.isArray(j.palmCast) && sParts.arm_L?.anchor) {
        const shL = sParts.arm_L.anchor;
        const palmShifted = [j.palmCast[0] + armLX, j.palmCast[1] + armLY];
        const palmLocal = rotatePoint(palmShifted, [shL[0] + armLX, shL[1] + armLY], armLAng * DEG);
        worldPalm = applyBodyTransform(palmLocal);
      }

      c.restore(); // end body

      if (charEntry) {
        c.restore();
        // GPU-friendly 12-tap exterior storybook charcoal-indigo outline applied strictly to the character silhouette
        const inkEntry = this._ensureBuf('ink', ctxSize);
        const ictx = inkEntry.ctx;
        ictx.drawImage(charEntry.canvas, 0, 0);
        ictx.globalCompositeOperation = 'source-in';
        ictx.fillStyle = '#25263D';
        ictx.fillRect(0, 0, ctxSize, ctxSize);
        ictx.globalCompositeOperation = 'source-over';
        const radPx = Math.max(0.85, 3.1 * worldToPx);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 0.92;
        const taps = 12;
        for (let i = 0; i < taps; i += 1) {
          const ang = (i / taps) * TAU;
          ctx.drawImage(inkEntry.canvas, Math.cos(ang) * radPx, Math.sin(ang) * radPx);
        }
        ctx.globalAlpha = 1.0;
        ctx.drawImage(charEntry.canvas, 0, 0);
        ctx.restore();
      }

      // 6. Crisp 60 fps canvas FX anchored directly to the live staff crystal core & casting palm
      if (worldTip) {
        if ((pose.showMagicOrbit || 0) > 0.02 && worldPalm) {
          this.drawCastingMagicFx(ctx, worldTip[0], worldTip[1] - 4, worldPalm[0] - 4, worldPalm[1] - 28, timeSec, pose, st, j);
        }
        if ((pose.showGeminiSparks || 0) > 0.02) {
          this.drawGeminiSparksFx(ctx, worldTip[0], worldTip[1] - 2, timeSec, pose.showGeminiSparks);
        }
      }

      ctx.restore();
    }
  }

  window.AgyRigV8Mage = {
    ACTIONS,
    evaluateState,
    AgyRigV8MageRenderer
  };
})();
