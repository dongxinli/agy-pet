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
      // Keep the visible transparent window backing store on the GPU (avoid global software fallback stalls)
      this.ctx = canvas.getContext('2d');
      this.displaySize = 236;
      this.pixelSize = 472;
      this.renderSize = 590;
      this.padScale = 0.905;
      this.baseY = 996;
      this.floatOffsetCss = 0;
      this.mirrorFlag = 1;
      this.outlinePx = 1.15;
      this.sharpCopy = null;

      // Keep supersampled puppet buffers on the GPU (RTX/iGPU rasterizes 200+ mesh slices in sub-ms);
      // frame-rate capping (30 fps idle / 60 fps active) prevents saturating high-refresh displays.
      this.ssBuf = document.createElement('canvas');
      this.ssCtx = this.ssBuf.getContext('2d');
      this.midBuf = document.createElement('canvas');
      this.midCtx = this.midBuf.getContext('2d');
      this.sharpBuf = document.createElement('canvas');
      this.sharpCtx = this.sharpBuf.getContext('2d', { willReadFrequently: true });
      this.bakedSpin = [];
      this.bakedSpinDone = 0;
      this.bakedSpinKey = '';
      this.spinBakeTimer = null;
      this.spinElapsed = 0;
      this.spinPhase = 'none'; // 'none' | 'enter' | 'loop' | 'settle'
      this.spinPhaseT = 0;
      this.spinAngle = 0;
      this.spinEnterRig = 'idle';
      this.spinEnterLogical = 'idle';
      this.pendingSpinExit = null;
      this.spinEyeSquint = 0;
      this.spinBridgeMix = 0;

      this.idleCache = [];
      this.idleBlinkCache = [];
      this.idleCacheKey = '';
      this.idleCacheLastToken = '';
      this.idleCacheSlotsCount = 60;
      this.idleBlinkSlotsCount = 28;
      this.zgBlend = 0;

      this.renderer = null;
      this.activeCore = Core;
      this.isMageRig = false;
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
      this.petSmooth = 0;
      this.petHoldT = 0;
      this.petMoveAcc = 0;
      this.petCooldown = 0;
      this.petDuration = 0;
      this.petDeep = 0;
      this.earHoldL = 0;
      this.earHoldR = 0;
      this.earGlanceT = 0;
      this.earGlanceX = 0;
      // Celestial-mage lively micro-interactions: star companion, cheek/hat/feet pokes & autonomous idle fidgets
      this.starJoy = 0;
      this.starGlanceT = 0;
      this.starRippleT = 0;
      this.cheekBlushL = 0;
      this.cheekBlushR = 0;
      this.cheekShyT = 0;
      this.cheekShyDir = 0;
      this.idleFidget = null; // { kind, t, dur, side, sparkleSent }
      this.nextFidgetIn = 16.0;
      this.lastFidgetKind = '';
      this.lastCursorActiveTime = 0;
      this.lastCursorDist = 9999;
      // Batch-2 expressive physics & work-rhythm links: zero-G float, high-speed wind/impact/landing, tool pulse, error mood, night glow
      this.zeroGravity = false;
      this.hasUnreadError = false;
      this.errorMood = 0;
      this.windSquint = 0;
      this.landSettleT = 0;
      this.landSettleBlinkDone = false;
      this.toolPulse = 0;
      this.toolPulseWarn = false;
      this.nightOverride = null;
      this.onPettingHeart = null;
      this.onEarInteract = null;
      this.onStarInteract = null;
      this.onPartInteract = null;

      // Short cross-state dissolve canvas (used only during 115ms state switches to prevent hard popping)
      this.fadeBuf = document.createElement('canvas');
      this.fadeCtx = this.fadeBuf.getContext('2d');
      this.fadeAlpha = 0;
      this.fadeDuration = 0.14;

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
      this.brush = { u: -1, v: -1, lastDir: 0, earLCool: 0, earRCool: 0, skirtCool: 0, starCool: 0 };

      // 17-DOF coupled damped spring state including 2.5D head/body yaw & pitch parallax + Star Spirit & feet springs
      this.sp = {
        yaw: makeSpring(0.24),
        pitch: makeSpring(0.0),
        bodyYaw: makeSpring(0.14),
        headRot: makeSpring(),
        headY: makeSpring(),
        hatRot: makeSpring(),
        hatY: makeSpring(),
        charmL: makeSpring(),
        charmR: makeSpring(),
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
        sleeveLRot: makeSpring(),
        sleeveRRot: makeSpring(),
        sleeveLBillow: makeSpring(),
        sleeveRBillow: makeSpring(),
        armLift: makeSpring(),
        armSwing: makeSpring(),
        footSwing: makeSpring(),
        footKick: makeSpring(),
        legLRot: makeSpring(),
        legRRot: makeSpring(),
        legLLift: makeSpring(),
        legRLift: makeSpring(),
        starX: makeSpring(),
        starY: makeSpring(),
        starRot: makeSpring(),
        starSquash: makeSpring(1),
        dangleMix: makeSpring()
      };
    }

    resize(cssSize) {
      this.displaySize = Math.max(96, Math.round(Number(cssSize) || 236));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      // Match backing resolution to physical screen pixels; keep supersampling compact (~1.5x)
      // to retain crisp hand-inked contours while cutting GPU pixel fill rate by ~55%.
      const px = Math.max(192, Math.round(this.displaySize * dpr));
      // Keep a 2x supersampling scratch buffer (`ssBuf`, up to 544px) for one-time HQ Calm Idle ring cache baking
      // (zero-seam 2-step Lanczos downsample + CAS ink sharpen -> flagship sharpness at 0.67ms replay cost!),
      // while realtime dynamic frames draw directly to `sharpBuf` at `px` + lightweight in-RAM CAS sharpen!
      const hqSs = px <= 320 ? Math.max(px * 2, 544) : Math.min(Math.round(px * 1.45), 640);
      const ss = this.isMageRig ? hqSs : (px >= 320 ? px : Math.max(px, 360));
      const mid = Math.max(px, Math.round(Math.sqrt(ss * px)));
      if (this.canvas.width !== px || this.canvas.height !== px) {
        this.canvas.width = px;
        this.canvas.height = px;
        this.fadeBuf.width = px;
        this.fadeBuf.height = px;
        this.sharpBuf.width = px;
        this.sharpBuf.height = px;
        this.bakedSpinKey = '';
        this.bakedSpinDone = 0;
        this.clearIdleCache();
      }
      if (this.ssBuf.width !== ss || this.ssBuf.height !== ss) {
        this.ssBuf.width = ss;
        this.ssBuf.height = ss;
        this.bakedSpinKey = '';
        this.bakedSpinDone = 0;
        this.clearIdleCache();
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
        this.idleCache = [];
      this.idleBlinkCache = [];
      this.idleCacheKey = '';
      this.idleCacheLastToken = '';
      this.idleCacheSlotsCount = 60;
      this.idleBlinkSlotsCount = 28;
      this.zgBlend = 0;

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

      const MageCore = window.AgyRigV8Mage;
      const useMage = Boolean(spec && spec.version === 8 && spec.kind === 'celestial-mage' && MageCore);
      this.isMageRig = useMage;
      this.activeCore = useMage ? MageCore : Core;
      this.resize(this.displaySize);
      this.renderer = useMage
        ? new MageCore.AgyRigV8MageRenderer({ spec }, loadedImages, loadedProps)
        : new Core.AgyRigV6Renderer({ spec }, loadedImages, loadedProps, loadedSpin);
      if (useMage && !spec.states?.[this.rigState]) {
        this.rigState = this.logicalPose === 'done' || this.logicalPose === 'celebrate'
          ? 'happy'
          : (this.logicalPose === 'thinking' || this.logicalPose === 'working' || this.logicalPose === 'waiting_bg' ? 'thinking' : 'idle');
      }
      this.bakedSpin = [];
      this.bakedSpinDone = 0;
      this.bakedSpinKey = '';
      this.clearIdleCache();
      this.spinPhase = 'none';
      this.pendingSpinExit = null;
      this.scheduleSpinBake(60);
      this.render();
    }

    scheduleSpinBake(delayMs = 16) {
      if (this.spinBakeTimer) clearTimeout(this.spinBakeTimer);
      this.spinBakeTimer = setTimeout(() => {
        this.spinBakeTimer = null;
        if (!this.ensureBakedSpin(8)) {
          const r = this.renderer;
          if (r && r.spec?.spinLoopClosed && this.pixelSize >= 16) {
            this.scheduleSpinBake(16);
          }
        }
      }, delayMs);
    }

    clearIdleCache() {
      this.idleCache = [];
      this.idleBlinkCache = [];
      this.idleCacheKey = '';
      this.idleCacheLastToken = '';
    }

    downsampleTo(targetCtx, w, h, quality = 'medium') {
      targetCtx.clearRect(0, 0, w, h);
      targetCtx.imageSmoothingEnabled = true;
      targetCtx.imageSmoothingQuality = quality;
      // Single-step downsample stays crisp & avoids extra blit when ratio <= 1.85x
      if (this.renderSize > w * 1.85 && this.midBuf.width > w) {
        const mc = this.midCtx;
        mc.clearRect(0, 0, this.midBuf.width, this.midBuf.height);
        mc.imageSmoothingEnabled = true;
        mc.imageSmoothingQuality = quality;
        mc.drawImage(this.ssBuf, 0, 0, this.renderSize, this.renderSize, 0, 0, this.midBuf.width, this.midBuf.height);
        targetCtx.drawImage(this.midBuf, 0, 0, this.midBuf.width, this.midBuf.height, 0, 0, w, h);
      } else {
        targetCtx.drawImage(this.ssBuf, 0, 0, this.renderSize, this.renderSize, 0, 0, w, h);
      }
    }

    ensureBakedSpin(batchLimit = 0) {
      const r = this.renderer;
      if (!r || !r.spec?.spinLoopClosed) return false;
      const meta = Array.isArray(r.spec.spinFrames) ? r.spec.spinFrames : [];
      const count = Math.min(meta.length, r.spinFrames.length);
      if (count < 8 || this.pixelSize < 16) return false;
      const key = `${count}:${this.pixelSize}:${this.renderSize}:${this.outlinePx}`;
      if (this.bakedSpinKey === key && this.bakedSpinDone >= count && this.bakedSpin.length === count) return true;
      if (this.bakedSpinKey !== key || this.bakedSpin.length !== count) {
        this.bakedSpin = new Array(count).fill(null);
        this.bakedSpinDone = 0;
        this.bakedSpinKey = key;
      }
      const px = this.pixelSize;
      const sharpAmt = px <= 320 ? 0.40 : (px <= 480 ? 0.26 : 0.14);
      const end = batchLimit > 0 ? Math.min(count, this.bakedSpinDone + batchLimit) : count;
      for (let i = this.bakedSpinDone; i < end; i += 1) {
        r.bakeSpinFrameToCanvas(this.ssCtx, this.renderSize, r.spinFrames[i], meta[i], this.padScale, this.baseY, this.outlinePx, '#5A4478');
        this.downsampleTo(this.sharpCtx, px, px, 'high');
        this.applyClampedSharpen(this.sharpCtx, px, px, sharpAmt);
        const tile = document.createElement('canvas');
        tile.width = px;
        tile.height = px;
        const tc = tile.getContext('2d');
        tc.drawImage(this.sharpBuf, 0, 0);
        this.bakedSpin[i] = tile;
      }
      this.bakedSpinDone = end;
      return this.bakedSpinDone >= count;
    }

    /** True during the brief natural double-blink sub-window (~0.63s / 15% of 4.2s idle loop). */
    isIdleBlinkWindow() {
      return this.isMageRig && this.rigState === 'idle' && this.phase >= 0.642 && this.phase <= 0.792;
    }

    /**
     * Smooth & low-power adaptive target FPS:
     *  - 60 fps: direct interaction (headpat, pokes, drag/fling, spin), ALL autonomous idle fidgets, and near-pet gaze
     *  - 45 fps: natural double-blink window inside calm idle (cached 28-slot sub-ring -> silky eyelids, ~0.15 duty cycle!)
     *  - 32 fps: steady graceful spellcasting (`thinking`), task-complete sparks (`happy`), or distant cursor turn settle
     *  - 15 fps: calm breathing idle (cached 60-slot HQ ring -> fluid breathing & < 5% single-core CPU / 0% GPU!)
     */
    getTargetFps() {
      if (this.needsHighFps()) return 60;
      if (this.rigState === 'thinking' || this.rigState === 'happy') return 32;
      const cursorRecent =
        this.isMageRig &&
        this.gazeTarget.active &&
        this.lastCursorActiveTime > 0 &&
        (this.time - this.lastCursorActiveTime) < 0.45;
      if (cursorRecent) return this.lastCursorDist < 380 ? 60 : 30;
      if (this.isMageRig && (Math.abs(this.sp.yaw.v) > 0.30 || Math.abs(this.sp.pitch.v) > 0.30)) {
        return this.lastCursorDist < 380 ? 60 : 30;
      }
      if (this.isIdleBlinkWindow()) return 45;
      return 15;
    }

    needsHighFps() {
      return (
        this.rigState === 'spin' ||
        this.spinPhase !== 'none' ||
        Boolean(this.idleFidget) ||
        this.fadeAlpha > 0.01 ||
        this.petSmooth > 0.001 ||
        this.petHappiness > 0.001 ||
        this.earHoldL > 0.01 ||
        this.earHoldR > 0.01 ||
        this.manualBlinkT >= 0 ||
        this.errorShake > 0.01 ||
        this.starJoy > 0.01 ||
        this.starGlanceT > 0.01 ||
        this.starRippleT > 0.001 ||
        this.cheekBlushL > 0.01 ||
        this.cheekBlushR > 0.01 ||
        this.cheekShyT > 0.01 ||
        this.windSquint > 0.01 ||
        this.landSettleT > 0.01 ||
        this.toolPulse > 0.01 ||
        (this.errorMood > 0.01 && this.errorMood < 0.99) ||
        Math.abs(this.sp.starX.v) > 16 ||
        Math.abs(this.sp.starY.v) > 16 ||
        Math.abs(this.sp.starRot.v) > 10 ||
        Math.abs(this.sp.starSquash.v) > 0.03 ||
        Math.abs(this.sp.hatY.v) > 4.5 ||
        Math.abs(this.sp.hatRot.v) > 4.5 ||
        Math.abs(this.sp.footKick.v) > 3.5 ||
        Math.abs(this.sp.legLRot.v) > 5.5 ||
        Math.abs(this.sp.legRRot.v) > 5.5 ||
        Math.abs(this.sp.hairTip.v) > 12 ||
        Math.abs(this.sp.skirtSwing.v) > 10 ||
        Math.abs(this.sp.skirtFlip.v) > 14 ||
        Math.abs(this.sp.sleeveLRot.v) > 8 ||
        Math.abs(this.sp.sleeveRRot.v) > 8 ||
        Math.abs(this.sp.sleeveLBillow.v) > 10 ||
        Math.abs(this.sp.sleeveRBillow.v) > 10 ||
        Math.abs(this.sp.earL.v) > 9 ||
        Math.abs(this.sp.earR.v) > 9
      );
    }

    beginSpinSettle() {
      this.spinPhase = 'settle';
      this.spinPhaseT = 0;
      // Follow-through angular momentum impulse so hair, ahoge and skirt trail smoothly to rest
      const sp = this.sp;
      sp.hairMid.v -= 78;
      sp.hairTip.v -= 138;
      sp.sideL.v -= 56;
      sp.sideR.v -= 48;
      sp.bangsRot.v -= 22;
      sp.ahogeBase.v -= 68;
      sp.ahogeTip.v -= 125;
      sp.earL.v -= 18;
      sp.earR.v += 16;
      sp.skirtSwing.v -= 88;
      sp.skirtFlare.v += 0.24;
      sp.skirtFlip.v += 95;
      sp.laceEnergy.v += 28;
    }

    advanceSpinState(dt) {
      const sStep = (e0, e1, x) => {
        const v = clamp((x - e0) / (e1 - e0), 0, 1);
        return v * v * (3 - 2 * v);
      };
      this.spinElapsed += dt;
      let rem = dt;
      if (this.spinPhase === 'none') {
        this.spinPhase = 'enter';
        this.spinPhaseT = 0;
      }
      if (this.spinPhase === 'enter') {
        const enterDur = this.spinEnterRig === 'idle' ? 0.24 : 0.18;
        this.spinPhaseT += rem;
        if (this.spinPhaseT >= enterDur) {
          rem = this.spinPhaseT - enterDur;
          this.spinPhase = 'loop';
          this.spinPhaseT = 0;
          this.spinAngle = 0;
        } else {
          rem = 0;
        }
      }
      if (this.spinPhase === 'loop' && rem >= 0) {
        const rev = this.bakedSpin.length >= 48 ? 1.60 : 1.48;
        const prevRev = Math.floor(this.spinAngle);
        const revFrac = this.spinAngle - prevRev;
        if (this.pendingSpinExit && prevRev >= 1 && revFrac < 0.05) {
          this.spinAngle = prevRev;
          this.beginSpinSettle();
          rem = 0;
        } else if (rem > 0) {
          const rampIn = this.spinAngle < 0.12 ? lerp(0.64, 1.0, sStep(0, 0.12, this.spinAngle)) : 1.0;
          const rampOut =
            this.pendingSpinExit && revFrac > 0.78
              ? lerp(1.0, 0.56, sStep(0.78, 1.0, revFrac))
              : 1.0;
          const nextAngle = this.spinAngle + (rem * Math.min(rampIn, rampOut)) / rev;
          this.spinPhaseT += rem;
          if (this.pendingSpinExit && Math.floor(nextAngle) > prevRev) {
            this.spinAngle = Math.floor(nextAngle);
            this.beginSpinSettle();
          } else {
            this.spinAngle = nextAngle;
          }
          rem = 0;
        }
      }
      if (this.spinPhase === 'settle') {
        const exitRig = this.pendingSpinExit ? this.pendingSpinExit.rig : 'idle';
        const settleDur = exitRig === 'idle' ? 0.28 : 0.24;
        this.spinPhaseT += rem;
        if (this.spinPhaseT >= settleDur) {
          const target = this.pendingSpinExit || { logical: 'idle', rig: 'idle' };
          this.logicalPose = target.logical;
          this.rigState = target.rig;
          this.spinPhase = 'none';
          this.spinPhaseT = 0;
          this.pendingSpinExit = null;
          this.spinEyeSquint = 0;
          this.spinBridgeMix = 0;
          this.fadeAlpha = 0;
        }
      }
    }

    renderRigBridgeToSharpBuf(rigState, logicalPose) {
      const prevRig = this.rigState;
      const prevLogical = this.logicalPose;
      this.rigState = rigState;
      this.logicalPose = logicalPose || rigState;
      const pose = this.composePose();
      this.rigState = prevRig;
      this.logicalPose = prevLogical;

      const isCelebrate = rigState === 'happy';
      const gemGlow = isCelebrate ? 1.18 : (rigState === 'sleep' ? 0.42 : 0.86);
      // Rendered at un-floated baseY so caller applies floatPx identically to bakedSpin tiles
      this.renderer.render(this.ssCtx, this.renderSize, pose, {
        bg: null,
        showBones: false,
        showShadow: false,
        padScale: this.padScale,
        baseY: this.baseY,
        outlinePx: this.outlinePx,
        outlineColor: '#5A4478',
        enableAO: true,
        timeSec: this.time,
        gemGlow,
        gemMode: isCelebrate ? 'celebrate' : 'calm',
        unmirrorText: this.mirrorFlag === -1
      });
      const px = this.pixelSize;
      this.downsampleTo(this.sharpCtx, px, px);
      const sharpAmt = px <= 320 ? 0.42 : (px <= 480 ? 0.27 : 0.15);
      this.applyClampedSharpen(this.sharpCtx, px, px, sharpAmt);
      return this.sharpBuf;
    }

    renderSpinFast() {
      if (!this.ensureBakedSpin()) {
        this.spinPhase = 'none';
        this.spinEyeSquint = 0;
        this.spinBridgeMix = 0;
        return false;
      }
      const r = this.renderer;
      const meta = r.spec.spinFrames;
      const count = this.bakedSpin.length;
      const px = this.pixelSize;
      const out = this.ctx;
      const floatPx = (this.floatOffsetCss / Math.max(96, this.displaySize)) * px;
      const sStep = (e0, e1, x) => {
        const v = clamp((x - e0) / (e1 - e0), 0, 1);
        return v * v * (3 - 2 * v);
      };

      let idxA = 0;
      let idxB = 0;
      let blend = 0;
      let dy = 0;
      let sx = 1;
      let sy = 1;
      let rotDeg = 0;
      let swirl = 0;
      let spinAng = 0;
      let bridgeRig = null;
      let bridgeLogical = null;
      let spinWeight = 1;

      if (this.spinPhase === 'enter') {
        const isIdle = this.spinEnterRig === 'idle';
        const dur = isIdle ? 0.24 : 0.18;
        const u = clamp(this.spinPhaseT / dur, 0, 1);
        if (u < 0.58) {
          const k = sStep(0, 0.58, u);
          dy = k * px * 0.013;
          sy = 1 - k * 0.054;
          sx = 1 + k * 0.045;
          rotDeg = 2.3 * k;
        } else {
          const k = sStep(0.58, 1.0, u);
          dy = lerp(px * 0.013, 0, k);
          sy = lerp(0.946, 1.0, k);
          sx = lerp(1.045, 1.0, k);
          rotDeg = lerp(2.3, -1.4, k);
        }
        bridgeRig = this.spinEnterRig;
        bridgeLogical = this.spinEnterLogical;
        if (isIdle) {
          this.spinEyeSquint = sStep(0.04, 0.54, u);
          this.spinBridgeMix = sStep(0.0, 0.56, u);
          spinWeight = sStep(0.52, 1.0, u);
        } else {
          this.spinEyeSquint = 0;
          this.spinBridgeMix = 0;
          spinWeight = sStep(0.24, 1.0, u);
        }
      } else if (this.spinPhase === 'settle') {
        const exitRig = this.pendingSpinExit ? this.pendingSpinExit.rig : 'idle';
        const exitLogical = this.pendingSpinExit ? this.pendingSpinExit.logical : 'idle';
        const isIdle = exitRig === 'idle';
        const dur = isIdle ? 0.28 : 0.24;
        const u = clamp(this.spinPhaseT / dur, 0, 1);
        if (u < 0.36) {
          const k = sStep(0, 0.36, u);
          dy = k * px * 0.014;
          sy = 1 - k * 0.044;
          sx = 1 + k * 0.036;
          rotDeg = lerp(-1.4, 1.1, k);
        } else {
          const k = sStep(0.36, 1.0, u);
          const bounce = Math.sin(k * Math.PI) * (1 - k);
          dy = lerp(px * 0.014, 0, k) - bounce * px * 0.004;
          sy = lerp(0.956, 1.0, k) + bounce * 0.012;
          sx = lerp(1.036, 1.0, k) - bounce * 0.010;
          rotDeg = lerp(1.1, 0, k);
        }
        bridgeRig = exitRig;
        bridgeLogical = exitLogical;
        if (isIdle) {
          this.spinEyeSquint = 1 - sStep(0.34, 1.0, u);
          this.spinBridgeMix = 1 - sStep(0.32, 1.0, u);
          spinWeight = 1 - sStep(0.0, 0.44, u);
        } else {
          this.spinEyeSquint = 0;
          this.spinBridgeMix = 0;
          spinWeight = 1 - sStep(0.0, 0.62, u);
        }
      } else {
        this.spinEyeSquint = 0;
        this.spinBridgeMix = 0;
        const revFrac = ((this.spinAngle % 1) + 1) % 1;
        // Locate neighboring frames via precomputed perceptual arc-length timestamps `u`
        let lo = 0;
        for (let i = count - 1; i >= 0; i -= 1) {
          if (revFrac >= (meta[i].u ?? i / count)) {
            lo = i;
            break;
          }
        }
        const hi = (lo + 1) % count;
        const u0 = meta[lo].u ?? lo / count;
        const u1 = hi === 0 ? 1.0 : (meta[hi].u ?? hi / count);
        const frac = clamp((revFrac - u0) / Math.max(1e-4, u1 - u0), 0, 1);
        if (count >= 48) {
          // Dense RIFE-interpolated turnaround: crisp opaque direct blit without crossfade ghosting
          idxA = frac < 0.5 ? lo : hi;
          idxB = idxA;
          blend = 0;
        } else {
          idxA = lo;
          idxB = hi;
          blend = sStep(0.16, 0.84, frac);
        }
        const air = Math.sin(revFrac * Math.PI);
        const edgeDist = Math.min(revFrac, 1 - revFrac);
        const touchInGate = sStep(0.0, 0.14, this.spinAngle);
        const touchOutGate = this.pendingSpinExit ? 1 - sStep(0.86, 1.0, revFrac) : 1;
        const touch = Math.exp(-Math.pow(edgeDist / 0.06, 2)) * touchInGate * touchOutGate;
        dy = -Math.pow(air, 0.72) * px * 0.025 + touch * px * 0.004;
        sy = 1 + air * 0.015 - touch * 0.018;
        sx = 1 - air * 0.009 + touch * 0.015;
        rotDeg = -Math.cos(revFrac * Math.PI * 2) * 1.4;
        swirl = Math.pow(air, 0.80);
        spinAng = revFrac * Math.PI * 2;
      }

      const pivotX = px * 0.5;
      const pivotY = px * (this.baseY / 1024) + floatPx;
      const scale = px / 1024;
      const drawRibbons = (front) => {
        if (swirl <= 0.08) return;
        out.save();
        out.translate(0, floatPx);
        out.scale(scale, scale);
        out.translate(512, this.baseY);
        out.scale(this.padScale, this.padScale);
        out.translate(-512, -991);
        r.drawSpinSwirlRibbons(out, swirl, spinAng, front);
        out.restore();
      };

      const bridgeCanvas = bridgeRig && spinWeight < 0.995
        ? this.renderRigBridgeToSharpBuf(bridgeRig, bridgeLogical)
        : null;

      out.save();
      out.clearRect(0, 0, px, px);
      out.imageSmoothingEnabled = true;
      out.imageSmoothingQuality = 'high';
      drawRibbons(false);

      // Shared squash/tilt/float matrix eliminates ghost separation between live rig and spin_00
      out.save();
      out.translate(pivotX, pivotY + dy);
      if (rotDeg) out.rotate((rotDeg * Math.PI) / 180);
      if (sx !== 1 || sy !== 1) out.scale(sx, sy);
      out.translate(-pivotX, -(pivotY - floatPx));
      if (bridgeCanvas && spinWeight <= 0.005) {
        out.drawImage(bridgeCanvas, 0, 0);
      } else if (bridgeCanvas && spinWeight < 0.995) {
        // Hold under-layer opaque until 66% mix to avoid translucent dip mid-transition
        if (this.spinPhase === 'enter') {
          out.globalAlpha = sStep(1.0, 0.66, spinWeight);
          out.drawImage(bridgeCanvas, 0, 0);
          out.globalAlpha = spinWeight;
          out.drawImage(this.bakedSpin[0], 0, 0);
        } else {
          const rigWeight = 1 - spinWeight;
          out.globalAlpha = sStep(1.0, 0.66, rigWeight);
          out.drawImage(this.bakedSpin[0], 0, 0);
          out.globalAlpha = rigWeight;
          out.drawImage(bridgeCanvas, 0, 0);
        }
        out.globalAlpha = 1;
      } else if (blend <= 0.01 || idxA === idxB) {
        out.drawImage(this.bakedSpin[idxA], 0, 0);
      } else if (blend >= 0.99) {
        out.drawImage(this.bakedSpin[idxB], 0, 0);
      } else {
        out.globalAlpha = sStep(1.0, 0.50, blend);
        out.drawImage(this.bakedSpin[idxA], 0, 0);
        out.globalAlpha = blend;
        out.drawImage(this.bakedSpin[idxB], 0, 0);
        out.globalAlpha = 1;
      }
      if (spinWeight > 0.35) {
        const cm = (blend < 0.5 ? meta[idxA] : meta[idxB])?.clip;
        if (Array.isArray(cm) && cm.length === 2) {
          out.save();
          out.globalAlpha *= sStep(0.35, 0.85, spinWeight);
          out.scale(scale, scale);
          const gx = 512 + (cm[0] - 512) * this.padScale;
          const gy = this.baseY + (cm[1] - 991) * this.padScale;
          r.drawGeminiGemShimmer(out, gx, gy, 34.0 * this.padScale, this.time, 0.0, 1.05, 0.04, 'celebrate');
          out.restore();
        }
      }
      out.restore();

      drawRibbons(true);
      if (this.fadeAlpha > 0.01) {
        const fa = this.fadeAlpha;
        out.globalAlpha = fa * fa * (3 - 2 * fa);
        out.drawImage(this.fadeBuf, 0, 0);
      }
      out.restore();
      return true;
    }

    setPose(pose) {
      const nextLogical = String(pose || 'idle');
      const rawRig = mapLogicalToRigState(nextLogical);
      const nextRig = this.isMageRig
        ? (rawRig === 'happy' || (rawRig === 'thinking' && nextLogical !== 'error') ? rawRig : 'idle')
        : rawRig;
      const hasClosedSpin = Boolean(this.renderer?.spec?.spinLoopClosed);

      // Graceful front-aligned spin exit for non-urgent transitions (e.g. returning to idle / thinking)
      if (this.rigState === 'spin' && hasClosedSpin && this.spinPhase !== 'none') {
        if (nextRig === 'spin') {
          this.pendingSpinExit = null;
          if (this.spinPhase === 'settle') {
            this.spinPhase = 'enter';
            this.spinPhaseT = 0;
            this.spinEnterRig = 'idle';
            this.spinEnterLogical = 'idle';
          }
          this.logicalPose = nextLogical;
          return;
        }
        const urgent =
          nextLogical === 'drag' ||
          nextLogical === 'error' ||
          nextRig === 'sleep' ||
          nextRig === 'happy';
        if (!urgent) {
          this.pendingSpinExit = { logical: nextLogical, rig: nextRig };
          if (this.spinPhase === 'enter' && this.spinPhaseT < 0.08) {
            const settleDur = nextRig === 'idle' ? 0.28 : 0.24;
            this.spinPhase = 'settle';
            this.spinPhaseT = settleDur * 0.68;
          }
          return;
        }
        this.pendingSpinExit = null;
        this.spinPhase = 'none';
        this.spinPhaseT = 0;
        this.spinEyeSquint = 0;
        this.spinBridgeMix = 0;
      }

      if (nextRig !== this.rigState) {
        this.clearIdleCache();
      }
      if (nextRig !== this.rigState && this.renderer && this.canvas.width > 0) {
        if (nextRig === 'spin' && hasClosedSpin) {
          this.spinEnterRig = this.rigState || 'idle';
          this.spinEnterLogical = this.logicalPose || 'idle';
          this.spinPhase = 'enter';
          this.spinPhaseT = 0;
          this.spinElapsed = 0;
          this.spinAngle = 0;
          this.pendingSpinExit = null;
          this.fadeAlpha = 0;
          this.sp.yaw.v *= 0.25;
          this.sp.headRot.v *= 0.25;
          this.sp.hairMid.v += 28;
          this.sp.hairTip.v += 46;
          this.sp.skirtSwing.v += 32;
        } else {
          const involvesSpin = nextRig === 'spin' || this.rigState === 'spin';
          this.fadeCtx.clearRect(0, 0, this.fadeBuf.width, this.fadeBuf.height);
          this.fadeCtx.drawImage(this.canvas, 0, 0);
          this.fadeAlpha = 1.0;
          this.fadeDuration = involvesSpin ? 0.20 : 0.14;
          this.phase = 0;
          if (nextRig === 'spin') this.spinElapsed = 0;
          if (involvesSpin) {
            this.sp.yaw.v *= 0.25;
            this.sp.headRot.v *= 0.35;
          } else {
            // Inject tiny settle pulse so transitions carry physical life
            this.sp.ahogeTip.v += 95;
            this.sp.earL.v -= 24;
            this.sp.earR.v += 24;
          }
          if (nextRig === 'happy') {
            this.sp.skirtFlip.v += 160;
            this.sp.laceEnergy.v += 45;
            this.sp.hairLift.v += 60;
          }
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

    setZeroGravity(flag) {
      this.zeroGravity = Boolean(flag);
    }

    setUnreadError(flag) {
      this.hasUnreadError = Boolean(flag);
    }

    setNightFactor(val) {
      if (val === null || val === undefined) {
        this.nightOverride = null;
      } else {
        this.nightOverride = clamp(Number(val) || 0, 0, 1);
      }
    }

    getEffectiveNightFactor() {
      if (this.nightOverride !== null) return this.nightOverride;
      const now = new Date();
      const h = now.getHours() + now.getMinutes() / 60;
      if (h >= 22.0 || h < 5.0) return 1.0;
      if (h >= 20.5 && h < 22.0) return (h - 20.5) / 1.5;
      if (h >= 5.0 && h < 6.5) return 1.0 - (h - 5.0) / 1.5;
      return 0.0;
    }

    /** Crisp expressive reaction when colliding with screen edges during throws. */
    notifyImpact(edge = 'floor', speed = 300) {
      const s = clamp((Number(speed) || 300) / 520, 0.45, 1.35);
      const sp = this.sp;
      this.idleFidget = null;
      this.triggerBlinkNow();
      this.cheekBlushL = Math.max(this.cheekBlushL, 0.28 * s);
      this.cheekBlushR = Math.max(this.cheekBlushR, 0.28 * s);
      const dir = edge === 'left' ? 1 : (edge === 'right' ? -1 : (Math.random() < 0.5 ? -1 : 1));
      sp.hatRot.v += dir * 95 * s;
      sp.charmL.v += dir * 210 * s;
      sp.charmR.v += dir * 195 * s;
      sp.earL.v -= 85 * s;
      sp.earR.v += 85 * s;
      sp.starX.v += dir * 165 * s;
      sp.starY.v -= 130 * s;
      sp.starRot.v += dir * 320 * s;
      sp.starSquash.x = Math.min(sp.starSquash.x, 0.85);
    }

    /** Gentle sigh-of-relief settle animation right after landing/coming to rest. */
    notifyLanded(impactSpeed = 240) {
      if (!this.isMageRig) return;
      const s = clamp((Number(impactSpeed) || 240) / 420, 0.5, 1.25);
      this.idleFidget = null;
      this.landSettleT = 0.68;
      this.landSettleBlinkDone = false;
      this.sp.hatY.v += 46 * s;
      this.sp.starY.v -= 55 * s;
    }

    /** Luminous arcane pulse synchronized to each Antigravity PostToolUse step during thinking. */
    notifyToolPulse(isToolError = false) {
      if (!this.isMageRig) return;
      this.toolPulse = 1.0;
      this.toolPulseWarn = Boolean(isToolError);
      this.sp.starY.v -= 64;
      this.sp.starRot.v += isToolError ? -145 : 135;
      this.sp.starSquash.v -= 0.75;
      if (isToolError) {
        this.sp.earL.v -= 68;
        this.sp.earR.v += 68;
      }
    }

    triggerBlinkNow() {
      this.manualBlinkT = 0;
    }

    notifyTalking(durationMs = 2400) {
      if (this.isMageRig) {
        // Gentle brief acknowledgment nod (avoids 3.4s continuous 16rad/s hat jitter that kept idle at 60fps!)
        this.talkingUntil = performance.now() + 420;
        this.sp.headRot.v += (Math.random() < 0.5 ? -1 : 1) * 18;
        return;
      }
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
      sp.sleeveLRot.v += clamp(-lx * 0.075 + ly * 0.085, -130, 145);
      sp.sleeveRRot.v += clamp(-lx * 0.075 - ly * 0.085, -145, 130);
      sp.sleeveLBillow.v += clamp(-lx * 0.13 + ly * 0.06, -200, 200);
      sp.sleeveRBillow.v += clamp(-lx * 0.13 - ly * 0.06, -200, 200);
      sp.armSwing.v += clamp(-lx * 0.095, -160, 160);
      sp.armLift.v += clamp(ly * 0.085, -140, 180);
      sp.footSwing.v += clamp(-lx * 0.12, -190, 190);
      sp.legLRot.v += clamp(-lx * 0.14 + ly * 0.04, -180, 180);
      sp.legRRot.v += clamp(-lx * 0.13 - ly * 0.04, -180, 180);
      sp.starX.v += clamp(-lx * 0.19, -240, 240);
      sp.starY.v += clamp(-ly * 0.16, -210, 210);
      sp.starRot.v += clamp(-lx * 0.24, -260, 260);
    }

    setCursorGaze(gx, gy, dist, mirrorFlag = 1) {
      const m = mirrorFlag === -1 ? -1 : 1;
      const d = Number(dist);
      const safeDist = Number.isFinite(d) ? d : 9999;
      this.lastCursorDist = safeDist;
      const falloff = clamp(1 - Math.max(0, safeDist - 520) / 1100, 0.22, 1.0);
      const nextX = clamp((Number(gx) || 0) * m * falloff, -1, 1);
      const nextY = clamp((Number(gy) || 0) * falloff, -1, 1);
      if (Math.hypot(nextX - this.gazeTarget.x, nextY - this.gazeTarget.y) > 0.015) {
        this.lastCursorActiveTime = this.time;
      }
      this.gazeTarget.x = nextX;
      this.gazeTarget.y = nextY;
      this.gazeTarget.active = safeDist < 1350;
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
      if (this.isMageRig) {
        // Under-brim soft cat ears aligned precisely to `ear_L` (x=325..442, y=187..319) & `ear_R` (x=585..717, y=206..352)
        if (u >= 0.30 && u <= 0.43 && v >= 0.25 && v <= 0.38) return 'L';
        if (u >= 0.58 && u <= 0.70 && v >= 0.27 && v <= 0.40) return 'R';
        return null;
      }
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

    /** Normalized (u, v) center of the floating Star Spirit companion including live spring offset. */
    getStarSpiritNormalizedCenter() {
      const pad = this.padScale || 0.91;
      const st = this.renderer?.spec?.states?.[this.rigState] || this.renderer?.spec?.states?.idle;
      const spM = st?.parts?.star_spirit;
      const homeX = spM ? spM.x + spM.w * 0.5 : 229.23;
      const homeY = spM ? spM.y + spM.h * 0.5 : 484.83;
      const rootX = this.renderer?.spec?.joints?.root?.[0] || 500;
      const rootY = this.renderer?.spec?.joints?.root?.[1] || 990;
      const wx = homeX + this.sp.starX.x;
      const wy = homeY + this.sp.starY.x;
      return {
        u: (rootX + (wx - rootX) * pad) / 1024,
        v: (this.baseY + (wy - rootY) * pad) / 1024
      };
    }

    /** Hit-test the independent floating Star Spirit companion ("Agy Starling") on the celestial-mage rig. */
    hitTestStarSpirit(u, v) {
      if (!this.isMageRig || this.rigState === 'spin') return false;
      const c = this.getStarSpiritNormalizedCenter();
      const du = (u - c.u) / 0.088;
      const dv = (v - c.v) / 0.095;
      return du * du + dv * dv <= 1.0;
    }

    /**
     * Multi-zone body hit-tester for single-click reactions on the celestial-mage rig:
     * returns `{ zone: 'star' | 'ear' | 'cheek' | 'hat' | 'feet', side?: 'L' | 'R' }` or `null`.
     */
    hitTestInteractiveZone(u, v) {
      if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) return null;
      if (this.hitTestStarSpirit(u, v)) return { zone: 'star' };
      const ear = this.hitTestEar(u, v);
      if (ear) return { zone: 'ear', side: ear };
      if (!this.isMageRig) return null;
      // Soft rosy cheeks flanking the mouth/eyes
      if (v >= 0.47 && v <= 0.59) {
        if (u >= 0.34 && u <= 0.465) return { zone: 'cheek', side: 'L' };
        if (u >= 0.515 && u <= 0.64) return { zone: 'cheek', side: 'R' };
      }
      // Oversized cloud-beret wizard hat crown & sweeping side brim corners
      if ((v >= 0.08 && v <= 0.31 && u >= 0.24 && u <= 0.80) ||
          (v >= 0.24 && v <= 0.43 && ((u >= 0.20 && u <= 0.31) || (u >= 0.69 && u <= 0.85)))) {
        return { zone: 'hat', side: u < 0.50 ? 'L' : 'R' };
      }
      // Hovering buckled boots & lower legs
      if (v >= 0.76 && v <= 0.95 && u >= 0.38 && u <= 0.60) {
        return { zone: 'feet', side: u < 0.49 ? 'L' : 'R' };
      }
      return null;
    }

    /** Playful jelly-bounce + twirl on the Star Spirit companion; mage immediately glances over & smiles! */
    pokeStarSpirit(strength = 1.0, uHint = null, vHint = null) {
      if (!this.isMageRig) return false;
      const s = clamp(Number(strength) || 1.0, 0.45, 1.45);
      const sp = this.sp;
      const isPoke = s >= 0.9;
      this.idleFidget = null;
      this.starJoy = clamp(Math.max(this.starJoy, isPoke ? 1.0 : 0.68), 0, 1);
      this.starGlanceT = Math.max(this.starGlanceT, isPoke ? 1.25 : 0.72);
      if (isPoke) this.starRippleT = 0.001;
      sp.starY.v -= (isPoke ? 230 : 125) * s;
      sp.starX.v += (isPoke ? -65 : (Math.random() < 0.5 ? -48 : 48)) * s;
      sp.starRot.v += (isPoke ? 690 : (Math.random() < 0.5 ? -240 : 240)) * s;
      sp.starSquash.x = Math.min(sp.starSquash.x, isPoke ? 0.82 : 0.90);
      sp.starSquash.v -= (isPoke ? 2.6 : 1.4) * s;
      // Mage turns gently toward the Star Spirit with a fond warm blush
      sp.headRot.v -= 28 * s;
      sp.earL.v -= 55 * s;
      this.cheekBlushL = Math.max(this.cheekBlushL, isPoke ? 0.38 : 0.20);
      this.cheekBlushR = Math.max(this.cheekBlushR, isPoke ? 0.28 : 0.14);
      if (typeof this.onStarInteract === 'function') {
        const c = this.getStarSpiritNormalizedCenter();
        this.onStarInteract(uHint ?? c.u, vHint ?? c.v, isPoke);
      }
      return true;
    }

    /** Shy soft cheek poke -> gentle opposite head lean, localized warm peach blush bloom & quick blink. */
    pokeCheek(side = 'L', strength = 1.0, uHint = null, vHint = null) {
      if (!this.isMageRig) return false;
      const s = clamp(Number(strength) || 1.0, 0.5, 1.4);
      const dir = side === 'R' ? -1 : 1; // poke left -> lean slightly right (+1)
      this.idleFidget = null;
      this.cheekShyT = Math.max(this.cheekShyT, 1.35 * s);
      this.cheekShyDir = dir;
      if (side === 'L') {
        this.cheekBlushL = Math.max(this.cheekBlushL, 0.92);
        this.cheekBlushR = Math.max(this.cheekBlushR, 0.42);
      } else {
        this.cheekBlushR = Math.max(this.cheekBlushR, 0.92);
        this.cheekBlushL = Math.max(this.cheekBlushL, 0.42);
      }
      this.sp.headRot.v += dir * 68 * s;
      this.sp.yaw.v += dir * 1.45 * s;
      this.sp.earL.v -= 48 * s;
      this.sp.earR.v += 48 * s;
      this.sp.hairMid.v += dir * 48 * s;
      this.triggerBlinkNow();
      if (typeof this.onPartInteract === 'function') {
        this.onPartInteract('cheek', side, uHint ?? (side === 'L' ? 0.40 : 0.58), vHint ?? 0.53);
      }
      return true;
    }

    /** Tap wizard hat crown -> plush upward hat bounce, tilted settle, wild star-charm swing & ear perk! */
    pokeHat(side = 'L', strength = 1.0, uHint = null, vHint = null) {
      if (!this.isMageRig) return false;
      const s = clamp(Number(strength) || 1.0, 0.5, 1.4);
      const dir = side === 'R' ? -1 : 1;
      this.idleFidget = null;
      this.sp.hatY.v -= 135 * s;
      this.sp.hatRot.v += dir * 78 * s;
      this.sp.charmL.v += dir * 185 * s;
      this.sp.charmR.v -= dir * 175 * s;
      this.sp.earL.v -= 115 * s;
      this.sp.earR.v += 115 * s;
      this.sp.headY.v += 28 * s;
      this.sp.hairLift.v += 42 * s;
      this.triggerBlinkNow();
      if (typeof this.onPartInteract === 'function') {
        this.onPartInteract('hat', side, uHint ?? 0.50, vHint ?? 0.20);
      }
      return true;
    }

    /** Tap hovering boots -> single clicked leg kicks playfully outward from its own hip + soft skirt ripple! */
    pokeFeet(side = 'L', strength = 1.0, uHint = null, vHint = null) {
      if (!this.isMageRig) return false;
      const s = clamp(Number(strength) || 1.0, 0.5, 1.4);
      const isLeft = side !== 'R';
      const dir = isLeft ? 1 : -1;
      this.idleFidget = null;
      if (isLeft) {
        // Left leg kicks gently outward (+deg CW) with soft knee tuck; right leg counter-balances calmly
        this.sp.legLRot.v += 145 * s;
        this.sp.legLLift.v += 36 * s;
        this.sp.legRRot.v += 22 * s;
      } else {
        // Right leg kicks gently outward (-deg CCW) with soft knee tuck; left leg counter-balances calmly
        this.sp.legRRot.v -= 145 * s;
        this.sp.legRLift.v += 36 * s;
        this.sp.legLRot.v -= 22 * s;
      }
      this.sp.footKick.v += 42 * s;
      this.sp.footSwing.v += dir * 75 * s;
      this.sp.skirtSwing.v += dir * 56 * s;
      this.sp.skirtFlip.v += 78 * s;
      this.sp.laceEnergy.v += 18 * s;
      this.sp.headRot.v -= dir * 15 * s;
      if (typeof this.onPartInteract === 'function') {
        this.onPartInteract('feet', isLeft ? 'L' : 'R', uHint ?? (isLeft ? 0.45 : 0.54), vHint ?? 0.85);
      }
      return true;
    }

    /** Trigger a specific (or weighted-random) autonomous idle micro-behavior on celestial-mage. */
    triggerIdleFidget(preferredKind = '') {
      if (!this.isMageRig) return null;
      const table = [
        { kind: 'star_glance', w: 28, dur: 2.65 },
        { kind: 'double_blink', w: 18, dur: 0.78 },
        { kind: 'ear_twitch', w: 18, dur: 1.25 },
        { kind: 'foot_dangle', w: 16, dur: 3.45 },
        { kind: 'hat_settle', w: 12, dur: 1.95 },
        { kind: 'curious_scan', w: 8, dur: 2.45 }
      ];
      let chosen = preferredKind ? table.find((e) => e.kind === preferredKind) : null;
      if (!chosen) {
        const pool = table.filter((e) => e.kind !== this.lastFidgetKind);
        const total = pool.reduce((acc, e) => acc + e.w, 0);
        let r = Math.random() * total;
        chosen = pool[pool.length - 1];
        for (const entry of pool) {
          r -= entry.w;
          if (r <= 0) {
            chosen = entry;
            break;
          }
        }
      }
      const side = Math.random() < 0.5 ? -1 : 1;
      this.idleFidget = { kind: chosen.kind, t: 0, dur: chosen.dur, side, sparkleSent: false };
      this.lastFidgetKind = chosen.kind;
      this.nextFidgetIn = 16 + Math.random() * 16;
      if (chosen.kind === 'ear_twitch') {
        if (side < 0) this.sp.earL.v -= 165;
        else this.sp.earR.v += 165;
      } else if (chosen.kind === 'hat_settle') {
        this.sp.hatY.v += 56;
        this.sp.hatRot.v += side * 24;
        this.sp.charmL.v -= side * 52;
        this.sp.charmR.v -= side * 46;
      } else if (chosen.kind === 'star_glance') {
        this.sp.starY.v -= 78;
        this.sp.starRot.v += 115;
        this.sp.starSquash.v -= 0.7;
      }
      return this.idleFidget.kind;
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

      // Gentle crown petting zone -> silky continuous crescent-eye squint (+ soft hat squash on mage rig)
      const inPetZone = this.isMageRig
        ? (u >= 0.34 && u <= 0.66 && v >= 0.10 && v <= 0.37)
        : (u >= 0.41 && u <= 0.59 && v >= 0.14 && v <= 0.36);
      if (inPetZone) {
        sp.ahogeBase.v += fx * 0.95;
        sp.ahogeTip.v += fx * 1.45;
        sp.hatRot.v += fx * 0.18;
        sp.hatY.v += Math.abs(fx) * 0.09 + Math.max(0, fy) * 0.22;
        sp.charmL.v -= fx * 0.52;
        sp.charmR.v -= fx * 0.48;
        sp.bangsRot.v += fx * 0.20;
        const stroke = Math.abs(du) + Math.abs(dv) * 0.45;
        this.petHappiness = clamp(this.petHappiness + stroke * 3.1, 0, 1);
        this.petHoldT = Math.max(this.petHoldT, 0.52);
        this.idleFidget = null;
        const dir = du > 0.004 ? 1 : du < -0.004 ? -1 : 0;
        if (dir !== 0) {
          this.petMoveAcc += Math.abs(du);
          if (this.brush.lastDir !== 0 && dir !== this.brush.lastDir && this.petMoveAcc > 0.055) {
            this.petHappiness = clamp(this.petHappiness + 0.10, 0, 1);
            this.petHoldT = 0.68;
            this.petMoveAcc = 0;
            const heartInterval = this.petDeep > 0.45 ? 0.55 : 0.85;
            if (this.petCooldown <= 0 && typeof this.onPettingHeart === 'function') {
              this.petCooldown = heartInterval;
              this.onPettingHeart(u, v, this.petDeep > 0.45);
            }
            if (this.isMageRig && this.petDeep > 0.35) {
              this.sp.starY.v -= 68;
              this.sp.starRot.v += dir * 135;
            }
          }
          this.brush.lastDir = dir;
        }
        return;
      }

      // Star Spirit companion brush reflex (gentle bob + happy tilt when cursor sweeps across it)
      if (this.isMageRig && this.brush.starCool <= 0 && this.hitTestStarSpirit(u, v)) {
        this.pokeStarSpirit(clamp(0.55 + Math.abs(fx) * 0.0022, 0.55, 0.84), u, v);
        this.brush.starCool = 0.38;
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

      // Wide mage bell sleeves brush interaction (left & right sleeves respond independently to cursor sweeps!)
      if (this.isMageRig) {
        if (v >= 0.56 && v <= 0.78 && u >= 0.14 && u <= 0.36) {
          sp.sleeveLRot.v += clamp(fx * 0.42 - fy * 0.55, -110, 110);
          sp.sleeveLBillow.v += clamp(fx * 0.95, -165, 165);
          sp.laceEnergy.v += clamp(Math.abs(fx) * 0.18, 0, 22);
        } else if (v >= 0.58 && v <= 0.85 && u >= 0.58 && u <= 0.86) {
          sp.sleeveRRot.v += clamp(fx * 0.42 + fy * 0.55, -110, 110);
          sp.sleeveRBillow.v += clamp(fx * 0.95, -165, 165);
          sp.laceEnergy.v += clamp(Math.abs(fx) * 0.18, 0, 22);
        }
      }

      // Double creamy-white Lolita / crescent mage bell skirt sweep -> lively local ruffle flip!
      if (v >= 0.64 && v <= 0.96 && u >= 0.24 && u <= 0.76) {
        sp.skirtSwing.v += fx * 1.1;
        sp.skirtFlip.v += clamp(Math.abs(fx) * 1.45 - fy * 0.9, -90, 210);
        sp.skirtFlare.v += clamp(Math.abs(fx) * 0.0038, 0, 0.55);
        sp.laceEnergy.v += clamp(Math.abs(fx) * 0.36, 0, 38);
      }
    }

    step(dtRaw, nowMs = performance.now()) {
      // Allow up to 0.25s per tick so 6fps calm-idle (166ms interval) advances breath phase & springs at true 1x wall-clock speed!
      // (AgyPhysics.stepSpring1D internally sub-steps at <= 4ms for unconditional numerical stability.)
      const dt = Math.min(Math.max(Number(dtRaw) || 0.016, 0.001), 0.25);
      this.time += dt;
      this.laceClock += dt * (4.4 + clamp(this.sp.laceEnergy.x * 0.32, 0, 7.2));

      const core = this.activeCore || Core;
      const act = core.ACTIONS[this.rigState] || core.ACTIONS.idle;
      const rate = this.logicalPose === 'working'
        ? (this.isMageRig && this.rigState === 'thinking' ? 1.12 : 1.24)
        : (this.logicalPose === 'drag' ? 0.85 : 1.0);
      this.phase = (this.phase + (dt * rate) / act.duration) % 1;
      if (this.rigState === 'spin') this.advanceSpinState(dt);

      if (this.fadeAlpha > 0) this.fadeAlpha = Math.max(0, this.fadeAlpha - dt / (this.fadeDuration || 0.14));
      if (this.brush.earLCool > 0) this.brush.earLCool = Math.max(0, this.brush.earLCool - dt);
      if (this.brush.earRCool > 0) this.brush.earRCool = Math.max(0, this.brush.earRCool - dt);
      if (this.brush.starCool > 0) this.brush.starCool = Math.max(0, this.brush.starCool - dt);
      if (this.petCooldown > 0) this.petCooldown = Math.max(0, this.petCooldown - dt);
      if (this.earHoldL > 0) this.earHoldL = Math.max(0, this.earHoldL - dt * 1.35);
      if (this.earHoldR > 0) this.earHoldR = Math.max(0, this.earHoldR - dt * 1.65);
      if (this.earGlanceT > 0) this.earGlanceT = Math.max(0, this.earGlanceT - dt);
      if (this.starJoy > 0) this.starJoy = Math.max(0, this.starJoy - dt * 0.72);
      if (this.starGlanceT > 0) this.starGlanceT = Math.max(0, this.starGlanceT - dt);
      if (this.starRippleT > 0) {
        this.starRippleT += dt * 1.35;
        if (this.starRippleT >= 1.0) this.starRippleT = 0;
      }
      if (this.cheekBlushL > 0) this.cheekBlushL = Math.max(0, this.cheekBlushL - dt * 0.52);
      if (this.cheekBlushR > 0) this.cheekBlushR = Math.max(0, this.cheekBlushR - dt * 0.52);
      if (this.cheekShyT > 0) this.cheekShyT = Math.max(0, this.cheekShyT - dt);
      if (this.toolPulse > 0) this.toolPulse = Math.max(0, this.toolPulse - dt * 1.32);
      if (this.landSettleT > 0) {
        this.landSettleT = Math.max(0, this.landSettleT - dt);
        if (!this.landSettleBlinkDone && this.landSettleT <= 0.50) {
          this.landSettleBlinkDone = true;
          this.triggerBlinkNow();
        }
      }
      const wantErrorMood =
        this.isMageRig &&
        this.rigState === 'idle' &&
        this.petSmooth < 0.08 &&
        (this.logicalPose === 'error' || this.hasUnreadError);
      this.errorMood = lerp(this.errorMood, wantErrorMood ? 1 : 0, 1 - Math.exp(-dt * (wantErrorMood ? 5.2 : 6.8)));
      if (!wantErrorMood && this.errorMood < 0.004) this.errorMood = 0;
      if (this.petHoldT > 0) {
        this.petHoldT = Math.max(0, this.petHoldT - dt);
        this.petDuration = Math.min(4.5, this.petDuration + dt);
      } else {
        this.petHappiness = Math.max(0, this.petHappiness - dt * 1.25);
        this.petDuration = Math.max(0, this.petDuration - dt * 1.6);
      }
      const petTau = this.petHappiness >= this.petSmooth ? 0.14 : 0.16;
      this.petSmooth = lerp(this.petSmooth, this.petHappiness, 1 - Math.exp(-dt / petTau));
      if (this.petHappiness <= 0 && this.petSmooth > 0) {
        this.petSmooth = Math.max(0, this.petSmooth - dt * 0.18);
      }
      if (this.petSmooth < 0.0008 && this.petHappiness <= 0) this.petSmooth = 0;
      const targetPetDeep = clamp((this.petDuration - 1.10) / 1.00, 0, 1) * clamp(this.petSmooth * 1.4, 0, 1);
      this.petDeep = lerp(this.petDeep, targetPetDeep, 1 - Math.exp(-dt * 4.5));
      if (this.petSmooth === 0 && this.petDeep < 0.005) this.petDeep = 0;
      const petCurve = this.petSmooth * this.petSmooth * (3 - 2 * this.petSmooth);
      this.errorShake = Math.max(0, this.errorShake - dt * 1.35);

      // Autonomous Idle Micro-Behavior scheduler (celestial-mage only, strictly yields to user interactions)
      const fidgetAllowed =
        this.isMageRig &&
        this.rigState === 'idle' &&
        this.logicalPose === 'idle' &&
        this.petSmooth < 0.04 &&
        this.starGlanceT <= 0.01 &&
        this.cheekShyT <= 0.01 &&
        Math.hypot(this.localVx, this.localVy) < 35;
      if (!fidgetAllowed) {
        this.idleFidget = null;
      } else if (this.idleFidget) {
        this.idleFidget.t += dt;
        if (this.idleFidget.kind === 'star_glance' && !this.idleFidget.sparkleSent && this.idleFidget.t >= this.idleFidget.dur * 0.42) {
          this.idleFidget.sparkleSent = true;
          this.sp.starY.v -= 86;
          this.sp.starRot.v += 165;
          if (typeof this.onStarInteract === 'function') {
            const c = this.getStarSpiritNormalizedCenter();
            this.onStarInteract(c.u, c.v, false);
          }
        }
        if (this.idleFidget.kind === 'ear_twitch' && !this.idleFidget.sparkleSent && this.idleFidget.t >= 0.36) {
          this.idleFidget.sparkleSent = true;
          if (this.idleFidget.side < 0) this.sp.earL.v -= 130;
          else this.sp.earR.v += 130;
        }
        if (this.idleFidget.t >= this.idleFidget.dur) {
          this.idleFidget = null;
        }
      } else {
        this.nextFidgetIn -= dt;
        if (this.nextFidgetIn <= 0) {
          const cursorIdle = this.time - this.lastCursorActiveTime > 6.5;
          this.triggerIdleFidget(cursorIdle && Math.random() < 0.25 ? 'curious_scan' : '');
        }
      }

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
      const speedTotal = Math.hypot(vx, vy);
      const fallSpeed = Math.max(0, vy);
      const riseSpeed = Math.max(0, -vy);
      const talking = nowMs < this.talkingUntil;
      const targetWindSquint = this.isMageRig && speedTotal > 540
        ? clamp((speedTotal - 540) / 880, 0, 0.44)
        : 0;
      this.windSquint = lerp(this.windSquint, targetWindSquint, 1 - Math.exp(-dt * (targetWindSquint > this.windSquint ? 12.0 : 8.0)));
      if (targetWindSquint === 0 && this.windSquint < 0.004) this.windSquint = 0;

      const em = this.isMageRig ? this.errorMood : 0;
      const zgIdle = this.isMageRig && this.zeroGravity && this.rigState === 'idle' && !isDangling && speedTotal < 90;
      this.zgBlend = lerp(this.zgBlend, zgIdle ? 1 : 0, 1 - Math.exp(-dt * 4.5));
      if (!zgIdle && this.zgBlend < 0.004) this.zgBlend = 0;
      if (zgIdle && this.zgBlend > 0.996) this.zgBlend = 1;

      // Physically driven target offsets (converge strictly to 0 at rest — zero artificial jitter!
      // Periodic calm zero-G drift is superimposed analytically in `composePose()` so springs settle cleanly to 0!)
      const tHeadRot = clamp(-vx * 0.0085 - ax * 0.0014 + Math.sin(this.time * 3.6) * 3.1 * petCurve - em * 2.8, -11, 11);
      const tHeadY = clamp(vy * 0.005 + ay * 0.0008 + (talking ? -Math.abs(Math.sin(this.time * 16)) * 2.2 : 0) + petCurve * 2.6 + em * 1.4, -7, 8);
      const tHairMid = clamp(-vx * 0.022 - ax * 0.0032, -26, 26);
      const tHairLift = clamp(fallSpeed * 0.028 - riseSpeed * 0.015 + ay * 0.0022, -18, 34);
      const tHairFlare = clamp(fallSpeed * 0.000062 + speedH * 0.000018 - riseSpeed * 0.000024, -0.022, 0.072);
      const tSideSpread = clamp(fallSpeed * 0.012 + speedH * 0.0028, 0, 12.5);
      const tSideL = clamp(-vx * 0.011 - ax * 0.0015 + tSideSpread, -14, 17);
      const tSideR = clamp(-vx * 0.011 - ax * 0.0015 - tSideSpread, -17, 14);
      const tBangsRot = clamp(-vx * 0.0042 - ax * 0.0006, -5.0, 5.0);
      const tBangsLift = clamp(fallSpeed * 0.0085 - riseSpeed * 0.0035, -2.5, 9.5);
      const tEarDroop = clamp(fallSpeed * 0.0048 + (isDangling ? 2.4 : 0) + petCurve * 4.4 + this.windSquint * 7.5 + em * 9.5, -3.5, 13.5);
      const tSkirtSwing = clamp(-vx * 0.026 - ax * 0.0034, -30, 30);
      const tSkirtFlare = clamp(fallSpeed * 0.00016 + speedH * 0.000038 - riseSpeed * 0.000062, -0.058, 0.165);
      const tSkirtFlip = clamp(fallSpeed * 0.044 - riseSpeed * 0.024 + ay * 0.0034 + speedH * 0.009, -24, 45);
      const tLaceEnergy = clamp((speedH * 0.010 + fallSpeed * 0.020) - 0.8, 0, 16.5);
      const tArmLift = isDangling ? clamp(16.0 + fallSpeed * 0.020 - riseSpeed * 0.012, 6, 32) : clamp(fallSpeed * 0.012, 0, 14);
      const tArmSwing = clamp(-vx * 0.018 - ax * 0.0024, -22, 22);
      const tFootSwing = isDangling
        ? clamp(-vx * 0.024 - ax * 0.0032 + Math.sin(this.time * 3.1) * 5.2, -24, 24)
        : 0;
      const tDragFootKick = isDangling ? (0.5 + 0.5 * Math.sin(this.time * 3.1)) * 2.4 : 0;

      // True independent left/right leg targets (leisurely, unhurried anti-phase swing when carried — ~2.0s full cycle!)
      const dragWave = Math.sin(this.time * 3.1);
      const tDragLegL = isDangling ? (dragWave > 0 ? dragWave * 9.2 : dragWave * 2.6) : 0;
      const tDragLegR = isDangling ? (dragWave < 0 ? dragWave * 9.2 : dragWave * 2.6) : 0;
      const tDragLiftL = isDangling ? Math.max(0, dragWave) * 3.2 : 0;
      const tDragLiftR = isDangling ? Math.max(0, -dragWave) * 3.2 : 0;
      const dragTrail = clamp(-vx * 0.020 - ax * 0.0022, -14, 14);

      // Evaluate smooth envelope for active idle micro-behavior + shy cheek + star-spirit glance targets
      let fYaw = 0;
      let fPitch = 0;
      let fHeadRot = 0;
      let fFootSwing = 0;
      let fFootKick = 0;
      let fLegLRot = 0;
      let fLegRRot = 0;
      let fLegLLift = 0;
      let fLegRLift = 0;
      let fStarX = 0;
      let fStarY = 0;
      let fHatY = 0;
      if (this.idleFidget) {
        const fu = clamp(this.idleFidget.t / this.idleFidget.dur, 0, 1);
        const fEnv = Math.sin(fu * Math.PI);
        const fSmooth = fEnv * fEnv;
        const fSide = this.idleFidget.side || 1;
        switch (this.idleFidget.kind) {
          case 'star_glance':
            fYaw = -0.46 * fSmooth;
            fPitch = 0.08 * fSmooth;
            fHeadRot = -4.8 * fSmooth;
            fStarX = 14.0 * fSmooth;
            fStarY = -12.0 * fSmooth;
            break;
          case 'ear_twitch':
            fYaw = fSide * 0.18 * fSmooth;
            fHeadRot = fSide * 2.4 * fSmooth;
            break;
          case 'foot_dangle': {
            // Leisurely cloud-swing dangling: one gentle sway left, then one gentle sway right over 3.45s!
            const alt = Math.sin(fu * Math.PI * 2.0) * fSide;
            fLegLRot = (alt > 0 ? alt * 8.2 : alt * 2.2) * fEnv;
            fLegRRot = (alt < 0 ? alt * 8.2 : alt * 2.2) * fEnv;
            fLegLLift = Math.max(0, alt) * 2.8 * fEnv;
            fLegRLift = Math.max(0, -alt) * 2.8 * fEnv;
            fFootSwing = alt * 2.8 * fEnv;
            break;
          }
          case 'hat_settle':
            fHatY = Math.sin(fu * Math.PI * 2.0) * 4.5 * fEnv;
            fPitch = 0.08 * fSmooth;
            break;
          case 'curious_scan':
            fYaw = fSide * 0.44 * fSmooth;
            fPitch = -0.07 * fSmooth;
            fHeadRot = fSide * 2.8 * fSmooth;
            break;
          default:
            break;
        }
      }
      const starGlanceW = clamp(this.starGlanceT / 0.42, 0, 1);
      const shyW = clamp(this.cheekShyT / 0.48, 0, 1);
      const tHeadRotFull = clamp(tHeadRot + fHeadRot - starGlanceW * 5.2 + shyW * this.cheekShyDir * 5.6, -13, 13);
      const tFootSwingFull = clamp(tFootSwing + fFootSwing, -24, 24);

      const sp = this.sp;
      const basePreview = core.evaluateState(this.rigState, this.phase);
      const hasChoreoYaw = Number.isFinite(basePreview.poseYaw);
      const hasChoreoPitch = Number.isFinite(basePreview.posePitch);
      // Respect expressive choreographed 2.5D head turns during showcase poses; softly track cursor at rest
      const idleBiasYaw = hasChoreoYaw
        ? basePreview.poseYaw
        : (this.rigState === 'thinking' ? 0.34 : (this.rigState === 'happy' ? Math.sin(this.phase * Math.PI * 2) * 0.42 : 0.24 + Math.sin(this.time * 0.85) * 0.14));
      const isSpinning = this.rigState === 'spin';
      const gazeYawW = isSpinning
        ? 0.0
        : (this.isMageRig
            ? (this.rigState === 'thinking' ? 0.14 : 0.72)
            : (hasChoreoYaw ? 0.16 : 0.78));
      const rawTargetYaw = (this.gazeTarget.active ? this.gazeCur.x * gazeYawW + idleBiasYaw * (1 - gazeYawW) : idleBiasYaw) + clamp(vx * 0.00042, -0.35, 0.35);
      const starYawBlend = this.rigState === 'thinking' ? 0 : starGlanceW * 0.72;
      const targetYaw = clamp(
        lerp(rawTargetYaw + fYaw + shyW * this.cheekShyDir * 0.32, -0.62, starYawBlend),
        -0.90,
        0.90
      );
      const idleBiasPitch = hasChoreoPitch
        ? basePreview.posePitch
        : (this.rigState === 'thinking' ? -0.18 : 0.04);
      const gazePitchW = isSpinning
        ? 0.0
        : (this.isMageRig
            ? (this.rigState === 'thinking' ? 0.10 : 0.44)
            : (hasChoreoPitch ? 0.14 : 0.64));
      const targetPitch = clamp(
        (this.gazeTarget.active ? this.gazeCur.y * gazePitchW + idleBiasPitch * (1 - gazePitchW) : idleBiasPitch)
        + clamp(vy * 0.00028, -0.25, 0.30)
        + (isSpinning ? 0 : petCurve * 0.22)
        + fPitch
        + starGlanceW * 0.10,
        -0.68,
        0.68
      );
      const yawOmega = isSpinning ? 17.5 : (this.isMageRig ? 5.8 : (hasChoreoYaw ? 10.5 : 8.2));
      const yawZeta = isSpinning ? 0.88 : (this.isMageRig ? 0.86 : 0.74);
      P.stepSpring1D(sp.yaw, targetYaw, yawOmega, yawZeta, dt, -1, 1);
      P.stepSpring1D(sp.pitch, targetPitch, isSpinning ? 15.0 : (this.isMageRig ? 6.4 : (hasChoreoPitch ? 11.2 : 8.6)), isSpinning ? 0.86 : (this.isMageRig ? 0.86 : 0.76), dt, -0.85, 0.85);
      P.stepSpring1D(sp.bodyYaw, sp.yaw.x * 0.56, 6.8, 0.80, dt, -0.68, 0.68);
      P.stepSpring1D(sp.headRot, tHeadRotFull, 12.5, 0.62, dt, -14, 14);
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
      // Playful springier 2-stage teardrop ahoge & mage wizard-hat / hanging star charm pendulums
      P.stepSpring1D(sp.ahogeBase, clamp(-vx * 0.014 - sp.headRot.x * 0.85, -18, 18), 11.2, 0.36, dt, -24, 24);
      P.stepSpring1D(sp.ahogeTip, sp.ahogeBase.x * 1.35, 8.6, 0.32, dt, -34, 34);
      P.stepSpring1D(sp.hatRot, clamp(-vx * 0.008 - ax * 0.0014 - sp.headRot.x * 0.25 - em * 4.2 - this.windSquint * 5.5 * Math.sign(vx || 1), -12, 12), 10.2, 0.46, dt, -14, 14);
      P.stepSpring1D(sp.hatY, clamp(-riseSpeed * 0.018 + fallSpeed * 0.012 + ay * 0.0012 + petCurve * 4.5 + fHatY + em * 3.6 - this.windSquint * 4.0, -13, 10), 12.2, 0.48, dt, -14, 12);
      const tCharm = clamp(-vx * 0.022 - ax * 0.0042 - sp.hatRot.v * 0.18, -24, 24);
      P.stepSpring1D(sp.charmL, tCharm, 12.4, 0.26, dt, -26, 26);
      P.stepSpring1D(sp.charmR, tCharm * 0.94, 11.8, 0.27, dt, -26, 26);
      // Snappy plush cat ears (lower damping lets poked/brushed ears quiver naturally; thinking left ear holds a lively perk)
      const holdTargetL = this.rigState === 'thinking' ? this.earHoldL * 14.5 : -this.earHoldL * 9.5;
      const holdTargetR = this.earHoldR * 10.5;
      P.stepSpring1D(sp.earL, -tEarDroop + holdTargetL - ax * 0.0005, 14.8, 0.29, dt, -17.5, 20.5);
      P.stepSpring1D(sp.earR, tEarDroop + holdTargetR - ax * 0.0005, 14.8, 0.29, dt, -16.5, 18.5);
      // Crisp billowing bell-skirt, lace ruffles & flowing mage wide sleeves
      P.stepSpring1D(sp.skirtSwing, tSkirtSwing + fFootSwing * 0.45, 11.8, 0.50, dt, -36, 36);
      P.stepSpring1D(sp.skirtFlare, tSkirtFlare, 12.6, 0.50, dt, -0.064, 0.175);
      P.stepSpring1D(sp.skirtFlip, tSkirtFlip, 13.2, 0.46, dt, -26, 48);
      P.stepSpring1D(sp.laceEnergy, tLaceEnergy, 8.5, 0.72, dt, 0, 19);
      // Coupled wide-sleeve arm rotation & soft cuff fabric billowing physics
      const tSleeveLRot = clamp(
        (isDangling ? 10.5 : 0) + fallSpeed * 0.015 - riseSpeed * 0.008 - vx * 0.0095 - ax * 0.0014,
        -13,
        17
      );
      const tSleeveRRot = clamp(
        (isDangling ? -10.5 : 0) - fallSpeed * 0.015 + riseSpeed * 0.008 - vx * 0.0095 - ax * 0.0014,
        -17,
        13
      );
      const tSleeveLBillow = clamp(-vx * 0.022 - ax * 0.0030 - fallSpeed * 0.016, -26, 26);
      const tSleeveRBillow = clamp(-vx * 0.022 - ax * 0.0030 + fallSpeed * 0.016, -26, 26);
      P.stepSpring1D(sp.sleeveLRot, tSleeveLRot, 11.4, 0.46, dt, -16, 20);
      P.stepSpring1D(sp.sleeveRRot, tSleeveRRot, 11.4, 0.46, dt, -20, 16);
      P.stepSpring1D(sp.sleeveLBillow, tSleeveLBillow, 10.6, 0.42, dt, -30, 30);
      P.stepSpring1D(sp.sleeveRBillow, tSleeveRBillow, 10.6, 0.42, dt, -30, 30);
      // Dangling limbs during lift/throw (clamped tightly so shoulder caps stay hidden behind collar ruffles)
      P.stepSpring1D(sp.armLift, clamp(tArmLift, -6, 24), 12.2, 0.50, dt, -8, 25);
      P.stepSpring1D(sp.armSwing, clamp(tArmSwing, -16, 16), 11.0, 0.48, dt, -18, 18);
      P.stepSpring1D(sp.footSwing, clamp(tFootSwingFull, -16, 16), 9.8, 0.44, dt, -18, 18);
      P.stepSpring1D(sp.footKick, clamp(fFootKick + tDragFootKick, 0, 10), 14.5, 0.44, dt, -2, 12);
      // Independent left/right hip pendulum springs (gentle low-frequency float with smooth damping, zero jitter!)
      const tLegLRot = clamp(dragTrail + tDragLegL + fLegLRot, -7, 19);
      const tLegRRot = clamp(dragTrail + tDragLegR + fLegRRot, -19, 7);
      P.stepSpring1D(sp.legLRot, tLegLRot, 6.8, 0.56, dt, -7.5, 20.5);
      P.stepSpring1D(sp.legRRot, tLegRRot, 7.3, 0.57, dt, -20.5, 7.5);
      P.stepSpring1D(sp.legLLift, clamp(tDragLiftL + fLegLLift, 0, 6.5), 8.6, 0.60, dt, -1, 7.5);
      P.stepSpring1D(sp.legRLift, clamp(tDragLiftR + fLegRLift, 0, 6.5), 9.0, 0.60, dt, -1, 7.5);
      // Independent lightweight Star Spirit spring (lags softly behind drags/throws & worried quiver on error!)
      const errStarX = em > 0.01 ? Math.sin(this.time * 24.0) * 3.2 * em : 0;
      const errStarY = em > 0.01 ? Math.cos(this.time * 19.0) * 2.2 * em : 0;
      const tStarX = clamp(-vx * 0.042 - ax * 0.0045 + fStarX + errStarX, -42, 42);
      const tStarY = clamp(-vy * 0.036 - ay * 0.0035 + fStarY + errStarY - this.starJoy * 10.0 - this.petDeep * 8.0, -48, 36);
      const tStarRot = clamp(-vx * 0.025 + this.petDeep * Math.sin(this.time * 8.5) * 14.0 + Math.sin(this.time * 22.0) * 7.5 * em, -32, 32);
      P.stepSpring1D(sp.starX, tStarX, 7.6, 0.44, dt, -52, 52);
      P.stepSpring1D(sp.starY, tStarY, 8.2, 0.42, dt, -58, 44);
      P.stepSpring1D(sp.starRot, tStarRot, 9.2, 0.36, dt, -420, 420);
      P.stepSpring1D(sp.starSquash, 1.0, 15.5, 0.34, dt, 0.76, 1.24);
      P.stepSpring1D(sp.dangleMix, isDangling ? 1 : 0, 14.0, 0.82, dt, 0, 1);
    }

    composePose() {
      const core = this.activeCore || Core;
      const base = core.evaluateState(this.rigState, this.phase);
      const sp = this.sp;
      const errJit = this.errorShake > 0.01 ? Math.sin(this.time * 48) * 3.2 * this.errorShake : 0;

      const p = { ...base };
      p.talking = performance.now() < this.talkingUntil;
      p.yaw = sp.yaw.x;
      p.pitch = sp.pitch.x;
      p.bodyYaw = sp.bodyYaw.x;
      p.headRot = clamp(base.headRot + sp.headRot.x + errJit, -18, 18);
      p.headY = clamp(base.headY + sp.headY.x, -12, 14);
      if (this.isMageRig) {
        p.hatRot = clamp((base.hatRot || 0) + sp.hatRot.x, -16, 16);
        p.hatY = clamp((base.hatY || 0) + sp.hatY.x, -18, 14);
        p.charmLRot = clamp((base.charmLRot || 0) + sp.charmL.x, -28, 28);
        p.charmRRot = clamp((base.charmRRot || 0) + sp.charmR.x, -28, 28);
      }
      p.hairSwingMid = clamp(base.hairSwingMid + sp.hairMid.x, -42, 42);
      p.hairSwingTip = clamp(base.hairSwingTip + sp.hairTip.x, -64, 64);
      p.hairLift = clamp(base.hairLift + sp.hairLift.x, -26, 44);
      p.hairFlare = clamp(base.hairFlare + sp.hairFlare.x, -0.032, 0.088);
      const thinkSideClear = (!this.isMageRig && this.rigState === 'thinking') ? 5.2 : 0;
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
      if (this.isMageRig) {
        const holdStaff = this.rigState === 'thinking' || this.rigState === 'happy';
        p.sleeveLRot = clamp((base.sleeveLRot || 0) + sp.sleeveLRot.x, -16, 20);
        p.sleeveRRot = holdStaff
          ? clamp((base.sleeveRRot || 0) + sp.sleeveRRot.x * 0.30, -6.5, 6.5)
          : clamp((base.sleeveRRot || 0) + sp.sleeveRRot.x, -20, 16);
        p.sleeveLBillow = clamp((base.sleeveLBillow || 0) + sp.sleeveLBillow.x, -30, 30);
        p.sleeveRBillow = clamp((base.sleeveRBillow || 0) + sp.sleeveRBillow.x, -30, 30);
        p.footSwing = clamp(sp.footSwing.x, -18, 18);
        p.footKick = clamp(sp.footKick.x, -2, 12);
        p.legLRot = clamp(sp.legLRot.x, -7.5, 22.5);
        p.legRRot = clamp(sp.legRRot.x, -22.5, 7.5);
        p.legLLift = clamp(sp.legLLift.x, -1, 8.5);
        p.legRLift = clamp(sp.legRLift.x, -1, 8.5);
        p.starDx = clamp(sp.starX.x, -52, 52);
        p.starDy = clamp(sp.starY.x, -58, 44);
        p.starRot = clamp(sp.starRot.x, -420, 420);
        p.starSquash = clamp(sp.starSquash.x, 0.76, 1.24);
        p.starJoy = clamp(this.starJoy + this.petDeep * 0.55, 0, 1);
        p.starRippleT = this.starRippleT;
        p.petDeep = this.petDeep;
        p.cheekBlushL = clamp(this.cheekBlushL, 0, 1);
        p.cheekBlushR = clamp(this.cheekBlushR, 0, 1);
        p.errorMood = this.errorMood;
        p.toolPulse = this.toolPulse;
        p.toolPulseWarn = this.toolPulseWarn;
        p.nightFactor = this.getEffectiveNightFactor();
        p.zeroGravity = this.zeroGravity;

        // Zero-gravity gentle cosmic sway & elevated weightless bob in calm idle (strictly periodic on u*TAU for seamless caching!)
        const moveSpd = Math.hypot(this.localVx, this.localVy);
        const zgW = this.rigState === 'idle' ? this.zgBlend : 0;
        if (zgW > 0.005) {
          const zTh = this.phase * Math.PI * 2;
          p.bodyRot = clamp((p.bodyRot || 0) + Math.sin(zTh) * 1.95 * zgW, -10, 10);
          p.bodyY = (p.bodyY || 0) - (3.5 + Math.sin(zTh - 0.5) * 3.4) * zgW;
          p.hairLift = clamp((p.hairLift || 0) + (5.0 + Math.sin(zTh) * 2.1) * zgW, -26, 44);
          p.hairFlare = clamp((p.hairFlare || 0) + 0.014 * zgW, -0.032, 0.088);
          p.skirtSwing = clamp((p.skirtSwing || 0) + Math.sin(zTh - 0.6) * 3.6 * zgW, -40, 40);
          p.skirtFlare = clamp((p.skirtFlare || 0) + 0.018 * zgW, -0.068, 0.185);
          p.skirtFlip = clamp((p.skirtFlip || 0) + (4.6 + Math.sin(zTh - 0.4) * 1.9) * zgW, -26, 48);
          p.sleeveLRot = clamp((p.sleeveLRot || 0) + (2.3 + Math.sin(zTh) * 1.3) * zgW, -16, 20);
          p.sleeveRRot = clamp((p.sleeveRRot || 0) - (2.3 + Math.sin(zTh + 0.5) * 1.3) * zgW, -20, 16);
          p.footSwing = clamp((p.footSwing || 0) + Math.sin(zTh - 1.1) * 1.9 * zgW, -18, 18);
          p.legLRot = clamp((p.legLRot || 0) + (Math.sin(zTh) * 2.1 + 0.8) * zgW, -7.5, 22.5);
          p.legRRot = clamp((p.legRRot || 0) + (-Math.sin(zTh + 1.15) * 2.1 - 0.8) * zgW, -22.5, 7.5);
          p.starDx = clamp((p.starDx || 0) + Math.cos(zTh) * 10.5 * zgW, -52, 52);
          p.starDy = clamp((p.starDy || 0) + Math.sin(zTh) * 8.5 * zgW, -58, 44);
        }
        // Soft sigh-of-relief breath settle right after landing
        if (this.landSettleT > 0.001) {
          const su = 1 - clamp(this.landSettleT / 0.68, 0, 1);
          const sigh = Math.sin(su * Math.PI);
          p.bodyY = (p.bodyY || 0) + Math.sin(su * Math.PI * 2.0) * 2.6 * (1 - su * 0.5);
          p.bodySquashY = (p.bodySquashY || 1) + sigh * 0.016 - (1 - sigh) * 0.004;
          p.bodySquashX = (p.bodySquashX || 1) - sigh * 0.012;
        }
        // Velocity-aligned look direction when carried or flung + subtle wind-shield eyelid squint at high speeds
        if (moveSpd > 140 && (this.logicalPose === 'drag' || moveSpd > 260)) {
          const mw = clamp((moveSpd - 140) / 360, 0, 0.85);
          const mgx = clamp(this.localVx / 520, -0.82, 0.82);
          const mgy = clamp(this.localVy / 580, -0.58, 0.58);
          p.gazeX = clamp(lerp(p.gazeX, mgx, mw), -1, 1);
          p.gazeY = clamp(lerp(p.gazeY, mgy, mw), -1, 1);
        }
        if (this.windSquint > 0.01) {
          p.blink = Math.max(p.blink || 0, this.windSquint);
        }
        // Worried glance & gentle side-down eye quiver during error mood (strictly preserves clear expressive eyes!)
        if (this.errorMood > 0.02 && this.rigState === 'idle') {
          const em = this.errorMood;
          const quiver = Math.sin(this.time * 5.6) * 0.08 * em;
          p.gazeX = clamp(lerp(p.gazeX, 0.46 + quiver, em * 0.65), -1, 1);
          p.gazeY = clamp(lerp(p.gazeY, 0.34, em * 0.60), -1, 1);
        }
      }

      const dynLace = sp.laceEnergy.x;
      if (dynLace > 0.35 || Math.abs(sp.skirtFlip.x) > 2.2) {
        p.laceWaveAmp = clamp(base.laceWaveAmp + dynLace, 0, 22.0);
        // Never hard-switch `laceWavePhase` on celestial-mage when crossing the threshold (prevents sudden skirt stutter jumps!)
        if (!this.isMageRig && this.rigState !== 'happy') p.laceWavePhase = this.laceClock;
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

      // Coordinated gaze + subtle 2.5D head-turn tracking on celestial-mage; calm focused glance during thinking incantation
      if (this.gazeTarget.active && (this.rigState === 'idle' || this.rigState === 'thinking' || (this.isMageRig && this.rigState === 'happy'))) {
        const w = this.isMageRig
          ? (this.rigState === 'thinking' ? 0.24 : 0.56)
          : (this.logicalPose === 'working' ? 0.38 : 0.78);
        p.gazeX = clamp(lerp(base.gazeX, this.gazeCur.x, w), -1, 1);
        p.gazeY = clamp(lerp(base.gazeY, this.gazeCur.y, w), -1, 1);
        p.headRot = clamp(p.headRot + this.gazeCur.x * 2.4 * w, -18, 18);
      }

      if (this.earGlanceT > 0.01 && (this.rigState === 'idle' || this.rigState === 'thinking')) {
        const gw = clamp(this.earGlanceT / 0.32, 0, 1);
        p.gazeX = clamp(lerp(p.gazeX, this.earGlanceX, gw * 0.72), -1, 1);
        p.gazeY = clamp(lerp(p.gazeY, -0.46, gw * 0.65), -1, 1);
      }
      if (this.isMageRig && this.starGlanceT > 0.01 && this.rigState !== 'thinking') {
        const sw = clamp(this.starGlanceT / 0.38, 0, 1);
        p.gazeX = clamp(lerp(p.gazeX, -0.76, sw * 0.85), -1, 1);
        p.gazeY = clamp(lerp(p.gazeY, 0.18, sw * 0.72), -1, 1);
      }
      if (this.isMageRig && this.idleFidget && this.rigState === 'idle') {
        const fu = clamp(this.idleFidget.t / this.idleFidget.dur, 0, 1);
        const fEnv = Math.sin(fu * Math.PI);
        const fSide = this.idleFidget.side || 1;
        if (this.idleFidget.kind === 'star_glance') {
          p.gazeX = clamp(lerp(p.gazeX, -0.72, fEnv * 0.82), -1, 1);
          p.gazeY = clamp(lerp(p.gazeY, 0.16, fEnv * 0.65), -1, 1);
          p.cheekBlushL = Math.max(p.cheekBlushL || 0, fEnv * 0.22);
          p.cheekBlushR = Math.max(p.cheekBlushR || 0, fEnv * 0.16);
        } else if (this.idleFidget.kind === 'double_blink') {
          const b1 = this.idleFidget.t >= 0.04 && this.idleFidget.t <= 0.24
            ? Math.sin(((this.idleFidget.t - 0.04) / 0.20) * Math.PI)
            : 0;
          const b2 = this.idleFidget.t >= 0.36 && this.idleFidget.t <= 0.56
            ? Math.sin(((this.idleFidget.t - 0.36) / 0.20) * Math.PI)
            : 0;
          p.blink = Math.max(p.blink, clamp(Math.max(b1 * b1, b2 * b2) * 1.12, 0, 1));
        } else if (this.idleFidget.kind === 'ear_twitch') {
          p.gazeX = clamp(lerp(p.gazeX, fSide * 0.42, fEnv * 0.55), -1, 1);
          p.gazeY = clamp(lerp(p.gazeY, -0.22, fEnv * 0.45), -1, 1);
        } else if (this.idleFidget.kind === 'curious_scan') {
          p.gazeX = clamp(lerp(p.gazeX, fSide * 0.68, fEnv * 0.78), -1, 1);
          p.gazeY = clamp(lerp(p.gazeY, -0.10, fEnv * 0.45), -1, 1);
        } else if (this.idleFidget.kind === 'hat_settle') {
          p.bodyY = (p.bodyY || 0) - Math.sin(fu * Math.PI) * 3.8;
          p.bodySquashY = (p.bodySquashY || 1) + Math.sin(fu * Math.PI) * 0.008;
        }
      }
      const petCurve = this.petSmooth * this.petSmooth * (3 - 2 * this.petSmooth);
      p.squint = clamp(Math.max(petCurve, this.spinEyeSquint || 0), 0, 1);
      if (this.spinBridgeMix > 0.001 && this.rigState === 'idle') {
        const bm = clamp(this.spinBridgeMix, 0, 1);
        const recenter = 1 - bm * 0.88;
        p.yaw *= recenter;
        p.pitch *= recenter;
        p.bodyYaw *= recenter;
        p.headRot *= recenter;
        const armOpen = this.spinPhase === 'enter' ? 9.0 : 7.5;
        p.upperL = clamp(p.upperL + armOpen * bm, -14, 28);
        p.upperR = clamp(p.upperR - armOpen * bm, -28, 14);
      }
      if (p.squint > 0.005) {
        const suppress = clamp((p.squint - 0.18) / 0.44, 0, 1);
        p.blink *= 1 - suppress * suppress * (3 - 2 * suppress);
        p.gazeY = lerp(p.gazeY, 0.14, p.squint * 0.5);
      }
      if (this.manualBlinkT >= 0) {
        const u = this.manualBlinkT / 0.24;
        const b = Math.sin(u * Math.PI);
        p.blink = Math.max(p.blink, clamp(b * b * 1.15, 0, 1));
      }
      if (this.logicalPose === 'error') {
        p.showQuestion = false;
      }
      return p;
    }

    canUseCalmIdleCache() {
      if (!this.isMageRig || this.rigState !== 'idle' || this.logicalPose !== 'idle') return false;
      if (this.needsHighFps() || this.idleFidget) return false;
      if (this.fadeAlpha > 0.01 || this.errorMood > 0.01 || Math.hypot(this.localVx, this.localVy) >= 12) return false;
      if (this.zeroGravity && this.zgBlend < 0.98) return false;
      if (!this.zeroGravity && this.zgBlend > 0.02) return false;
      if (Math.hypot(this.gazeCur.x - this.gazeTarget.x, this.gazeCur.y - this.gazeTarget.y) > 0.018) return false;
      if (Math.abs(this.floatOffsetCss) > 0.35) return false;
      const sp = this.sp;
      return (
        Math.abs(sp.headRot.x) < 0.35 && Math.abs(sp.headY.x) < 0.35 &&
        Math.abs(sp.hatRot.x) < 0.35 && Math.abs(sp.hatY.x) < 0.35 &&
        Math.abs(sp.hairMid.x) < 0.8 && Math.abs(sp.hairTip.x) < 1.2 &&
        Math.abs(sp.skirtSwing.x) < 0.8 && Math.abs(sp.skirtFlip.x) < 0.8 &&
        Math.abs(sp.sleeveLRot.x) < 0.6 && Math.abs(sp.sleeveRRot.x) < 0.6 &&
        Math.abs(sp.legLRot.x) < 0.6 && Math.abs(sp.legRRot.x) < 0.6 &&
        Math.abs(sp.starX.x) < 0.8 && Math.abs(sp.starY.x) < 0.8 &&
        Math.abs(sp.starRot.x) < 1.0 && Math.abs(sp.starSquash.x - 1) < 0.01 &&
        Math.abs(sp.earL.x) < 0.5 && Math.abs(sp.earR.x) < 0.5 &&
        Math.abs(sp.dangleMix.x) < 0.01
      );
    }

    buildCalmIdleSlotPose(uSlot) {
      const core = this.activeCore || Core;
      const base = core.evaluateState('idle', uSlot);
      const p = { ...base };
      p.talking = false;
      p.squint = 0;
      const idleYaw = Number.isFinite(base.poseYaw) ? base.poseYaw : 0;
      const idlePitch = Number.isFinite(base.posePitch) ? base.posePitch : 0;
      p.yaw = clamp(this.gazeTarget.active ? this.gazeCur.x * 0.72 + idleYaw * 0.28 : idleYaw, -0.90, 0.90);
      p.pitch = clamp(this.gazeTarget.active ? this.gazeCur.y * 0.44 + idlePitch * 0.56 : idlePitch, -0.68, 0.68);
      p.bodyYaw = clamp(p.yaw * 0.56, -0.68, 0.68);
      p.nightFactor = this.getEffectiveNightFactor();
      p.zeroGravity = this.zeroGravity;
      p.starDx = 0;
      p.starDy = 0;
      p.starRot = 0;
      p.starSquash = 1;
      p.starJoy = 0;
      p.starRippleT = 0;
      p.petDeep = 0;
      p.cheekBlushL = 0;
      p.cheekBlushR = 0;
      p.errorMood = 0;
      p.toolPulse = 0;
      p.toolPulseWarn = false;
      if (this.zeroGravity) {
        const zTh = uSlot * Math.PI * 2;
        p.bodyRot = clamp((p.bodyRot || 0) + Math.sin(zTh) * 1.95, -10, 10);
        p.bodyY = (p.bodyY || 0) - (3.5 + Math.sin(zTh - 0.5) * 3.4);
        p.hairLift = clamp((p.hairLift || 0) + 5.0 + Math.sin(zTh) * 2.1, -26, 44);
        p.hairFlare = clamp((p.hairFlare || 0) + 0.014, -0.032, 0.088);
        p.skirtSwing = clamp((p.skirtSwing || 0) + Math.sin(zTh - 0.6) * 3.6, -40, 40);
        p.skirtFlare = clamp((p.skirtFlare || 0) + 0.018, -0.068, 0.185);
        p.skirtFlip = clamp((p.skirtFlip || 0) + 4.6 + Math.sin(zTh - 0.4) * 1.9, -26, 48);
        p.sleeveLRot = clamp((p.sleeveLRot || 0) + 2.3 + Math.sin(zTh) * 1.3, -16, 20);
        p.sleeveRRot = clamp((p.sleeveRRot || 0) - (2.3 + Math.sin(zTh + 0.5) * 1.3), -20, 16);
        p.footSwing = clamp(Math.sin(zTh - 1.1) * 1.9, -18, 18);
        p.legLRot = clamp(Math.sin(zTh) * 2.1 + 0.8, -7.5, 22.5);
        p.legRRot = clamp(-Math.sin(zTh + 1.15) * 2.1 - 0.8, -22.5, 7.5);
        p.starDx = clamp(Math.cos(zTh) * 10.5, -52, 52);
        p.starDy = clamp(Math.sin(zTh) * 8.5, -58, 44);
      }
      if (this.gazeTarget.active) {
        p.gazeX = clamp(lerp(base.gazeX, this.gazeCur.x, 0.56), -1, 1);
        p.gazeY = clamp(lerp(base.gazeY, this.gazeCur.y, 0.56), -1, 1);
        p.headRot = clamp((p.headRot || 0) + this.gazeCur.x * 2.4 * 0.56, -18, 18);
      }
      return p;
    }

    renderCalmIdleCached() {
      const px = this.pixelSize;
      if (px < 16 || typeof document === 'undefined') return null;
      const breathCount = px > 340 ? 48 : this.idleCacheSlotsCount;
      const blinkCount = px > 340 ? 20 : this.idleBlinkSlotsCount;
      const nightBucket = Math.round(this.getEffectiveNightFactor() * 4);
      const gxQ = this.gazeTarget.active ? Math.round(this.gazeCur.x * 32) : 999;
      const gyQ = this.gazeTarget.active ? Math.round(this.gazeCur.y * 32) : 999;
      const key = `${px}|${this.renderSize}|${this.mirrorFlag}|${this.zeroGravity ? 1 : 0}|${nightBucket}|${gxQ}|${gyQ}|${breathCount}|${blinkCount}`;
      if (this.idleCacheKey !== key) {
        this.idleCache = new Array(breathCount).fill(null);
        this.idleBlinkCache = new Array(blinkCount).fill(null);
        this.idleCacheKey = key;
        this.idleCacheLastToken = '';
      }
      const uNorm = ((this.phase % 1) + 1) % 1;
      const inBlink = uNorm >= 0.642 && uNorm <= 0.792;
      let bank;
      let slot;
      let uSlot;
      let token;
      if (inBlink) {
        bank = this.idleBlinkCache;
        slot = clamp(Math.floor(((uNorm - 0.642) / 0.15) * blinkCount), 0, blinkCount - 1);
        uSlot = 0.642 + ((slot + 0.5) / blinkCount) * 0.15;
        token = `b:${slot}`;
      } else {
        bank = this.idleCache;
        slot = Math.floor(uNorm * breathCount) % breathCount;
        uSlot = (slot + 0.5) / breathCount;
        token = `n:${slot}`;
      }
      if (token === this.idleCacheLastToken && bank[slot]) {
        return false; // Exact same cached frame already displayed — skip canvas commit completely!
      }
      let tile = bank[slot];
      if (!tile) {
        const pose = this.buildCalmIdleSlotPose(uSlot);
        tile = document.createElement('canvas');
        tile.width = px;
        tile.height = px;
        const tctx = tile.getContext('2d');
        // One-time flagship-quality bake: 2x supersampled render -> 2-step high downsample -> CAS ink sharpen!
        // Subsequent playback is a pure 1:1 `drawImage` (~0.67ms, 0% GPU) with razor-sharp lines and 0 seam artifacts.
        const useSs = this.renderSize > px;
        const targetCtx = useSs ? this.ssCtx : this.sharpCtx;
        const targetDim = useSs ? this.renderSize : px;
        this.renderer.render(targetCtx, targetDim, pose, {
          bg: null,
          showBones: false,
          showShadow: false,
          padScale: this.padScale,
          baseY: this.baseY,
          outlinePx: this.outlinePx,
          outlineColor: '#5A4478',
          enableAO: true,
          timeSec: uSlot * 4.2,
          gemGlow: 0.86,
          gemMode: 'calm',
          unmirrorText: this.mirrorFlag === -1,
          useClosedIdleCycle: true,
          quality: 'high'
        });
        if (useSs) {
          this.downsampleTo(this.sharpCtx, px, px, 'high');
        }
        const sharpAmt = px <= 320 ? 0.36 : (px <= 480 ? 0.24 : 0.14);
        this.applyClampedSharpen(this.sharpCtx, px, px, sharpAmt);
        tctx.drawImage(this.sharpBuf, 0, 0);
        bank[slot] = tile;
      }
      const out = this.ctx;
      out.setTransform(1, 0, 0, 1, 0, 0);
      out.clearRect(0, 0, px, px);
      out.drawImage(tile, 0, 0);
      this.idleCacheLastToken = token;
      return true;
    }

    render() {
      if (!this.renderer) return false;
      if (this.rigState === 'spin' && this.renderSpinFast()) {
        this.idleCacheLastToken = '';
        return true;
      }
      if (this.canUseCalmIdleCache()) {
        const cachedRes = this.renderCalmIdleCached();
        if (cachedRes !== null) return cachedRes;
      }
      this.idleCacheLastToken = '';
      const pose = this.composePose();
      // 1. Render cleanly at compact supersampled or native HiDPI resolution with pre-baked AO & sheen
      const isCelebrate = this.rigState === 'happy' || this.rigState === 'spin';
      const gemGlow = isCelebrate ? 1.18 : (this.rigState === 'sleep' ? 0.42 : 0.86);
      const floatLogY = (this.floatOffsetCss / Math.max(96, this.displaySize)) * 1024;
      const out = this.ctx;
      const px = this.pixelSize;
      // Realtime dynamic frames (fidgets / pokes / casting): render directly to in-RAM `sharpBuf` at `px` with
      // crisp high-quality filtering + fast software CAS ink sharpen (zero GPU readback stall in software mode!)
      // so dynamic motion matches the flagship sharpness of cached idle frames seamlessly!
      const useRealtimeDirectSharp = this.isMageRig;
      const targetCtx = useRealtimeDirectSharp ? this.sharpCtx : this.ssCtx;
      const targetDim = useRealtimeDirectSharp ? px : this.renderSize;

      this.renderer.render(targetCtx, targetDim, pose, {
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
        unmirrorText: this.mirrorFlag === -1,
        useClosedIdleCycle: this.rigState === 'idle',
        quality: px <= 340 ? 'high' : 'medium'
      });

      out.save();
      if (useRealtimeDirectSharp) {
        const sharpAmt = px <= 320 ? 0.30 : (px <= 480 ? 0.18 : 0.0);
        if (sharpAmt > 0.02) {
          this.applyClampedSharpen(this.sharpCtx, px, px, sharpAmt);
        }
        out.setTransform(1, 0, 0, 1, 0, 0);
        out.clearRect(0, 0, px, px);
        out.drawImage(this.sharpBuf, 0, 0);
      } else {
        this.downsampleTo(out, px, px, 'medium');
      }

      if (this.fadeAlpha > 0.01) {
        const fa = this.fadeAlpha;
        out.globalAlpha = fa * fa * (3 - 2 * fa);
        out.drawImage(this.fadeBuf, 0, 0);
      }
      out.restore();
      return true;
    }
  }

  window.AgyLiveRigEngine = AgyLiveRigEngine;
})();
