import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const AgyPhysics = require('../app/shared/dsh-physics');
const { StateStore } = require('../app/core/state-store');
const { getBuiltinPack, getLegacyV7Pack } = require('../app/core/pack-loader');

test('dsh-physics hovers in place on gentle release and launches on fast flick or slingshot', () => {
  const gentleTrail = [
    { t: 100, x: 500, y: 300 },
    { t: 180, x: 520, y: 310 }
  ];
  assert.equal(AgyPhysics.estimateReleaseVelocity(gentleTrail, 400), null);

  const slowTrail = [
    { t: 300, x: 500, y: 300 },
    { t: 400, x: 518, y: 305 }
  ];
  assert.equal(AgyPhysics.estimateReleaseVelocity(slowTrail, 410), null);

  const fastTrail = [
    { t: 300, x: 400, y: 400 },
    { t: 340, x: 460, y: 370 },
    { t: 380, x: 560, y: 320 }
  ];
  const vel = AgyPhysics.estimateReleaseVelocity(fastTrail, 390);
  assert.ok(vel && vel.vx > 500 && vel.vy < 0);

  const sling = AgyPhysics.slingshotVelocity(100, 80, 216, 1.0);
  assert.ok(sling && sling.vx < 0 && sling.vy < 0);
});

test('dsh-physics throwSpace, resolveContact, substeps, multi-monitor seam, and zeroGravity work faithfully', () => {
  const space = AgyPhysics.throwSpace({
    areas: [
      { x: 0, y: 0, width: 1920, height: 1040 },
      { x: 1920, y: 0, width: 1920, height: 1040 }
    ],
    panels: [
      { x: 0, y: 0, width: 1920, height: 1080 },
      { x: 1920, y: 0, width: 1920, height: 1080 }
    ],
    bodyW: 216,
    bodyH: 216,
    inset: { left: 35, right: 35, top: 3, bottom: 11 }
  });

  // Crosses seam x=1920 smoothly without bouncing
  const seamCross = AgyPhysics.throwFrameRegion({ x: 1810, y: 300, vx: 900, vy: 0 }, 0.05, space, {
    ...AgyPhysics.DEFAULT_PHYSICS,
    zeroGravity: true
  });
  assert.equal(seamCross.bounced, false);
  assert.ok(seamCross.x > 1840);

  // Single substep clamps exactly to tight-inset outer left edge (-35); full frame rebounds inward!
  const singleHit = AgyPhysics.throwStepRegion({ x: -30, y: 300, vx: -900, vy: 0 }, 0.015, space);
  assert.equal(singleHit.x, -35);
  const leftHit = AgyPhysics.throwFrameRegion({ x: -25, y: 300, vx: -900, vy: 0 }, 0.03, space);
  assert.equal(leftHit.bounced, true);
  assert.equal(leftHit.hit?.edge, 'left');
  assert.ok(leftHit.x > -35 && leftHit.vx > 0);

  // Zero-gravity throw decelerates and rests mid-air at y=260
  let state = { x: 400, y: 260, vx: 110, vy: 0 };
  for (let i = 0; i < 140; i += 1) {
    state = AgyPhysics.throwFrameRegion(state, 0.03, space, {
      ...AgyPhysics.DEFAULT_PHYSICS,
      zeroGravity: true
    });
    if (state.atRest) break;
  }
  assert.equal(state.atRest, true);
  assert.equal(Math.round(state.y), 260);
});

