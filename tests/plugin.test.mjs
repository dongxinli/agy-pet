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
const { getBuiltinPack } = require('../app/core/pack-loader');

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

test('builtin v7 complete-layer live-rig pack loads all 4 native states, unique parts, and props with valid URLs', () => {
  const pack = getBuiltinPack();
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
