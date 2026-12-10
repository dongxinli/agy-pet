/**
 * Agy Pet v7 Live-Rig Engine with 14-DOF Coupled Secondary Spring Physics.
 *
 * Wraps the complete-layer `AgyRigV6Renderer` (41 deduplicated occlusion-free native RGBA parts:
 * hole-free seamless back hair, blank peach face base with delta-RGB=0 clip blinking, 4x tapered
 * unbroken eyebrows, full-length closed side hair locks, independent front bangs & Gemini hairclip,
 * armless bodice with soft neck, standalone volumetric flipping Lolita skirt, extended white socks
 * & Mary Jane shoes, seamless curved-bend arms, 5 buried-tab cat ears, and teardrop ahoge) and
 * augments every base cycle with frame-rate-independent 2nd-order spring chains responding to:
 *  - Window translational velocity & acceleration (coupled mid/tip hair whip, parachute fall bloom,
 *    independent side-lock sway, bangs airflow lift, ahoge bounce, ear inertia, white-lace skirt flip)
 *  - Airborne dangle dynamics while dragged or flung (loose raised/swaying arms & swinging feet)
 *  - Directional cursor brushing (flick left/right cat ear, left/right side curl, bangs, or skirt hem)
 *  - Gentle crown petting detection (rub left-right over hair crown -> contented squinted eyes & tilt)
 *  - Smooth global Gemini-iris gaze tracking, interactive manual blinks, & subtle cross-state dissolve.
 */