test('dsh-physics v3 spring integrator is frame-rate-independent and applies directional wall friction', () => {
  const coarse = { x: 0, v: 0 };
  const fine = { x: 0, v: 0 };
  for (let i = 0; i < 10; i += 1) AgyPhysics.stepSpring1D(coarse, 100, 14, 0.85, 0.04);
  for (let i = 0; i < 40; i += 1) AgyPhysics.stepSpring1D(fine, 100, 14, 0.85, 0.01);
  assert.ok(Math.abs(coarse.x - fine.x) < 0.8, `expected dt-invariant spring: ${coarse.x} vs ${fine.x}`);

  const drag = AgyPhysics.stepDragSpring2D({ x: 0, y: 0 }, { vx: 0, vy: 0 }, { x: 200, y: -120 }, 0.05, 1.0);
  assert.ok(drag.x > 0 && drag.x < 200 && drag.y < 0 && drag.y > -120);

  const floorHit = AgyPhysics.resolveContact({ vx: 500, vy: 600 }, 'floor', AgyPhysics.DEFAULT_PHYSICS, 0.05);
  const wallHit = AgyPhysics.resolveContact({ vx: -600, vy: 500 }, 'left', AgyPhysics.DEFAULT_PHYSICS, 0.05);
  assert.ok(floorHit.vy < 0 && wallHit.vx > 0);
  // Floor applies stronger tangential braking than slick vertical screen walls
  assert.ok(Math.abs(floorHit.vx) < Math.abs(wallHit.vy));

  const xform = AgyPhysics.petTransform({ facing: 1, scaleXExtra: 0.82, scaleY: 1.1, anchorX: -1, anchorY: 0 });
  assert.ok(xform.includes('translateX(') && xform.includes('scale(0.820, 1.100)'));
});

test('builtin v8 celestial-mage live-rig pack loads all 3 actions, complete layers, and magic staff prop', () => {
  const pack = getBuiltinPack();
  assert.equal(pack.id, 'builtin-celestial-mage');
  assert.equal(pack.kind, 'live-rig');
  assert.equal(pack.rig?.version, 8);
  assert.equal(pack.rig?.kind, 'celestial-mage');
  assert.equal(pack.rig?.canvasSize, 1024);
  assert.deepEqual(pack.actionMenu.map((a) => a.id), ['idle', 'thinking', 'done']);
  const common = [
    'hair_back', 'hat_brim_back', 'ear_L', 'ear_R',
    'skirt_back', 'legs', 'leg_L', 'leg_R', 'sleeve_L', 'skirt_body', 'sleeve_R', 'cape_collar',
    'head_blank', 'bangs_over_eyes', 'head_open_sclera', 'head_open_eyelid_mask', 'head_open_lower_mask',
    'iris_L_native', 'iris_R_native', 'lash_ribbon_L', 'lash_ribbon_R',
    'lash_open_ribbon_L', 'lash_open_ribbon_R',
    'mouth_smile_native', 'mouth_chant_native', 'hat_front', 'star_spirit'
  ];
  const required = {
    idle: [...common],
    thinking: [...common, 'staff_prop', 'hand_grip_R'],
    happy: [...common, 'staff_prop', 'hand_grip_R']
  };
  for (const [sid, parts] of Object.entries(required)) {
    for (const part of parts) {
      const url = pack.rig.imageUrls?.[sid]?.[part];
      assert.ok(url && url.startsWith('file://'), `missing file URL for v8 ${sid}.${part}`);
    }
  }
  assert.ok(Array.isArray(pack.rig.spec.states.thinking.staffTip));
  assert.ok(Array.isArray(pack.rig.spec.states.happy.staffTip));
});

