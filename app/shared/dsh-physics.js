/**
 * Desktop rigid-body & smooth spring physics suite for Agy Pet (v3 physics upgrade,
 * built atop the MIT PC2005-cloud/dsh-pet multi-monitor geometry & throw architecture).
 *
 * Key physics improvements over legacy v2:
 * - Frame-rate-independent sub-stepped semi-implicit 2nd-order spring integrator (`stepSpring1D`
 *   & upgraded `springStep`) eliminating explicit-Euler jitter / overshoot drift at high `dt`.
 * - Exponential tangential friction decay (`exp(-mu * dt)`) decoupled per surface orientation:
 *   crisp ground rolling decay on the floor vs. low-drag slick deflection on vertical walls & ceiling.
 * - Subtle aerodynamic drag (`AIR_DRAG`) during gravity flights for natural light-chibi trajectories.
 * - Smooth angular inertia & directional squash-stretch spring helpers for organic collar-lift pendulum
 *   sway, wall-normal compression (compress X on side walls, Y on floor/ceiling), and gentle settle.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AgyPhysics = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CONSTANTS = {
    SPRING_K: 260,
    SPRING_C: 32.6, // zeta = c / (2 * sqrt(k)) ~= 1.011 (critically-to-slightly over-damped silky tracking)
    SPRING_MAX_SUBDT: 0.004,
    TRAIL_KEEP_MS: 200,
    RELEASE_WINDOW_MS: 145,
    RELEASE_STALE_MS: 145,
    MIN_SPAN_MS: 18,
    SEG_MIN_DT_MS: 7,
    DEAD_ZONE_SPEED: 460,
    MAX_THROW_SPEED: 3400,
    PEAK_WEIGHT: 0.46,
    ACCEL_REF: 8200,
    ACCEL_GAIN_MAX: 0.55,
    GRAVITY: 1460,
    AIR_DRAG: 0.22,
    RESTITUTION: 0.72,
    WALL_RESTITUTION_RATIO: 0.94,
    GROUND_FRICTION: 3.4,
    WALL_FRICTION_RATIO: 0.34,
    ZERO_G_DAMPING: 1.42,
    DEFAULT_THROW_POWER: 1,
    REST_NORMAL: 46,
    REST_TANGENT: 16,
    REST_NORMAL_EPS: 1,
    MAX_STEP_DT: 0.05,
    SQ_SQUASH: 0.68,
    SQ_MAX_SQUASH: 0.62,
    SQ_DURATION_MS: 240,
    SQ_SOFT_SPEED: 260,
    SQ_HARD_SPEED: 1550,
    TILT_RECOVER_HZ: 16,
    THROW_SPEED_ANCHOR: 1240,
    SLINGSHOT_REF_RATIO: 0.58,
    SLINGSHOT_DOUBLE_MS: 330,
    SUBSTEP_PX: 7,
    SUBSTEP_MAX: 64,
    DRAG_THRESHOLD: 5,
    MIN_REACHABLE_PX: 56
  };

  const DEFAULT_PHYSICS = {
    gravity: CONSTANTS.GRAVITY,
    airDrag: CONSTANTS.AIR_DRAG,
    restitution: CONSTANTS.RESTITUTION,
    groundFriction: CONSTANTS.GROUND_FRICTION,
    ceilingBounce: true,
    throwPower: CONSTANTS.DEFAULT_THROW_POWER,
    dragSpring: true,
    flightTilt: true,
    zeroGravity: false
  };

  const CONTACT_NORMALS = {
    left: { nx: 1, ny: 0 },
    right: { nx: -1, ny: 0 },
    ceiling: { nx: 0, ny: 1 },
    floor: { nx: 0, ny: -1 }
  };

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const clampAxis = (want, min, max) => Math.min(Math.max(want, min), Math.max(min, max));
  const rectRight = (r) => r.x + r.width;
  const rectBottom = (r) => r.y + r.height;

  // --- Unconditionally smooth semi-implicit sub-stepped 2nd-order damped spring ---
  function stepSpring1D(state, target, omega, zeta, dtRaw, minVal = -Infinity, maxVal = Infinity) {
    const dt = Math.min(Math.max(Number(dtRaw) || 0, 0), CONSTANTS.MAX_STEP_DT);
    if (dt <= 0) return state;
    const w = Math.max(0.1, omega);
    const z = Math.max(0.05, zeta);
    const k = w * w;
    const c = 2 * z * w;
    const steps = Math.max(1, Math.min(16, Math.ceil(dt / CONSTANTS.SPRING_MAX_SUBDT)));
    const h = dt / steps;
    let x = Number.isFinite(state.x) ? state.x : target;
    let v = Number.isFinite(state.v) ? state.v : 0;
    for (let i = 0; i < steps; i += 1) {
      const a = (target - x) * k - v * c;
      v += a * h;
      x += v * h;
      if (x < minVal) {
        x = minVal;
        if (v < 0) v *= -0.18;
      } else if (x > maxVal) {
        x = maxVal;
        if (v > 0) v *= -0.18;
      }
    }
    state.x = Math.abs(x - target) < 1e-4 && Math.abs(v) < 1e-3 ? target : x;
    state.v = state.x === target ? 0 : v;
    return state;
  }

  // --- displays.ts ---
  function pointInRect(r, x, y) {
    return x >= r.x && x < rectRight(r) && y >= r.y && y < rectBottom(r);
  }

  function indexAtPoint(rects, x, y) {
    for (let i = 0; i < rects.length; i += 1) {
      if (pointInRect(rects[i], x, y)) return i;
    }
    return -1;
  }

  function distToRectSq(r, x, y) {
    const dx = Math.max(r.x - x, 0, x - rectRight(r));
    const dy = Math.max(r.y - y, 0, y - rectBottom(r));
    return dx * dx + dy * dy;
  }

  function nearestIndex(rects, x, y) {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < rects.length; i += 1) {
      const d = distToRectSq(rects[i], x, y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  function clampPointInRect(r, x, y) {
    return {
      x: Math.min(Math.max(x, r.x), rectRight(r) - 1),
      y: Math.min(Math.max(y, r.y), rectBottom(r) - 1)
    };
  }

  function clampPointToRegion(rects, x, y) {
    if (indexAtPoint(rects, x, y) >= 0) return { x, y };
    const i = nearestIndex(rects, x, y);
    return i < 0 ? { x, y } : clampPointInRect(rects[i], x, y);
  }

  // --- contact.ts (orientation-aware restitution & dt-invariant exponential friction) ---
  function resolveContact(speed, edge, physics, dt) {
    const { nx, ny } = CONTACT_NORMALS[edge];
    const tx = -ny;
    const ty = nx;
    const vn = speed.vx * nx + speed.vy * ny;
    const vt = speed.vx * tx + speed.vy * ty;
    const isFloor = edge === 'floor';
    const baseRest = Number.isFinite(physics?.restitution) ? physics.restitution : CONSTANTS.RESTITUTION;
    const rest = isFloor ? baseRest : baseRest * CONSTANTS.WALL_RESTITUTION_RATIO;
    const approach = Math.max(0, -vn);
    // Low-speed impacts settle cleanly onto the taskbar without micro-bouncing indefinitely
    const speedFade = approach < CONSTANTS.REST_NORMAL * 2.4 ? clamp((approach - CONSTANTS.REST_NORMAL) / (CONSTANTS.REST_NORMAL * 1.4), 0, 1) : 1;
    const normalSpeed = approach < CONSTANTS.REST_NORMAL ? 0 : approach * rest * (0.65 + 0.35 * speedFade);
    const baseMu = Number.isFinite(physics?.groundFriction) ? physics.groundFriction : CONSTANTS.GROUND_FRICTION;
    const mu = isFloor ? baseMu : baseMu * CONSTANTS.WALL_FRICTION_RATIO;
    const tangentSpeed = vt * Math.exp(-mu * Math.max(0, dt));
    return {
      vx: normalSpeed * nx + tangentSpeed * tx,
      vy: normalSpeed * ny + tangentSpeed * ty,
      normalSpeed,
      tangentSpeed
    };
  }

  function isRestingOnContacts(edges, speed) {
    if (!edges || edges.length === 0) return false;
    return edges.every((edge) => {
      const { nx, ny } = CONTACT_NORMALS[edge];
      const normal = Math.abs(speed.vx * nx + speed.vy * ny);
      const tangent = Math.abs(speed.vx * -ny + speed.vy * nx);
      return normal < CONSTANTS.REST_NORMAL_EPS && tangent < CONSTANTS.REST_TANGENT;
    });
  }

  // --- spring.ts (sub-stepped stability while preserving legacy scalar API) ---
  function springStep(v, x, target, dtRaw, power = CONSTANTS.DEFAULT_THROW_POWER) {
    const dt = Math.min(Math.max(Number(dtRaw) || 0, 0), CONSTANTS.MAX_STEP_DT);
    if (dt <= 0) return v;
    const p = Math.max(0.1, Number.isFinite(power) ? power : 1);
    const steps = Math.max(1, Math.min(16, Math.ceil(dt / CONSTANTS.SPRING_MAX_SUBDT)));
    const h = dt / steps;
    let curX = x;
    let curV = v;
    const k = CONSTANTS.SPRING_K * p;
    const c = CONSTANTS.SPRING_C * Math.sqrt(p);
    for (let i = 0; i < steps; i += 1) {
      curV += ((target - curX) * k - curV * c) * h;
      curX += curV * h;
    }
    return curV;
  }

  function stepDragSpring2D(pos, vel, target, dtRaw, power = 1.0) {
    const p = Math.max(0.1, Number.isFinite(power) ? power : 1);
    const omega = Math.sqrt(CONSTANTS.SPRING_K * p);
    const zeta = CONSTANTS.SPRING_C / (2 * Math.sqrt(CONSTANTS.SPRING_K));
    const sx = stepSpring1D({ x: pos.x, v: vel.vx }, target.x, omega, zeta, dtRaw);
    const sy = stepSpring1D({ x: pos.y, v: vel.vy }, target.y, omega, zeta, dtRaw);
    return { x: sx.x, y: sy.x, vx: sx.v, vy: sy.v };
  }

  function softClampSpeed(speed) {
    if (speed <= 0) return 0;
    return CONSTANTS.MAX_THROW_SPEED * (1 - Math.exp(-speed / CONSTANTS.MAX_THROW_SPEED));
  }

  // --- release.ts (exponentially recency-weighted release direction + peak/accel gain) ---
  function trimTrail(trail, now) {
    const cutoff = now - CONSTANTS.TRAIL_KEEP_MS;
    let i = 0;
    while (i < trail.length && trail[i].t < cutoff) i += 1;
    return i === 0 ? trail : trail.slice(i);
  }

  function estimateReleaseVelocity(trail, now, physics = DEFAULT_PHYSICS) {
    if (!Array.isArray(trail) || trail.length === 0) return null;
    const last = trail[trail.length - 1];
    if (now - last.t > CONSTANTS.RELEASE_STALE_MS) return null;
    const win = trail.filter((s) => now - s.t <= CONSTANTS.RELEASE_WINDOW_MS);
    if (win.length < 2) return null;

    const t0 = win[0].t;
    const x0 = win[0].x;
    const y0 = win[0].y;
    const t1 = win[win.length - 1].t;
    const x1 = win[win.length - 1].x;
    const y1 = win[win.length - 1].y;
    const spanMs = t1 - t0;
    if (spanMs < CONSTANTS.MIN_SPAN_MS) return null;

    let wVx = 0;
    let wVy = 0;
    let wSum = 0;
    const segSpeeds = [];
    let px = x0;
    let py = y0;
    let pt = t0;
    for (let i = 1; i < win.length; i += 1) {
      const s = win[i];
      const dt = s.t - pt;
      if (dt >= CONSTANTS.SEG_MIN_DT_MS) {
        const svx = ((s.x - px) / dt) * 1000;
        const svy = ((s.y - py) / dt) * 1000;
        const ageMs = Math.max(0, t1 - s.t);
        const weight = Math.exp(-ageMs / 55) * dt;
        wVx += svx * weight;
        wVy += svy * weight;
        wSum += weight;
        segSpeeds.push({ speed: Math.hypot(svx, svy), tEnd: s.t });
        px = s.x;
        py = s.y;
        pt = s.t;
      }
    }

    const chordVx = ((x1 - x0) / spanMs) * 1000;
    const chordVy = ((y1 - y0) / spanMs) * 1000;
    const baseVx = wSum > 0 ? chordVx * 0.42 + (wVx / wSum) * 0.58 : chordVx;
    const baseVy = wSum > 0 ? chordVy * 0.42 + (wVy / wSum) * 0.58 : chordVy;
    const baseSpeed = Math.hypot(baseVx, baseVy);
    if (baseSpeed < 1e-6) return null;

    const peakSpeed = segSpeeds.length ? Math.max(...segSpeeds.map((v) => v.speed)) : baseSpeed;
    let accel = 0;
    if (segSpeeds.length >= 2) {
      const lastSeg = segSpeeds[segSpeeds.length - 1];
      const firstSeg = segSpeeds[0];
      accel =
        (lastSeg.speed - firstSeg.speed) /
        Math.max((lastSeg.tEnd - firstSeg.tEnd) / 1000, CONSTANTS.MIN_SPAN_MS / 1000);
    }

    const speedBeforeClamp =
      ((1 - CONSTANTS.PEAK_WEIGHT) * baseSpeed + CONSTANTS.PEAK_WEIGHT * peakSpeed) *
      (1 + Math.min(Math.max(accel, 0) / CONSTANTS.ACCEL_REF, 1) * CONSTANTS.ACCEL_GAIN_MAX);
    const throwPower = Number.isFinite(physics?.throwPower) ? physics.throwPower : 1;
    const speed = softClampSpeed(speedBeforeClamp) * throwPower;
    if (speed < CONSTANTS.DEAD_ZONE_SPEED) return null;
    return {
      vx: (baseVx / baseSpeed) * speed,
      vy: (baseVy / baseSpeed) * speed
    };
  }

  function slingshotVelocity(pullX, pullY, petSize, throwPower = 1) {
    const dist = Math.hypot(pullX, pullY);
    const ref = petSize > 0 ? petSize * CONSTANTS.SLINGSHOT_REF_RATIO : 0;
    if (!(ref > 0) || !(dist > 10)) return null;
    const power = dist / ref;
    const speed = softClampSpeed(CONSTANTS.THROW_SPEED_ANCHOR * Math.max(0, power)) * Math.max(0, throwPower);
    if (speed === 0) return null;
    return { vx: (-pullX / dist) * speed, vy: (-pullY / dist) * speed };
  }

  // --- throw.ts ---
  function throwBoundsIn(area, bodyW, bodyH, inset = { left: 0, right: 0, top: 0, bottom: 0 }) {
    return {
      minX: area.x - (inset.left || 0),
      minY: area.y - (inset.top || 0),
      maxX: rectRight(area) - bodyW + (inset.right || 0),
      maxY: rectBottom(area) - bodyH + (inset.bottom || 0)
    };
  }

  function throwSpace(o) {
    const bodyW = o.bodyW;
    const bodyH = o.bodyH || o.bodyW;
    const inset = o.inset || { left: 0, right: 0, top: 0, bottom: 0 };
    return {
      bounds: o.areas.map((a) => throwBoundsIn(a, bodyW, bodyH, inset)),
      areas: o.areas,
      panels: o.panels && o.panels.length === o.areas.length ? o.panels : o.areas,
      bodyW,
      bodyH,
      inset
    };
  }

  function screenOfBox(space, x, y) {
    const cx = x + space.bodyW / 2;
    const cy = y + space.bodyH / 2;
    const hit = indexAtPoint(space.areas, cx, cy);
    return hit >= 0 ? hit : Math.max(0, nearestIndex(space.areas, cx, cy));
  }

  function throwStepRegion(s, dtRaw, space, physics = DEFAULT_PHYSICS, lockScreen = -1, gravity) {
    const dt = Math.min(Math.max(dtRaw, 0), CONSTANTS.MAX_STEP_DT);
    const zeroG = Boolean(physics.zeroGravity);
    const g = gravity ?? { gx: 0, gy: zeroG ? 0 : physics.gravity };
    let { x, y, vx, vy } = s;

    vx += g.gx * dt;
    vy += g.gy * dt;
    const dragCoeff = zeroG ? CONSTANTS.ZERO_G_DAMPING : (Number.isFinite(physics?.airDrag) ? physics.airDrag : CONSTANTS.AIR_DRAG);
    if (dragCoeff > 0) {
      const air = Math.exp(-dragCoeff * dt);
      vx *= air;
      vy *= air;
    }
    x += vx * dt;
    y += vy * dt;

    if (!space.areas || space.areas.length === 0) {
      return { x, y, vx, vy, screen: -1, bounced: false, atRest: false, hit: null, contacts: [] };
    }

    let bounced = false;
    let hit = null;
    const contacts = [];
    const record = (edge, speed) => {
      contacts.push(edge);
      if (hit === null || speed > hit.speed) hit = { edge, speed };
    };

    const locked = Number.isInteger(lockScreen) && lockScreen >= 0 && lockScreen < space.areas.length;
    const pick = (i) => (locked ? lockScreen : i);

    let cur = screenOfBox(space, x, y);
    let b = space.bounds[pick(cur)];
    let a = space.areas[pick(cur)];
    const pa = space.panels[pick(cur)] || a;
    const cy = clamp(y + space.bodyH / 2, pa.y + 1, rectBottom(pa) - 1);

    if (x < b.minX) {
      if (locked || indexAtPoint(space.panels, pa.x - 1, cy) < 0) {
        record('left', Math.abs(vx));
        x = b.minX;
        const out = resolveContact({ vx, vy }, 'left', physics, dt);
        vx = out.vx;
        vy = out.vy;
        bounced = true;
      }
    } else if (x > b.maxX) {
      if (locked || indexAtPoint(space.panels, rectRight(pa), cy) < 0) {
        record('right', Math.abs(vx));
        x = b.maxX;
        const out = resolveContact({ vx, vy }, 'right', physics, dt);
        vx = out.vx;
        vy = out.vy;
        bounced = true;
      }
    }

    cur = screenOfBox(space, x, y);
    b = space.bounds[pick(cur)];
    a = space.areas[pick(cur)];
    const pa2 = space.panels[pick(cur)] || a;
    const cx = clamp(x + space.bodyW / 2, pa2.x + 1, rectRight(pa2) - 1);

    if (y < b.minY) {
      if ((physics.ceilingBounce !== false || zeroG) && (locked || indexAtPoint(space.panels, cx, pa2.y - 1) < 0)) {
        record('ceiling', Math.abs(vy));
        y = b.minY;
        const out = resolveContact({ vx, vy }, 'ceiling', physics, dt);
        vx = out.vx;
        vy = out.vy;
        bounced = true;
      }
    } else if (y >= b.maxY) {
      if (locked || indexAtPoint(space.panels, cx, rectBottom(pa2)) < 0) {
        record('floor', Math.abs(vy));
        y = b.maxY;
        const out = resolveContact({ vx, vy }, 'floor', physics, dt);
        vx = out.vx;
        vy = out.vy;
        bounced = true;
      }
    }

    cur = pick(screenOfBox(space, x, y));
    let atRest = isRestingOnContacts(contacts, { vx, vy });
    if (zeroG && Math.hypot(vx, vy) < 18) {
      vx = 0;
      vy = 0;
      atRest = true;
    }

    return { x, y, vx, vy, screen: cur, bounced, atRest, hit, contacts };
  }

  function throwSubsteps(vx, vy, dt) {
    const travel = Math.hypot(vx, vy) * Math.min(Math.max(dt, 0), CONSTANTS.MAX_STEP_DT);
    if (!(travel > CONSTANTS.SUBSTEP_PX)) return 1;
    return Math.min(CONSTANTS.SUBSTEP_MAX, Math.ceil(travel / CONSTANTS.SUBSTEP_PX));
  }

  function runThrowSubsteps(s, dtRaw, stepFn) {
    const substeps = throwSubsteps(s.vx, s.vy, dtRaw);
    if (substeps === 1) return stepFn(s, dtRaw);
    const subDt = Math.min(Math.max(dtRaw, 0), CONSTANTS.MAX_STEP_DT) / substeps;
    let res = stepFn(s, subDt);
    let bounced = res.bounced;
    let hit = res.hit;
    const contacts = [...res.contacts];
    for (let i = 1; i < substeps && !res.atRest; i += 1) {
      res = stepFn(res, subDt);
      if (res.bounced) bounced = true;
      if (res.hit !== null && (hit === null || res.hit.speed > hit.speed)) hit = res.hit;
      for (const edge of res.contacts) {
        if (!contacts.includes(edge)) contacts.push(edge);
      }
    }
    return { ...res, bounced, hit, contacts };
  }

  function throwFrameRegion(s, dtRaw, space, physics = DEFAULT_PHYSICS, lockScreen = -1, gravity) {
    return runThrowSubsteps(s, dtRaw, (cur, subDt) =>
      throwStepRegion(cur, subDt, space, physics, lockScreen, gravity)
    );
  }

  // --- squash.ts ---
  function landingSquash(impactSpeed) {
    const t = clamp(
      (Math.abs(impactSpeed) - CONSTANTS.SQ_SOFT_SPEED) / (CONSTANTS.SQ_HARD_SPEED - CONSTANTS.SQ_SOFT_SPEED),
      0,
      1
    );
    return Math.min(0.84, 1 - t * (1 - CONSTANTS.SQ_MAX_SQUASH));
  }

  function squashScale(u, squash = CONSTANTS.SQ_SQUASH) {
    if (u < 0.42) {
      const p = u / 0.42;
      return 1 - (1 - squash) * p * p;
    }
    const p = (u - 0.42) / 0.58;
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const f = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
    return Math.min(1.11, squash + (1 - squash) * Math.max(f, 0));
  }

  // --- tilt.ts ---
  function headingToTilt(vx, vy) {
    let deg = (Math.atan2(vy, vx) * 180) / Math.PI + 90;
    while (deg > 180) deg -= 360;
    while (deg <= -180) deg += 360;
    return deg;
  }

  function flightTiltDeg(vx, vy) {
    if (vx === 0 && vy === 0) return 0;
    const speed = Math.hypot(vx, vy);
    const speedScale = clamp(speed / 950, 0.2, 1.0);
    return clamp(headingToTilt(vx, vy) * 0.38 * speedScale, -38, 38);
  }

  function easeTiltDeg(current, target, dt) {
    const alpha = 1 - Math.exp(-CONSTANTS.TILT_RECOVER_HZ * Math.max(0, dt));
    const next = current + (target - current) * alpha;
    return Math.abs(next - target) < 0.05 ? target : next;
  }

  function petTransform(opts) {
    const parts = [];
    const floatY = opts.floatY ?? 0;
    if (Math.abs(floatY) > 0.02) parts.push(`translate3d(0, ${floatY.toFixed(2)}px, 0)`);
    const tilt = opts.tiltDeg ?? 0;
    if (Math.abs(tilt) > 0.05) parts.push(`rotate(${tilt.toFixed(2)}deg)`);
    if (opts.facing === -1) parts.push('scaleX(-1)');
    const sy = opts.scaleY ?? 1;
    const sx = opts.scaleXExtra ?? (Math.abs(sy - 1) > 0.002 ? 1 / Math.sqrt(clamp(sy, 0.55, 1.45)) : 1);
    const anchorX = opts.anchorX ?? 0; // -1 left wall, 0 center, +1 right wall
    const anchorY = opts.anchorY ?? 1; // -1 ceiling, 0 center, +1 floor
    if (Math.abs(sx - 1) > 0.002 || Math.abs(sy - 1) > 0.002) {
      if (anchorX !== 0) parts.push(`translateX(${((1 - sx) * 42 * anchorX).toFixed(2)}%)`);
      if (anchorY !== 0) parts.push(`translateY(${((1 - sy) * 46 * anchorY).toFixed(2)}%)`);
      parts.push(`scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);
    }
    return parts.join(' ');
  }

  // --- motion.ts ---
  function fitWindowInArea(o) {
    const wantX = o.bodyX - o.insetX;
    const wantY = o.bodyY - o.insetY;
    if (o.pin) {
      const x = clampAxis(wantX, o.pin.x, rectRight(o.pin) - o.width);
      const y = clampAxis(wantY, o.pin.y, rectBottom(o.pin) - o.height);
      return { x, y, width: o.width, height: o.height, offsetX: o.bodyX - x, offsetY: o.bodyY - y };
    }
    if (!o.area) {
      return { x: wantX, y: wantY, width: o.width, height: o.height, offsetX: o.insetX, offsetY: o.insetY };
    }
    const reach = o.reach ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const bodyX = clampAxis(o.bodyX, o.area.x - reach.left, rectRight(o.area) - o.bodyWidth + reach.right);
    const bodyY = clampAxis(o.bodyY, o.area.y - reach.top, rectBottom(o.area) - o.bodyHeight + reach.bottom);
    const x = clampAxis(bodyX - o.insetX, o.area.x, rectRight(o.area) - o.width);
    const y = clampAxis(bodyY - o.insetY, o.area.y, rectBottom(o.area) - o.height);
    return { x, y, width: o.width, height: o.height, offsetX: bodyX - x, offsetY: bodyY - y };
  }

  function windowFitKey(fit) {
    return `${Math.round(fit.x)},${Math.round(fit.y)},${Math.round(fit.width)},${Math.round(fit.height)},${Math.round(fit.offsetX)},${Math.round(fit.offsetY)}`;
  }

  return {
    CONSTANTS,
    DEFAULT_PHYSICS,
    CONTACT_NORMALS,
    clamp,
    rectRight,
    rectBottom,
    stepSpring1D,
    stepDragSpring2D,
    pointInRect,
    indexAtPoint,
    nearestIndex,
    clampPointToRegion,
    resolveContact,
    isRestingOnContacts,
    springStep,
    softClampSpeed,
    trimTrail,
    estimateReleaseVelocity,
    slingshotVelocity,
    throwBoundsIn,
    throwSpace,
    screenOfBox,
    throwStepRegion,
    throwSubsteps,
    throwFrameRegion,
    landingSquash,
    squashScale,
    flightTiltDeg,
    easeTiltDeg,
    petTransform,
    fitWindowInArea,
    windowFitKey
  };
});