(() => {
  'use strict';

  const P = window.AgyPhysics;
  const Core = window.AgyRigV6;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const makeSpring = (x = 0) => ({ x, v: 0 });

  const DIRECT_RIG_STATES = new Set(['idle', 'happy', 'thinking', 'sleep', 'spin']);

  function mapLogicalToRigState(pose) {
    const id = String(pose || 'idle');
    if (id === 'done' || id === 'celebrate') return 'happy';
    if (id === 'working' || id === 'waiting_bg' || id === 'error') return 'thinking';
    if (DIRECT_RIG_STATES.has(id)) return id;
    return 'idle';
  }

  function loadImage(url) {
    return new Promise((resolve) => {
      if (!url) {
        resolve(null);
        return;
      }
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = url;
    });
  }

  class AgyLiveRigEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { willReadFrequently: true });
      this.displaySize = 236;
      this.pixelSize = 472;
      this.renderSize = 590;
      this.padScale = 0.905;
      this.baseY = 996;
      this.floatOffsetCss = 0;
      this.mirrorFlag = 1;
      this.outlinePx = 1.15;
      this.sharpCopy = null;

      // Progressive supersampling pyramid (`1024 -> 590 -> 373 -> 236`, every step < 1.75x so zero aliasing!)
      this.ssBuf = document.createElement('canvas');
      this.ssCtx = this.ssBuf.getContext('2d');
      this.midBuf = document.createElement('canvas');
      this.midCtx = this.midBuf.getContext('2d');

      this.renderer = null;
      this.loadToken = 0;
      this.logicalPose = 'idle';
      this.rigState = 'idle';
      this.time = 0;
      this.phase = 0;
      this.laceClock = 0;
      this.talkingUntil = 0;
      this.manualBlinkT = -1;
      this.errorShake = 0;
      this.petHappiness = 0;
      this.petMoveAcc = 0;
      this.petCooldown = 0;
      this.earHoldL = 0;
      this.earHoldR = 0;
      this.earGlanceT = 0;
      this.earGlanceX = 0;
      this.onPettingHeart = null;
      this.onEarInteract = null;

      // Short cross-state dissolve canvas (used only during 115ms state switches to prevent hard popping)
      this.fadeBuf = document.createElement('canvas');
      this.fadeCtx = this.fadeBuf.getContext('2d');
      this.fadeAlpha = 0;

      // Smoothed world cursor gaze in local (mirrored) space
      this.gazeTarget = { x: 0, y: 0, active: false };
      this.gazeCur = { x: 0, y: 0 };

      // Previous frame motion telemetry for clean filtered linear acceleration
      this.prevVx = 0;
      this.prevVy = 0;
      this.localVx = 0;
      this.localVy = 0;
      this.localAx = 0;
      this.localAy = 0;

      // Cursor brush tracking
      this.brush = { u: -1, v: -1, lastDir: 0, earLCool: 0, earRCool: 0, skirtCool: 0 };

      // 17-DOF coupled damped spring state including 2.5D head/body yaw & pitch parallax
      this.sp = {
        yaw: makeSpring(0.24),
        pitch: makeSpring(0.0),
        bodyYaw: makeSpring(0.14),
        headRot: makeSpring(),
        headY: makeSpring(),
        hairMid: makeSpring(),
        hairTip: makeSpring(),
        hairLift: makeSpring(),
        hairFlare: makeSpring(),
        sideL: makeSpring(),
        sideR: makeSpring(),
        bangsRot: makeSpring(),
        bangsLift: makeSpring(),
        ahogeBase: makeSpring(),
        ahogeTip: makeSpring(),
        earL: makeSpring(),
        earR: makeSpring(),
        skirtSwing: makeSpring(),
        skirtFlare: makeSpring(),
        skirtFlip: makeSpring(),
        laceEnergy: makeSpring(),
        armLift: makeSpring(),
        armSwing: makeSpring(),
        footSwing: makeSpring(),
        dangleMix: makeSpring()
      };
    }

    resize(cssSize) {
      this.displaySize = Math.max(96, Math.round(Number(cssSize) || 236));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      // Match backing resolution to physical screen pixels (or 2x on low-DPI? On 1x Electron, exact pixelSize after progressive mipmap downsample is sharpest!)
      const px = Math.max(192, Math.round(this.displaySize * dpr));
      const ss = clamp(Math.round(this.displaySize * Math.max(dpr, 2.5)), 560, 768);
      const mid = Math.max(px, Math.round(Math.sqrt(ss * px)));
      if (this.canvas.width !== px || this.canvas.height !== px) {
        this.canvas.width = px;
        this.canvas.height = px;
        this.fadeBuf.width = px;
        this.fadeBuf.height = px;
      }
      if (this.ssBuf.width !== ss || this.ssBuf.height !== ss) {
        this.ssBuf.width = ss;
        this.ssBuf.height = ss;
      }
      if (this.midBuf.width !== mid || this.midBuf.height !== mid) {
        this.midBuf.width = mid;
        this.midBuf.height = mid;
      }
      this.pixelSize = px;
      this.renderSize = ss;
    }

    async setRig(rigDescriptor) {
      const token = ++this.loadToken;
      if (!rigDescriptor || !rigDescriptor.spec || !Core) {
        this.renderer = null;
        return;
      }
      const { spec, imageUrls, propUrls, spinUrls } = rigDescriptor;
      this.padScale = Number.isFinite(spec.padScale) ? spec.padScale : 0.905;

      const uniqueCache = new Map();
      const getImg = (url) => {
        if (!url) return Promise.resolve(null);
        if (!uniqueCache.has(url)) uniqueCache.set(url, loadImage(url));
        return uniqueCache.get(url);
      };

      const loadedImages = {};
      const tasks = [];
      for (const [sid, map] of Object.entries(imageUrls || {})) {
        loadedImages[sid] = {};
        for (const [k, url] of Object.entries(map)) {
          tasks.push(getImg(url).then((im) => { loadedImages[sid][k] = im; }));
        }
      }
      const loadedProps = {};
      for (const [k, url] of Object.entries(propUrls || {})) {
        tasks.push(getImg(url).then((im) => { loadedProps[k] = im; }));
      }
      const loadedSpin = new Array(Array.isArray(spinUrls) ? spinUrls.length : 0).fill(null);
      if (Array.isArray(spinUrls)) {
        spinUrls.forEach((url, idx) => {
          tasks.push(getImg(url).then((im) => { loadedSpin[idx] = im; }));
        });
      }
      await Promise.all(tasks);
      if (token !== this.loadToken) return;

      this.renderer = new Core.AgyRigV6Renderer({ spec }, loadedImages, loadedProps, loadedSpin);
      this.render();
    }

    setPose(pose) {
      const nextLogical = String(pose || 'idle');
      const nextRig = mapLogicalToRigState(nextLogical);
      if (nextRig !== this.rigState && this.renderer && this.canvas.width > 0) {
        // Snapshot current frame for a crisp 115ms cross-dissolve across distinct poses
        this.fadeCtx.clearRect(0, 0, this.fadeBuf.width, this.fadeBuf.height);
        this.fadeCtx.drawImage(this.canvas, 0, 0);
        this.fadeAlpha = 1.0;
        this.phase = 0;
        // Inject tiny settle pulse so transitions carry physical life
        this.sp.ahogeTip.v += 95;
        this.sp.earL.v -= 24;
        this.sp.earR.v += 24;
        if (nextRig === 'happy') {
          this.sp.skirtFlip.v += 160;
          this.sp.laceEnergy.v += 45;
          this.sp.hairLift.v += 60;
        }
      }
      if (nextLogical === 'error' && this.logicalPose !== 'error') {
        this.errorShake = 1.0;
        this.sp.earL.v -= 58;
        this.sp.earR.v += 48;
        this.sp.ahogeBase.v += 120;
      }
      this.logicalPose = nextLogical;
      this.rigState = nextRig;
    }

    setFloatOffset(cssPx) {
      const next = Number(cssPx);
      this.floatOffsetCss = Number.isFinite(next) ? clamp(next, -10, 4) : 0;
    }

    /**
     * Fast alpha-aware, neighborhood-clamped unsharp pass (inspired by CAS).
     * Restores crisp hand-inked line bite after Canvas downsampling on 1x displays
     * without introducing jagged aliasing or halo ringing around transparent edges.
     */
    applyClampedSharpen(ctx, w, h, amount) {
      if (amount <= 0.02 || w < 8 || h < 8) return;
      const img = ctx.getImageData(0, 0, w, h);
      const data = img.data;
      const len = data.length;
      if (!this.sharpCopy || this.sharpCopy.length !== len) {
        this.sharpCopy = new Uint8ClampedArray(len);
      }
      const src = this.sharpCopy;
      src.set(data);

      const stride = w * 4;
      const overshoot = 6;
      for (let y = 1; y < h - 1; y += 1) {
        const row = y * stride;
        for (let x = 1; x < w - 1; x += 1) {
          const i = row + x * 4;
          const aC = src[i + 3];
          if (aC < 150) continue;
          const iL = i - 4;
          const iR = i + 4;
          const iU = i - stride;
          const iD = i + stride;
          const minA = Math.min(aC, src[iL + 3], src[iR + 3], src[iU + 3], src[iD + 3]);
          if (minA < 130) continue;
          // Fade sharpening cleanly near antialiased outer contour to keep sticker edges silky smooth
          const edgeFade = minA >= 245 ? 1.0 : (minA - 130) / 115.0;
          const k = amount * edgeFade;
          const iUL = iU - 4;
          const iUR = iU + 4;
          const iDL = iD - 4;
          const iDR = iD + 4;

          for (let c = 0; c < 3; c += 1) {
            const vC = src[i + c];
            const vL = src[iL + c];
            const vR = src[iR + c];
            const vU = src[iU + c];
            const vD = src[iD + c];
            const cross = (vL + vR + vU + vD) * 0.25;
            const diag = (src[iUL + c] + src[iUR + c] + src[iDL + c] + src[iDR + c]) * 0.25;
            const blur = cross * 0.72 + diag * 0.28;
            let val = vC + (vC - blur) * k;
            const lo = Math.min(vC, vL, vR, vU, vD) - overshoot;
            const hi = Math.max(vC, vL, vR, vU, vD) + overshoot;
            if (val < lo) val = lo;
            else if (val > hi) val = hi;
            data[i + c] = val < 0 ? 0 : val > 255 ? 255 : (val + 0.5) | 0;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    }

    triggerBlinkNow() {
      this.manualBlinkT = 0;
    }

    notifyTalking(durationMs = 2400) {
      this.talkingUntil = performance.now() + Math.max(400, Number(durationMs) || 2400);
      this.sp.headRot.v += (Math.random() < 0.5 ? -1 : 1) * 24;
      this.sp.ahogeTip.v += 52;
    }

    addImpulse(worldDvx, worldDvy, mirrorFlag = 1) {
      const lx = clamp((Number(worldDvx) || 0) * mirrorFlag, -1800, 1800);
      const ly = clamp(Number(worldDvy) || 0, -1800, 1800);
      const sp = this.sp;
      sp.headRot.v += clamp(-lx * 0.085, -135, 135);
      sp.headY.v += clamp(ly * 0.048, -90, 90);
      sp.hairMid.v += clamp(-lx * 0.14, -220, 220);
      sp.hairTip.v += clamp(-lx * 0.24, -360, 360);
      sp.hairLift.v += clamp(ly * 0.22, -240, 310);
      sp.hairFlare.v += clamp(Math.abs(ly) * 0.00055 + Math.abs(lx) * 0.00022, 0, 0.72);
      sp.sideL.v += clamp(-lx * 0.11 + ly * 0.085, -180, 180);
      sp.sideR.v += clamp(-lx * 0.11 - ly * 0.085, -180, 180);
      sp.bangsRot.v += clamp(-lx * 0.045, -70, 70);
      sp.bangsLift.v += clamp(ly * 0.055, -55, 78);
      sp.ahogeBase.v += clamp(-lx * 0.16, -240, 240);
      sp.ahogeTip.v += clamp(-lx * 0.26 + ly * 0.14, -360, 360);
      sp.earL.v += clamp(ly * 0.055 - lx * 0.03, -85, 85);
      sp.earR.v += clamp(-ly * 0.055 - lx * 0.03, -85, 85);
      sp.skirtSwing.v += clamp(-lx * 0.15, -240, 240);
      sp.skirtFlare.v += clamp(Math.abs(ly) * 0.0012 + Math.abs(lx) * 0.00045, 0, 1.45);
      sp.skirtFlip.v += clamp(ly * 0.36 + Math.abs(lx) * 0.08, -260, 460);
      sp.laceEnergy.v += clamp((Math.abs(lx) + Math.abs(ly)) * 0.065, 0, 92);
      sp.armSwing.v += clamp(-lx * 0.095, -160, 160);
      sp.armLift.v += clamp(ly * 0.085, -140, 180);
      sp.footSwing.v += clamp(-lx * 0.12, -190, 190);
    }

    setCursorGaze(gx, gy, dist, mirrorFlag = 1) {
      const m = mirrorFlag === -1 ? -1 : 1;
      const falloff = clamp(1 - Math.max(0, (Number(dist) || 0) - 520) / 1100, 0.22, 1.0);
      this.gazeTarget.x = clamp((Number(gx) || 0) * m * falloff, -1, 1);
      this.gazeTarget.y = clamp((Number(gy) || 0) * falloff, -1, 1);
      this.gazeTarget.active = (Number(dist) || 9999) < 1350;
    }

    setMotionTelemetry(worldVx, worldVy, mirrorFlag, dtRaw) {
      const dt = Math.max(0.004, Math.min(Number(dtRaw) || 0.016, P.CONSTANTS.MAX_STEP_DT));
      const m = mirrorFlag === -1 ? -1 : 1;
      this.mirrorFlag = m;
      const vx = (Number(worldVx) || 0) * m;
      const vy = Number(worldVy) || 0;
      const rawAx = clamp((vx - this.prevVx) / dt, -9500, 9500);
      const rawAy = clamp((vy - this.prevVy) / dt, -9500, 9500);
      this.prevVx = vx;
      this.prevVy = vy;
      const filt = 1 - Math.exp(-26 * dt);
      this.localVx = lerp(this.localVx, vx, filt);
      this.localVy = lerp(this.localVy, vy, filt);
      this.localAx = lerp(this.localAx, rawAx, filt);
      this.localAy = lerp(this.localAy, rawAy, filt);
    }

    /**
     * Exact normalized (u, v) ear hit zones matching each native rig (including thinking's drooped left ear
     * and sleep's wide-splayed airplane ears, accounting for subtle resting head tilt).
     */
    hitTestEar(u, v) {
      if (this.rigState === 'spin') return null;
      const isDroopL = this.rigState === 'thinking' || this.rigState === 'sleep';
      const isWideR = this.rigState === 'sleep';
      const lU0 = isDroopL ? 0.18 : 0.24;
      const lU1 = 0.415;
      const lV0 = isDroopL ? 0.16 : 0.14;
      const lV1 = isDroopL ? 0.375 : 0.34;
      if (u >= lU0 && u <= lU1 && v >= lV0 && v <= lV1) return 'L';

      const rU0 = 0.585;
      const rU1 = isWideR ? 0.80 : 0.75;
      const rV0 = isWideR ? 0.19 : 0.14;
      const rV1 = isWideR ? 0.38 : 0.34;
      if (u >= rU0 && u <= rU1 && v >= rV0 && v <= rV1) return 'R';
      return null;
    }

    /** Expressive cat-ear twitch/perk on poke or brush; in `thinking`, the drooped left ear perks right up! */
    pokeEar(side, strength = 1.0, uHint = null, vHint = null) {
      if (side !== 'L' && side !== 'R') return false;
      const sp = this.sp;
      const isThinking = this.rigState === 'thinking';
      const s = clamp(Number(strength) || 1.0, 0.5, 1.4);
      if (side === 'L') {
        if (isThinking) {
          // Folded thinking left ear perks crisply upward (+deg CW) then settles softly back into a fold
          this.earHoldL = Math.max(this.earHoldL, 1.0 * s);
          sp.earL.v += 245 * s;
          sp.earR.v -= 58 * s;
          sp.headRot.v += 46 * s;
          sp.headY.v -= 24 * s;
          sp.ahogeTip.v += 78 * s;
        } else {
          this.earHoldL = Math.max(this.earHoldL, 0.65 * s);
          sp.earL.v -= 225 * s;
          sp.headRot.v += 34 * s;
          sp.ahogeTip.v += 62 * s;
        }
        this.earGlanceX = -0.58;
        this.earGlanceT = 0.55;
      } else {
        this.earHoldR = Math.max(this.earHoldR, (isThinking ? 0.85 : 0.65) * s);
        sp.earR.v += 225 * s;
        sp.earL.v += (isThinking ? 68 : 42) * s;
        sp.headRot.v -= 38 * s;
        sp.headY.v -= 18 * s;
        sp.ahogeTip.v -= 68 * s;
        this.earGlanceX = 0.58;
        this.earGlanceT = 0.55;
      }
      if (s >= 0.95) this.triggerBlinkNow();
      if (typeof this.onEarInteract === 'function') {
        const eu = uHint ?? (side === 'L' ? (isThinking ? 0.27 : 0.31) : 0.68);
        const ev = vHint ?? (side === 'L' && isThinking ? 0.25 : 0.21);
        this.onEarInteract(side, eu, ev, s >= 0.95);
      }
      return true;
    }

    updateCursorBrush(u, v) {
      if (u < 0 || v < 0) {
        this.brush.u = -1;
        this.brush.v = -1;
        this.brush.lastDir = 0;
        return;
      }
      if (this.brush.u < 0) {
        this.brush.u = u;
        this.brush.v = v;
        return;
      }
      const du = u - this.brush.u;
      const dv = v - this.brush.v;
      this.brush.u = u;
      this.brush.v = v;
      const mag = Math.hypot(du, dv);
      if (mag < 0.004 || mag > 0.35) return;

      const sp = this.sp;
      const fx = clamp(du * 640, -140, 140);
      const fy = clamp(dv * 520, -120, 120);

      // Gentle crown petting zone between the two cat ears -> cozy squinted bliss!
      if (u >= 0.41 && u <= 0.59 && v >= 0.14 && v <= 0.34) {
        sp.ahogeBase.v += fx * 1.1;
        sp.ahogeTip.v += fx * 1.65;
        sp.bangsRot.v += fx * 0.22;
        const dir = du > 0.005 ? 1 : du < -0.005 ? -1 : 0;
        if (dir !== 0) {
          this.petMoveAcc += Math.abs(du);
          if (this.brush.lastDir !== 0 && dir !== this.brush.lastDir && this.petMoveAcc > 0.055) {
            this.petHappiness = clamp(this.petHappiness + 0.42, 0, 1);
            this.petMoveAcc = 0;
            if (this.petCooldown <= 0 && typeof this.onPettingHeart === 'function') {
              this.petCooldown = 0.85;
              this.onPettingHeart(u, v);
            }
          }
          this.brush.lastDir = dir;
        }
        return;
      }

      // Left / right cat-ear flick & thinking-ear perk reflex
      const hitEar = this.hitTestEar(u, v);
      if (hitEar === 'L' && this.brush.earLCool <= 0) {
        this.pokeEar('L', clamp(0.76 + Math.abs(fx) * 0.0022, 0.72, 1.0), u, v);
        this.brush.earLCool = 0.26;
        return;
      }
      if (hitEar === 'R' && this.brush.earRCool <= 0) {
        this.pokeEar('R', clamp(0.76 + Math.abs(fx) * 0.0022, 0.72, 1.0), u, v);
        this.brush.earRCool = 0.26;
        return;
      }

      // Independent side-hair locks & back hair curtain
      if (v >= 0.34 && v <= 0.86) {
        if (u < 0.40) {
          sp.sideL.v += fx * 0.95;
          sp.hairMid.v += fx * 0.55;
          sp.hairTip.v += fx * 0.95;
        } else if (u > 0.60) {
          sp.sideR.v += fx * 0.95;
          sp.hairMid.v += fx * 0.55;
          sp.hairTip.v += fx * 0.95;
        } else if (v <= 0.46) {
          sp.bangsRot.v += fx * 0.36;
          sp.bangsLift.v += Math.max(0, -fy) * 0.32;
        }
      }

      // Double creamy-white Lolita lace skirt sweep -> lively local ruffle flip!
      if (v >= 0.64 && v <= 0.96 && u >= 0.24 && u <= 0.76) {
        sp.skirtSwing.v += fx * 1.1;
        sp.skirtFlip.v += clamp(Math.abs(fx) * 1.45 - fy * 0.9, -90, 210);
        sp.skirtFlare.v += clamp(Math.abs(fx) * 0.0038, 0, 0.55);
        sp.laceEnergy.v += clamp(Math.abs(fx) * 0.36, 0, 38);
      }
    }

    step(dtRaw, nowMs = performance.now()) {
      const dt = Math.min(Math.max(Number(dtRaw) || 0.016, 0.001), P.CONSTANTS.MAX_STEP_DT);
      this.time += dt;
      this.laceClock += dt * (4.4 + clamp(this.sp.laceEnergy.x * 0.32, 0, 7.2));

      const act = Core.ACTIONS[this.rigState] || Core.ACTIONS.idle;
      const rate = this.logicalPose === 'working' ? 1.24 : this.logicalPose === 'drag' ? 0.85 : 1.0;
      this.phase = (this.phase + (dt * rate) / act.duration) % 1;

      if (this.fadeAlpha > 0) this.fadeAlpha = Math.max(0, this.fadeAlpha - dt / 0.115);
      if (this.brush.earLCool > 0) this.brush.earLCool = Math.max(0, this.brush.earLCool - dt);
      if (this.brush.earRCool > 0) this.brush.earRCool = Math.max(0, this.brush.earRCool - dt);
      if (this.petCooldown > 0) this.petCooldown = Math.max(0, this.petCooldown - dt);
      if (this.earHoldL > 0) this.earHoldL = Math.max(0, this.earHoldL - dt * 1.35);
      if (this.earHoldR > 0) this.earHoldR = Math.max(0, this.earHoldR - dt * 1.65);
      if (this.earGlanceT > 0) this.earGlanceT = Math.max(0, this.earGlanceT - dt);
      this.petHappiness = Math.max(0, this.petHappiness - dt * 0.34);
      this.errorShake = Math.max(0, this.errorShake - dt * 1.35);

      if (this.manualBlinkT >= 0) {
        this.manualBlinkT += dt;
        if (this.manualBlinkT >= 0.24) this.manualBlinkT = -1;
      }

      // Smooth gaze response
      const gazeAlpha = 1 - Math.exp(-11.5 * dt);
      this.gazeCur.x = lerp(this.gazeCur.x, this.gazeTarget.x, gazeAlpha);
      this.gazeCur.y = lerp(this.gazeCur.y, this.gazeTarget.y, gazeAlpha);

      const vx = this.localVx;
      const vy = this.localVy;
      const ax = this.localAx;
      const ay = this.localAy;
      const isDangling = this.logicalPose === 'drag';
      const speedH = Math.abs(vx);
      const fallSpeed = Math.max(0, vy);
      const riseSpeed = Math.max(0, -vy);
      const talking = nowMs < this.talkingUntil;

      // Physically driven target offsets (converge strictly to 0 at rest — zero artificial jitter!)
      const tHeadRot = clamp(-vx * 0.0085 - ax * 0.0014 + (this.petHappiness > 0.08 ? Math.sin(this.time * 5.2) * 3.8 * this.petHappiness : 0), -11, 11);
      const tHeadY = clamp(vy * 0.005 + ay * 0.0008 + (talking ? -Math.abs(Math.sin(this.time * 16)) * 2.2 : 0) + this.petHappiness * 2.4, -7, 8);
      const tHairMid = clamp(-vx * 0.022 - ax * 0.0032, -26, 26);
      const tHairLift = clamp(fallSpeed * 0.028 - riseSpeed * 0.015 + ay * 0.0022, -18, 34);
      const tHairFlare = clamp(fallSpeed * 0.000062 + speedH * 0.000018 - riseSpeed * 0.000024, -0.022, 0.072);
      const tSideSpread = clamp(fallSpeed * 0.012 + speedH * 0.0028, 0, 12.5);
      const tSideL = clamp(-vx * 0.011 - ax * 0.0015 + tSideSpread, -14, 17);
      const tSideR = clamp(-vx * 0.011 - ax * 0.0015 - tSideSpread, -17, 14);
      const tBangsRot = clamp(-vx * 0.0042 - ax * 0.0006, -5.0, 5.0);
      const tBangsLift = clamp(fallSpeed * 0.0085 - riseSpeed * 0.0035, -2.5, 9.5);
      const tEarDroop = clamp(fallSpeed * 0.0048 + (isDangling ? 2.4 : 0) + this.petHappiness * 4.2, -3.5, 6.2);
      const tSkirtSwing = clamp(-vx * 0.026 - ax * 0.0034, -30, 30);
      const tSkirtFlare = clamp(fallSpeed * 0.00016 + speedH * 0.000038 - riseSpeed * 0.000062, -0.058, 0.165);
      const tSkirtFlip = clamp(fallSpeed * 0.044 - riseSpeed * 0.024 + ay * 0.0034 + speedH * 0.009, -24, 45);
      const tLaceEnergy = clamp((speedH * 0.010 + fallSpeed * 0.020) - 0.8, 0, 16.5);
      const tArmLift = isDangling ? clamp(16.0 + fallSpeed * 0.020 - riseSpeed * 0.012, 6, 32) : clamp(fallSpeed * 0.012, 0, 14);
      const tArmSwing = clamp(-vx * 0.018 - ax * 0.0024, -22, 22);
      const tFootSwing = isDangling ? clamp(-vx * 0.024 - ax * 0.0032 + Math.sin(this.time * 7.8) * 5.2, -24, 24) : 0;

      const sp = this.sp;
      const basePreview = Core.evaluateState(this.rigState, this.phase);
      const hasChoreoYaw = Number.isFinite(basePreview.poseYaw);
      const hasChoreoPitch = Number.isFinite(basePreview.posePitch);
      // Respect expressive choreographed 2.5D head turns during showcase poses; softly track cursor at rest
      const idleBiasYaw = hasChoreoYaw
        ? basePreview.poseYaw
        : (this.rigState === 'thinking' ? 0.34 : (this.rigState === 'happy' ? Math.sin(this.phase * Math.PI * 2) * 0.42 : 0.24 + Math.sin(this.time * 0.85) * 0.14));
      const gazeYawW = hasChoreoYaw ? 0.16 : 0.78;
      const targetYaw = clamp(
        (this.gazeTarget.active ? this.gazeCur.x * gazeYawW + idleBiasYaw * (1 - gazeYawW) : idleBiasYaw) + clamp(vx * 0.00042, -0.35, 0.35),
        -0.92,
        0.92
      );
      const idleBiasPitch = hasChoreoPitch
        ? basePreview.posePitch
        : (this.rigState === 'thinking' ? -0.18 : 0.04);
      const gazePitchW = hasChoreoPitch ? 0.14 : 0.64;
      const targetPitch = clamp(
        (this.gazeTarget.active ? this.gazeCur.y * gazePitchW + idleBiasPitch * (1 - gazePitchW) : idleBiasPitch) + clamp(vy * 0.00028, -0.25, 0.30) + this.petHappiness * 0.22,
        -0.72,
        0.72
      );
      P.stepSpring1D(sp.yaw, targetYaw, hasChoreoYaw ? 10.5 : 8.2, 0.74, dt, -1, 1);
      P.stepSpring1D(sp.pitch, targetPitch, hasChoreoPitch ? 11.2 : 8.6, 0.76, dt, -0.85, 0.85);
      P.stepSpring1D(sp.bodyYaw, sp.yaw.x * 0.56, 6.8, 0.80, dt, -0.68, 0.68);
      P.stepSpring1D(sp.headRot, tHeadRot, 12.5, 0.62, dt, -14, 14);
      P.stepSpring1D(sp.headY, tHeadY, 15.0, 0.68, dt, -10, 10);
      // Coupled 2-segment silk hair pendulum: tip chases `hairMid * 1.48` with lower omega for flowing lag
      P.stepSpring1D(sp.hairMid, tHairMid, 9.2, 0.56, dt, -34, 34);
      P.stepSpring1D(sp.hairTip, sp.hairMid.x * 1.48 - vx * 0.010, 6.8, 0.46, dt, -52, 52);
      P.stepSpring1D(sp.hairLift, tHairLift, 10.2, 0.54, dt, -22, 40);
      P.stepSpring1D(sp.hairFlare, tHairFlare, 10.0, 0.58, dt, -0.028, 0.082);
      P.stepSpring1D(sp.sideL, clamp(tSideL, -12, 13), 11.4, 0.52, dt, -13.5, 13.5);
      P.stepSpring1D(sp.sideR, clamp(tSideR, -13, 12), 11.4, 0.52, dt, -13.5, 13.5);
      P.stepSpring1D(sp.bangsRot, tBangsRot, 13.5, 0.58, dt, -6.5, 6.5);
      P.stepSpring1D(sp.bangsLift, tBangsLift, 14.0, 0.58, dt, -3.5, 11.5);
      // Playful springier 2-stage teardrop ahoge
      P.stepSpring1D(sp.ahogeBase, clamp(-vx * 0.014 - sp.headRot.x * 0.85, -18, 18), 11.2, 0.36, dt, -24, 24);
      P.stepSpring1D(sp.ahogeTip, sp.ahogeBase.x * 1.35, 8.6, 0.32, dt, -34, 34);
      // Snappy plush cat ears (lower damping lets poked/brushed ears quiver naturally; thinking left ear holds a lively perk)
      const holdTargetL = this.rigState === 'thinking' ? this.earHoldL * 14.5 : -this.earHoldL * 9.5;
      const holdTargetR = this.earHoldR * 10.5;
      P.stepSpring1D(sp.earL, -tEarDroop + holdTargetL - ax * 0.0005, 14.8, 0.29, dt, -17.5, 20.5);
      P.stepSpring1D(sp.earR, tEarDroop + holdTargetR - ax * 0.0005, 14.8, 0.29, dt, -16.5, 18.5);
      // Crisp billowing Lolita bell-skirt & white lace ruffles
      P.stepSpring1D(sp.skirtSwing, tSkirtSwing, 11.8, 0.50, dt, -36, 36);
      P.stepSpring1D(sp.skirtFlare, tSkirtFlare, 12.6, 0.50, dt, -0.064, 0.175);
      P.stepSpring1D(sp.skirtFlip, tSkirtFlip, 13.2, 0.46, dt, -26, 48);
      P.stepSpring1D(sp.laceEnergy, tLaceEnergy, 8.5, 0.72, dt, 0, 19);
      // Dangling limbs during lift/throw (clamped tightly so shoulder caps stay hidden behind collar ruffles)
      P.stepSpring1D(sp.armLift, clamp(tArmLift, -6, 24), 12.2, 0.50, dt, -8, 25);
      P.stepSpring1D(sp.armSwing, clamp(tArmSwing, -16, 16), 11.0, 0.48, dt, -18, 18);
      P.stepSpring1D(sp.footSwing, clamp(tFootSwing, -16, 16), 9.8, 0.44, dt, -18, 18);
      P.stepSpring1D(sp.dangleMix, isDangling ? 1 : 0, 14.0, 0.82, dt, 0, 1);
    }

    composePose() {
      const base = Core.evaluateState(this.rigState, this.phase);
      const sp = this.sp;
      const errJit = this.errorShake > 0.01 ? Math.sin(this.time * 48) * 3.2 * this.errorShake : 0;

      const p = { ...base };
      p.yaw = sp.yaw.x;
      p.pitch = sp.pitch.x;
      p.bodyYaw = sp.bodyYaw.x;
      p.headRot = clamp(base.headRot + sp.headRot.x + errJit, -18, 18);
      p.headY = clamp(base.headY + sp.headY.x, -12, 14);
      p.hairSwingMid = clamp(base.hairSwingMid + sp.hairMid.x, -42, 42);
      p.hairSwingTip = clamp(base.hairSwingTip + sp.hairTip.x, -64, 64);
      p.hairLift = clamp(base.hairLift + sp.hairLift.x, -26, 44);
      p.hairFlare = clamp(base.hairFlare + sp.hairFlare.x, -0.032, 0.088);
      const thinkSideClear = this.rigState === 'thinking' ? 5.2 : 0;
      p.sideLRot = clamp(base.sideLRot + sp.sideL.x + thinkSideClear, -14, 16);
      p.sideRRot = clamp(base.sideRRot + sp.sideR.x, -14, 14);
      p.bangsRot = clamp(base.bangsRot + sp.bangsRot.x, -7.5, 7.5);
      p.bangsLift = clamp(base.bangsLift + sp.bangsLift.x, -3.5, 13.0);
      p.ahogeBase = clamp(base.ahogeBase + sp.ahogeBase.x, -26, 26);
      p.ahogeTip = clamp(base.ahogeTip + sp.ahogeTip.x, -38, 38);
      p.earLRot = clamp(base.earLRot + sp.earL.x, -18.0, 21.0);
      p.earRRot = clamp(base.earRRot + sp.earR.x, -17.0, 19.0);
      p.skirtSwing = clamp(base.skirtSwing + sp.skirtSwing.x, -40, 40);
      p.skirtFlare = clamp(base.skirtFlare + sp.skirtFlare.x, -0.068, 0.185);
      p.skirtFlip = clamp(base.skirtFlip + sp.skirtFlip.x, -26, 48);

      const dynLace = sp.laceEnergy.x;
      if (dynLace > 0.35 || Math.abs(sp.skirtFlip.x) > 2.2) {
        p.laceWaveAmp = clamp(base.laceWaveAmp + dynLace, 0, 22.0);
        if (this.rigState !== 'happy') p.laceWavePhase = this.laceClock;
      }
      p.showPetticoatHint = Math.max(base.showPetticoatHint || 0, clamp((p.skirtFlip - 11.0) / 28.0, 0, 0.96));

      // Apply playful airborne limb dynamics when dragged / flung
      const dm = sp.dangleMix.x;
      if (this.rigState === 'idle') {
        p.upperL = clamp(base.upperL + sp.armLift.x + sp.armSwing.x * 0.36, -14, 26);
        p.foreL = clamp(base.foreL + sp.armLift.x * 0.42 + sp.armSwing.x * 0.58, -22, 28);
        p.upperR = clamp(base.upperR - sp.armLift.x + sp.armSwing.x * 0.36, -26, 14);
        p.foreR = clamp(base.foreR - sp.armLift.x * 0.42 + sp.armSwing.x * 0.58, -28, 22);
        if (dm > 0.04) {
          p.feetPinned = false;
          const alt = Math.sin(this.time * 8.2) * 8.5 * dm;
          p.footLY = -4 * dm + alt * 0.45;
          p.footRY = -4 * dm - alt * 0.45;
          p.footLRot = sp.footSwing.x * dm + 7 * dm;
          p.footRRot = sp.footSwing.x * dm - 7 * dm;
        }
      }

      // Live gaze tracking subtly overrides base saccade while pointer is active near the pet
      if (this.gazeTarget.active && (this.rigState === 'idle' || this.rigState === 'thinking')) {
        const w = this.logicalPose === 'working' ? 0.38 : 0.78;
        p.gazeX = clamp(lerp(base.gazeX, this.gazeCur.x, w), -1, 1);
        p.gazeY = clamp(lerp(base.gazeY, this.gazeCur.y, w), -1, 1);
        p.headRot = clamp(p.headRot + this.gazeCur.x * 2.4 * w, -18, 18);
      }

      if (this.earGlanceT > 0.01 && (this.rigState === 'idle' || this.rigState === 'thinking')) {
        const gw = clamp(this.earGlanceT / 0.32, 0, 1);
        p.gazeX = clamp(lerp(p.gazeX, this.earGlanceX, gw * 0.72), -1, 1);
        p.gazeY = clamp(lerp(p.gazeY, -0.46, gw * 0.65), -1, 1);
      }
      if (this.manualBlinkT >= 0) {
        const u = this.manualBlinkT / 0.24;
        const b = Math.sin(u * Math.PI);
        p.blink = Math.max(p.blink, clamp(b * b * 1.15, 0, 1));
      }
      if (this.petHappiness > 0.05) {
        p.blink = Math.max(p.blink, clamp(this.petHappiness * 0.86, 0, 0.86));
      }
      if (this.logicalPose === 'error') {
        p.showQuestion = false;
      }
      return p;
    }

    render() {
      if (!this.renderer) return;
      const pose = this.composePose();
      // 1. Render cleanly at 2.5x supersampled resolution with airy AO shading, subtle periodic Gemini gleam & crisp rim outline
      const isCelebrate = this.rigState === 'happy' || this.rigState === 'spin';
      const gemGlow = isCelebrate ? 1.18 : (this.rigState === 'sleep' ? 0.42 : 0.86);
      const floatLogY = (this.floatOffsetCss / Math.max(96, this.displaySize)) * 1024;
      this.renderer.render(this.ssCtx, this.renderSize, pose, {
        bg: null,
        showBones: false,
        showShadow: false,
        padScale: this.padScale,
        baseY: this.baseY + floatLogY,
        outlinePx: this.outlinePx,
        outlineColor: '#5A4478',
        enableAO: true,
        timeSec: this.time,
        gemGlow,
        gemMode: isCelebrate ? 'celebrate' : 'calm',
        unmirrorText: this.mirrorFlag === -1
      });

      // 2. Progressive high-quality downsample (`renderSize -> midSize -> pixelSize`) + clamped crispness pass
      const out = this.ctx;
      out.save();
      out.clearRect(0, 0, this.pixelSize, this.pixelSize);
      out.imageSmoothingEnabled = true;
      out.imageSmoothingQuality = 'high';
      if (this.renderSize > this.pixelSize * 1.45 && this.midBuf.width > this.pixelSize) {
        const mc = this.midCtx;
        mc.clearRect(0, 0, this.midBuf.width, this.midBuf.height);
        mc.imageSmoothingEnabled = true;
        mc.imageSmoothingQuality = 'high';
        mc.drawImage(this.ssBuf, 0, 0, this.renderSize, this.renderSize, 0, 0, this.midBuf.width, this.midBuf.height);
        out.drawImage(this.midBuf, 0, 0, this.midBuf.width, this.midBuf.height, 0, 0, this.pixelSize, this.pixelSize);
      } else {
        out.drawImage(this.ssBuf, 0, 0, this.renderSize, this.renderSize, 0, 0, this.pixelSize, this.pixelSize);
      }

      const sharpAmt = this.pixelSize <= 320 ? 0.46 : (this.pixelSize <= 480 ? 0.30 : 0.18);
      this.applyClampedSharpen(out, this.pixelSize, this.pixelSize, sharpAmt);

      if (this.fadeAlpha > 0.02) {
        out.globalAlpha = this.fadeAlpha * this.fadeAlpha;
        out.drawImage(this.fadeBuf, 0, 0);
      }
      out.restore();
    }
  }

  window.AgyLiveRigEngine = AgyLiveRigEngine;
})();