test('legacy builtin v7 complete-layer live-rig pack loads all 4 native states, unique parts, and 64 spin frames', () => {
  const pack = getLegacyV7Pack();
  assert.equal(pack.kind, 'live-rig');
  assert.equal(pack.rig?.version, 7);
  assert.equal(pack.rig?.canvasSize, 1024);
  assert.ok(pack.rig?.spec?.insetFracs);
  assert.equal(pack.rig.spec.states.walk, undefined);
  const required = {
    idle: ['hair_back', 'foot_L', 'foot_R', 'arm_L', 'arm_R', 'skirt', 'torso', 'ear_L', 'ear_R', 'face_base', 'expr_overlay', 'front_bangs', 'side_lock_L', 'side_lock_R', 'hairclip', 'ahoge', 'eye_sclera_L', 'eye_iris_L', 'eye_lash_open_L', 'eye_sclera_R', 'eye_iris_R', 'eye_lash_open_R'],
    happy: ['hair_back', 'foot_L', 'foot_R', 'arm_L', 'arm_R', 'skirt', 'torso', 'ear_L', 'ear_R', 'face_base', 'expr_overlay', 'front_bangs', 'side_lock_L', 'side_lock_R', 'hairclip', 'ahoge'],
    thinking: ['hair_back', 'foot_L', 'foot_R', 'skirt', 'torso', 'cradle_arm', 'chin_arm', 'ear_L', 'ear_R', 'face_base', 'expr_overlay', 'front_bangs', 'side_lock_L', 'side_lock_R', 'hairclip', 'ahoge'],
    sleep: ['hair_back', 'foot_L', 'foot_R', 'skirt', 'torso', 'arms_clasped', 'ear_L', 'ear_R', 'face_base', 'ahoge']
  };
  for (const [sid, parts] of Object.entries(required)) {
    for (const part of parts) {
      const url = pack.rig.imageUrls?.[sid]?.[part];
      assert.ok(url && url.startsWith('file://'), `missing file URL for ${sid}.${part}`);
    }
  }
  assert.ok(pack.rig.propUrls?.prop_bubble?.startsWith('file://'));
  assert.ok(pack.rig.propUrls?.prop_question?.startsWith('file://'));
  assert.equal(pack.rig.spinUrls?.length, 64);
  for (const url of pack.rig.spinUrls) {
    assert.ok(url && url.startsWith('file://'), `missing spin frame URL: ${url}`);
  }
});

test('StateStore and plugin sidecars work cleanly', () => {
  const store = new StateStore({ persist: false });
  const eff = store.applyEvent({
    eventId: 'z1',
    receivedAt: Date.now(),
    hookEventName: 'Stop',
    conversationId: 'c1',
    workspacePaths: ['D:/code/photon'],
    terminationReason: 'NO_TOOL_CALL',
    fullyIdle: true
  });
  assert.equal(eff.session.status, 'done');
  assert.ok(eff.bubble?.text && !/[喵呜啦咯铛～]|本喵/.test(eff.bubble.text), `unexpected casual phrasing: ${eff.bubble?.text}`);
  const toolEff = store.applyEvent({
    eventId: 'z2',
    receivedAt: Date.now() + 10,
    hookEventName: 'PostToolUse',
    conversationId: 'c1',
    workspacePaths: ['D:/code/photon'],
    toolCall: { name: 'edit_file', args: { Path: 'src/index.js' } }
  });
  assert.ok(toolEff.bubble?.text && !/[喵呜啦咯铛～]|本喵/.test(toolEff.bubble.text), `unexpected tool phrasing: ${toolEff.bubble?.text}`);

  const bridge = path.join(ROOT, 'sidecars', 'hook-bridge.mjs');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-pet-rig-test-'));
  try {
    const res = spawnSync(process.execPath, [bridge], {
      input: JSON.stringify({ hookEventName: 'Stop', conversationId: 't1', terminationReason: 'NO_TOOL_CALL' }),
      env: { ...process.env, AGY_PET_DATA_DIR: tmpDir, AGY_PET_NO_AUTOWAKE: '1' },
      encoding: 'utf8',
      timeout: 3000
    });
    assert.equal(res.status, 0);
    assert.deepEqual(JSON.parse(res.stdout.trim()), { decision: '' });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('StateStore treats /compact and slash-command TERMINAL_CUSTOM_HOOK without error as normal completion', () => {
  const store = new StateStore({ persist: false });
  const t0 = Date.now();

  const pre = store.applyEvent({
    eventId: 'cmp-1',
    receivedAt: t0,
    hookEventName: 'PreInvocation',
    conversationId: 'c-compact',
    invocationNum: 0,
    lastUserInput: '/compact '
  });
  assert.equal(pre.session.status, 'running');
  assert.equal(pre.session.lastToolSummary, '正在压缩上下文');
  assert.match(pre.bubble.text, /正在压缩上下文/);

  const stop = store.applyEvent({
    eventId: 'cmp-2',
    receivedAt: t0 + 45000,
    hookEventName: 'Stop',
    conversationId: 'c-compact',
    lastUserInput: '/compact ',
    terminationReason: 'TERMINAL_CUSTOM_HOOK',
    error: '',
    fullyIdle: true
  });
  assert.equal(stop.session.status, 'done');
  assert.equal(stop.session.lastError, '');
  assert.equal(stop.session.unread, false);
  assert.equal(stop.session.lastToolSummary, '上下文已压缩');
  assert.equal(stop.sound, null);
  assert.equal(stop.notification, null);
  assert.equal(stop.bubble.tone, 'done');
  assert.match(stop.bubble.text, /上下文已压缩/);
  assert.equal(store.getSnapshot(t0 + 45100).counts.unreadError, 0);

  // Explicit error on /compact must still surface as error
  const compactErr = store.applyEvent({
    eventId: 'cmp-err',
    receivedAt: t0 + 50000,
    hookEventName: 'Stop',
    conversationId: 'c-compact-err',
    lastUserInput: '/compact',
    terminationReason: 'TERMINAL_CUSTOM_HOOK',
    error: 'context compaction failed',
    fullyIdle: true
  });
  assert.equal(compactErr.session.status, 'error');
  assert.equal(compactErr.session.unread, true);
  assert.equal(compactErr.session.lastError, 'context compaction failed');

  // Other slash commands stopped by hook without error should not trigger false error
  const slashStop = store.applyEvent({
    eventId: 'slash-1',
    receivedAt: t0 + 51000,
    hookEventName: 'Stop',
    conversationId: 'c-slash',
    lastUserInput: '/clear',
    terminationReason: 'TERMINAL_CUSTOM_HOOK',
    error: '',
    fullyIdle: true
  });
  assert.equal(slashStop.session.status, 'done');
  assert.equal(slashStop.session.unread, false);
  assert.match(slashStop.bubble.text, /\/clear 指令已完成/);

  // Non-slash prompts (including Unix paths) terminated by a custom hook remain errors
  const realHookBlock = store.applyEvent({
    eventId: 'blk-1',
    receivedAt: t0 + 52000,
    hookEventName: 'Stop',
    conversationId: 'c-block',
    lastUserInput: '/usr/local/bin/node test.js',
    terminationReason: 'TERMINAL_CUSTOM_HOOK',
    error: '',
    fullyIdle: true
  });
  assert.equal(realHookBlock.session.status, 'error');
  assert.equal(realHookBlock.session.unread, true);
  assert.equal(realHookBlock.session.lastError, '被自定义 Hook 终止');

  // Persisted legacy misclassified /compact error in state.json is auto-migrated on load
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-pet-compact-migrate-'));
  try {
    const stateFile = path.join(tmpDir, 'state.json');
    const eventsFile = path.join(tmpDir, 'events.ndjson');
    fs.writeFileSync(
      stateFile,
      JSON.stringify({
        version: 2,
        savedAt: t0,
        sessions: [
          {
            conversationId: 'legacy-compact',
            projectName: '当前会话',
            lastUserInput: '/compact ',
            status: 'error',
            phase: 'failed',
            lastError: '被自定义 Hook 终止',
            terminationReason: 'TERMINAL_CUSTOM_HOOK',
            unread: true,
            updatedAt: t0
          }
        ]
      }),
      'utf8'
    );
    const loaded = new StateStore({ stateFile, eventsFile, persist: true });
    const snap = loaded.getSnapshot(t0 + 100);
    assert.equal(snap.counts.unreadError, 0);
    assert.equal(snap.sessions[0].status, 'done');
    assert.equal(snap.sessions[0].lastError, '');
    assert.equal(snap.sessions[0].unread, false);
    assert.equal(snap.sessions[0].lastToolSummary, '上下文已压缩');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AgyLiveRigEngine batch-1 lively interactions: idle fidgets, Star Spirit spring, multi-zone pokes & deep headpat', async () => {
  const vm = await import('node:vm');
  const makeStubCanvas = () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      clearRect() {},
      drawImage() {},
      save() {},
      restore() {},
      setTransform() {},
      getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)) }),
      putImageData() {}
    })
  });
  const ctxObj = {
    window: { AgyPhysics, AgyRigV6: { ACTIONS: { idle: { duration: 4.2 } }, evaluateState: () => ({}) } },
    document: { createElement: () => makeStubCanvas() },
    performance: { now: () => 1000 },
    Image: class { set src(_v) { if (this.onload) this.onload(); } },
    setTimeout,
    clearTimeout,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    Boolean,
    Promise
  };
  ctxObj.window.window = ctxObj.window;
  const mageSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'rig-v8-mage-renderer.js'), 'utf8');
  const engSrc = fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'live-rig-engine.js'), 'utf8');
  vm.runInNewContext(mageSrc, ctxObj);
  vm.runInNewContext(engSrc, ctxObj);

  const pack = getBuiltinPack();
  const engine = new ctxObj.window.AgyLiveRigEngine(makeStubCanvas());
  engine.isMageRig = true;
  engine.activeCore = ctxObj.window.AgyRigV8Mage;
  engine.renderer = { spec: pack.rig.spec };
  engine.padScale = pack.rig.spec.padScale;
  engine.setPose('idle');

  // 1. Multi-zone hitboxes map accurately to calibrated parts
  const sc = engine.getStarSpiritNormalizedCenter();
  const normZone = (u, v) => {
    const r = engine.hitTestInteractiveZone(u, v);
    return r ? { ...r } : null;
  };
  assert.deepEqual(normZone(sc.u, sc.v), { zone: 'star' });
  assert.deepEqual(normZone(0.36, 0.31), { zone: 'ear', side: 'L' });
  assert.deepEqual(normZone(0.64, 0.33), { zone: 'ear', side: 'R' });
  assert.deepEqual(normZone(0.40, 0.53), { zone: 'cheek', side: 'L' });
  assert.deepEqual(normZone(0.57, 0.53), { zone: 'cheek', side: 'R' });
  assert.deepEqual(normZone(0.50, 0.20), { zone: 'hat', side: 'R' });
  assert.deepEqual(normZone(0.47, 0.85), { zone: 'feet', side: 'L' });
  assert.equal(normZone(0.49, 0.67), null);

  // 2. Poking Star Spirit launches independent spin/squash/ripple & mage glance
  let starEvents = 0;
  engine.onStarInteract = () => { starEvents += 1; };
  assert.equal(engine.pokeStarSpirit(1.18, sc.u, sc.v), true);
  assert.equal(starEvents, 1);
  assert.ok(engine.starJoy > 0.9 && engine.starGlanceT > 1.0 && engine.starRippleT > 0);
  engine.step(0.05, 1050);
  const starPose = engine.composePose();
  assert.ok(Math.abs(starPose.starRot) > 8 && starPose.gazeX < -0.35);

  // 3. Cheek, hat & feet pokes drive their respective physical channels cleanly
  const partHits = [];
  engine.onPartInteract = (zone, side) => partHits.push(`${zone}:${side}`);
  assert.equal(engine.pokeCheek('L', 1.1), true);
  assert.ok(engine.cheekBlushL > 0.8 && engine.cheekBlushL > engine.cheekBlushR);
  assert.equal(engine.pokeHat('L', 1.1), true);
  assert.ok(engine.sp.hatY.v < -100);
  assert.equal(engine.pokeFeet('R', 1.1), true);
  assert.ok(engine.sp.legRRot.v < -130 && Math.abs(engine.sp.legRRot.v) > Math.abs(engine.sp.legLRot.v) * 4);
  assert.ok(engine.sp.legRLift.v > 25 && engine.sp.skirtFlip.v > 60);
  assert.equal(engine.pokeFeet('L', 1.1), true);
  assert.ok(engine.sp.legLRot.v > 110 && engine.sp.legLLift.v > 25);
  assert.deepEqual(partHits, ['cheek:L', 'hat:L', 'feet:R', 'feet:L']);

  // 4. Autonomous idle fidget triggers and cleanly expires without stuck eyes closed
  engine.starGlanceT = 0;
  engine.cheekShyT = 0;
  const kind = engine.triggerIdleFidget('double_blink');
  assert.equal(kind, 'double_blink');
  assert.equal(engine.needsHighFps(), true);
  let sawBlink = false;
  for (let i = 0; i < 65; i += 1) {
    engine.step(1 / 60, 1200 + i * 16.6);
    if (engine.composePose().blink > 0.5) sawBlink = true;
  }
  assert.equal(sawBlink, true);
  assert.equal(engine.idleFidget, null);
  assert.equal(engine.composePose().squint, 0);

  // 5. Continuous deep headpat builds petDeep and cleanly decays back to 0 on release
  for (let i = 0; i < 150; i += 1) {
    engine.petHappiness = 1.0;
    engine.petHoldT = 0.5;
    engine.step(1 / 60, 2500 + i * 16.6);
  }
  assert.ok(engine.petDeep > 0.85, `expected deep headpat > 0.85, got ${engine.petDeep}`);
  engine.petHoldT = 0;
  for (let i = 0; i < 260; i += 1) {
    engine.step(1 / 60, 5200 + i * 16.6);
  }
  assert.equal(engine.petSmooth, 0);
  assert.equal(engine.petDeep, 0);
});

test('AgyLiveRigEngine batch-2 physics/mood links & SoundFX storybook chimes work cleanly', async () => {
  const vm = await import('node:vm');
  const makeStubCanvas = () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      clearRect() {},
      drawImage() {},
      save() {},
      restore() {},
      setTransform() {},
      getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)) }),
      putImageData() {}
    })
  });
  let toneCount = 0;
  class FakeAudioCtx {
    constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
    resume() { return Promise.resolve(); }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() { toneCount += 1; },
        stop() {}
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {}
      };
    }
  }
  const ctxObj = {
    window: {
      AgyPhysics,
      AgyRigV6: { ACTIONS: { idle: { duration: 4.2 } }, evaluateState: () => ({}) },
      AudioContext: FakeAudioCtx
    },
    document: { createElement: () => makeStubCanvas() },
    performance: { now: () => 1000 },
    Image: class { set src(_v) { if (this.onload) this.onload(); } },
    setTimeout,
    clearTimeout,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    Boolean,
    Promise
  };
  ctxObj.window.window = ctxObj.window;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'rig-v8-mage-renderer.js'), 'utf8'), ctxObj);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'live-rig-engine.js'), 'utf8'), ctxObj);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'app', 'renderer', 'sound.js'), 'utf8'), ctxObj);

  const pack = getBuiltinPack();
  const engine = new ctxObj.window.AgyLiveRigEngine(makeStubCanvas());
  engine.isMageRig = true;
  engine.activeCore = ctxObj.window.AgyRigV8Mage;
  engine.renderer = { spec: pack.rig.spec };
  engine.padScale = pack.rig.spec.padScale;

  // 1. Error pose maps to idle + smooth errorMood (never stuck casting on error!)
  engine.setPose('error');
  assert.equal(engine.rigState, 'idle');
  engine.setUnreadError(true);
  for (let i = 0; i < 45; i += 1) engine.step(1 / 60, 1000 + i * 16.6);
  const errPose = engine.composePose();
  assert.ok(errPose.errorMood > 0.9);
  assert.ok(errPose.earLRot < -4 && errPose.earRRot > 4);
  // Clearing unread error & returning to idle smoothly clears errorMood
  engine.setPose('idle');
  engine.setUnreadError(false);
  for (let i = 0; i < 65; i += 1) engine.step(1 / 60, 2000 + i * 16.6);
  assert.equal(engine.errorMood, 0);

  // 2. High-speed flight drives windSquint & velocity-aligned gaze, then settles on landing
  engine.setPose('drag');
  for (let i = 0; i < 30; i += 1) {
    engine.setMotionTelemetry(980, -120, 1, 1 / 60);
    engine.step(1 / 60, 3200 + i * 16.6);
  }
  const fastPose = engine.composePose();
  assert.ok(engine.windSquint > 0.25 && fastPose.gazeX > 0.4 && fastPose.squint === 0);
  // Carried dangle produces leisurely independent anti-phase left/right leg oscillation (not locked together!)
  engine.setMotionTelemetry(0, 0, 1, 1 / 60);
  let maxLegDiff = 0;
  for (let i = 0; i < 95; i += 1) {
    engine.step(1 / 60, 3800 + i * 16.6);
    const dp = engine.composePose();
    maxLegDiff = Math.max(maxLegDiff, Math.abs(dp.legLRot - dp.legRRot));
  }
  assert.ok(maxLegDiff > 5.0, `expected independent anti-phase leg swing > 5.0 deg, got ${maxLegDiff}`);
  engine.notifyImpact('right', 620);
  assert.ok(engine.manualBlinkT === 0 && engine.sp.starX.v < -80);
  engine.setPose('idle');
  engine.notifyLanded(380);
  assert.ok(engine.landSettleT > 0.6);
  for (let i = 0; i < 80; i += 1) {
    engine.setMotionTelemetry(0, 0, 1, 1 / 60);
    engine.step(1 / 60, 4200 + i * 16.6);
  }
  assert.equal(engine.windSquint, 0);
  assert.equal(engine.landSettleT, 0);

  // 3. Zero-gravity float & PostToolUse pulse & night factor override
  engine.setZeroGravity(true);
  engine.setNightFactor(0.85);
  engine.step(0.1, 6000);
  const zgPose = engine.composePose();
  assert.equal(zgPose.zeroGravity, true);
  assert.equal(zgPose.nightFactor, 0.85);

  engine.setPose('thinking');
  engine.notifyToolPulse(false);
  assert.equal(engine.toolPulse, 1);
  assert.equal(engine.composePose().toolPulse, 1);
  for (let i = 0; i < 60; i += 1) engine.step(1 / 60, 6200 + i * 16.6);
  assert.equal(engine.toolPulse, 0);

  // 4. Storybook gentle chimes execute cleanly via WebAudio
  const sfx = new ctxObj.window.AgySoundFX();
  sfx.play('star');
  sfx.play('hat');
  sfx.play('cheek');
  sfx.play('pulse');
  assert.equal(toneCount, 5);

  // 5. Smooth low-power adaptive FPS + Dual-Bank Calm Idle Ring Cache (60 breath + 28 blink slots):
  //    calm breathing runs smoothly at 15 fps (cached), natural double-blink boosts to 45 fps (cached),
  //    all autonomous idle fidgets & near-pet interactions run at full 60 fps, steady casting at 32 fps!
  engine.setPose('idle');
  engine.setZeroGravity(true);
  engine.setUnreadError(false);
  engine.idleFidget = null;
  engine.nextFidgetIn = 999;
  engine.toolPulse = 0;
  engine.setCursorGaze(0.2, 0.1, 300, 1);
  for (let i = 0; i < 120; i += 1) engine.step(1 / 30, 8000 + i * 33.3);
  engine.phase = 0.25;
  assert.equal(engine.needsHighFps(), false);
  assert.equal(engine.getTargetFps(), 15);
  assert.equal(engine.canUseCalmIdleCache(), true);
  // Natural double-blink sub-window boosts to silky 45 fps while staying cached in blink bank!
  engine.phase = 0.68;
  assert.equal(engine.isIdleBlinkWindow(), true);
  assert.equal(engine.getTargetFps(), 45);
  assert.equal(engine.canUseCalmIdleCache(), true);
  engine.phase = 0.25;
  // Every autonomous idle fidget runs at full 60 fps for crisp, fluid motion
  engine.triggerIdleFidget('curious_scan');
  assert.equal(engine.needsHighFps(), true);
  assert.equal(engine.getTargetFps(), 60);
  engine.idleFidget = null;
  // Steady spellcasting uses smooth 32 fps cadence
  engine.setPose('thinking');
  engine.fadeAlpha = 0;
  for (let i = 0; i < 60; i += 1) engine.step(1 / 30, 12000 + i * 33.3);
  assert.equal(engine.getTargetFps(), 32);
  // Moving cursor anywhere in gaze range wakes full 60 fps for silky head-turn tracking!
  engine.setPose('idle');
  engine.fadeAlpha = 0;
  engine.setCursorGaze(0.65, -0.2, 820, 1);
  assert.equal(engine.needsHighFps(), true);
  assert.equal(engine.getTargetFps(), 60);
  engine.setCursorGaze(-0.4, 0.15, 220, 1);
  assert.equal(engine.getTargetFps(), 60);
  engine.pokeHat('L', 1.0);
  assert.equal(engine.needsHighFps(), true);
  assert.equal(engine.getTargetFps(), 60);
});
