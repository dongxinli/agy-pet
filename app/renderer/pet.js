(() => {
  'use strict';

  const P = window.AgyPhysics;
  const stage = document.getElementById('stage');
  const hitbox = document.getElementById('pet-hitbox');
  const hoverAura = document.getElementById('hover-aura');
  const motionRig = document.getElementById('motion-rig');
  const rigCanvas = document.getElementById('rig-canvas');
  const mediaStage = document.getElementById('media-stage');
  const fxCanvas = document.getElementById('fx-canvas');
  const fxCtx = fxCanvas.getContext('2d');
  const bubbleEl = document.getElementById('bubble');
  const bubbleIconEl = document.getElementById('bubble-icon');
  const bubbleTextEl = document.getElementById('bubble-text');
  const statusPillEl = document.getElementById('status-pill');
  const pillTextEl = document.getElementById('pill-text');

  const sound = new window.AgySoundFX();
  const rigEngine = new window.AgyLiveRigEngine(rigCanvas);
  rigEngine.onPettingHeart = (u, v, isDeep) => {
    const su = getMirrorFlag() === -1 ? 1 - u : u;
    const px = 22 + su * metrics.petBox;
    const py = 16 + v * metrics.petBox;
    spawnSparkles('heart', isDeep ? 3 : 2, px, py);
    if (isDeep) {
      spawnSparkles('star', 2, px, py);
      const now = performance.now();
      if (!settings.dnd && settings.soundEnabled && now - lastDeepPetSoundAt > 2200) {
        lastDeepPetSoundAt = now;
        sound.play('cheek');
      }
    }
  };
  rigEngine.onEarInteract = (_side, u, v, isPoke) => {
    const su = getMirrorFlag() === -1 ? 1 - u : u;
    spawnSparkles('star', isPoke ? 3 : 1, 22 + su * metrics.petBox, 18 + v * metrics.petBox);
  };
  rigEngine.onStarInteract = (u, v, isPoke) => {
    const su = getMirrorFlag() === -1 ? 1 - u : u;
    spawnSparkles('star', isPoke ? 5 : 2, 22 + su * metrics.petBox, 18 + v * metrics.petBox);
  };
  rigEngine.onPartInteract = (zone, _side, u, v) => {
    const su = getMirrorFlag() === -1 ? 1 - u : u;
    const px = 22 + su * metrics.petBox;
    const py = 18 + v * metrics.petBox;
    if (zone === 'cheek') {
      spawnSparkles('heart', 2, px, py);
    } else if (zone === 'hat') {
      spawnSparkles('star', 4, px, py);
    } else if (zone === 'feet') {
      spawnSparkles('star', 3, px, py);
    }
  };
  const mediaPlayer = new window.AgyMediaPlayer(mediaStage, () => {
    window.agyPet.notifyClipEnded();
  });

  let settings = {
    scale: 1,
    wanderEnabled: false,
    dragSpring: true,
    throwEnabled: true,
    zeroGravity: false
  };
  let metrics = { petBox: 236, marginX: 80, marginTop: 132, marginBottom: 38, width: 396, height: 406 };
  let displays = {
    primaryIndex: 0,
    areas: [{ x: 0, y: 0, width: 1920, height: 1040 }],
    panels: [{ x: 0, y: 0, width: 1920, height: 1080 }]
  };
  let activePack = { id: 'builtin-astral-neko', kind: 'live-rig', rig: null };

  // Authentic dsh-pet coordinate model: we track tight character BODY box (bodyPos.x, bodyPos.y) in screen space!
  const bodyPos = { x: 1256, y: 742 };
  const winOffset = { x: 56, y: 92 };
  let lastFitKey = '';

  let facing = 1;
  let lastFlipAt = 0;
  let targetPose = 'idle';
  let displayedPose = '';
  let lastWorldGaze = { gx: 0, gy: 0, dist: 500 };

  const drag = {
    active: false,
    dragging: false,
    sling: false,
    sxDown: 0,
    syDown: 0,
    downU: -1,
    downV: -1,
    startBodyX: 0,
    startBodyY: 0,
    targetX: 0,
    targetY: 0,
    vx: 0,
    vy: 0,
    trail: [],
    lastPressAt: 0
  };

  let throwState = null; // { x, y, vx, vy, prevGrounded }
  let wanderState = null; // { targetX, speed }
  let nextWanderDecisionAt = performance.now() + 7500;
  let idleSpinUntil = 0;
  let nextIdleSpinAt = performance.now() + 26000;

  const tiltSpring = { x: 0, v: 0 };
  const squashSpring = { x: 1, v: 0, axis: 'y', anchorX: 0, anchorY: 1 };
  let isInteractive = false;
  let clickTimer = null;
  let justDragged = false;
  let bubbleTimer = null;

  const particles = [];
  let particleAcc = 0;
  let nightDustAcc = 0;
  let keySparkAcc = 0;
  let lastSeenToolAt = 0;
  let lastToolPulseSoundAt = 0;
  let lastDeepPetSoundAt = 0;

  function applyMetrics(m) {
    if (!m) return;
    metrics = m;
    stage.style.setProperty('--pet-box', `${m.petBox}px`);
    rigEngine.resize(m.petBox);

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const pad = 44;
    fxCanvas.width = Math.round((m.petBox + pad) * dpr);
    fxCanvas.height = Math.round((m.petBox + pad) * dpr);
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * Tight sprite collision inset matching the v7 rendered non-transparent silhouette (padScale=0.91):
   * long flowing hair touches left/right edges and Mary Jane shoes rest right on the taskbar!
   */
  function getTightBodyInset() {
    const b = metrics.petBox;
    const f = activePack?.rig?.spec?.insetFracs || { left: 0.194, right: 0.194, top: 0.130, bottom: 0.026 };
    return {
      left: Math.round(b * f.left),
      right: Math.round(b * f.right),
      top: Math.round(b * f.top),
      bottom: Math.round(b * f.bottom)
    };
  }

  function buildThrowSpace() {
    return P.throwSpace({
      areas: displays.areas,
      panels: displays.panels,
      bodyW: metrics.petBox,
      bodyH: metrics.petBox,
      inset: getTightBodyInset()
    });
  }

  function buildPhysicsParams() {
    return {
      ...P.DEFAULT_PHYSICS,
      zeroGravity: Boolean(settings.zeroGravity),
      dragSpring: settings.dragSpring !== false
    };
  }

  function commitBodyPosition(bx, by) {
    bodyPos.x = bx;
    bodyPos.y = by;

    // Fit window around body; if not clamped by OS, offsetX === marginX and offsetY === marginTop
    const fit = P.fitWindowInArea({
      bodyX: bx,
      bodyY: by,
      width: metrics.width,
      height: metrics.height,
      bodyWidth: metrics.petBox,
      bodyHeight: metrics.petBox,
      insetX: metrics.marginX,
      insetY: metrics.marginTop
    });

    if (Math.round(fit.offsetX) !== Math.round(winOffset.x) || Math.round(fit.offsetY) !== Math.round(winOffset.y)) {
      winOffset.x = Math.round(fit.offsetX);
      winOffset.y = Math.round(fit.offsetY);
      stage.style.setProperty('--offset-x', `${winOffset.x}px`);
      stage.style.setProperty('--offset-y', `${winOffset.y}px`);
    } else {
      stage.style.setProperty('--offset-x', `${Math.round(fit.offsetX)}px`);
      stage.style.setProperty('--offset-y', `${Math.round(fit.offsetY)}px`);
    }

    const key = P.windowFitKey(fit);
    if (key !== lastFitKey) {
      lastFitKey = key;
      window.agyPet.setBounds({
        x: Math.round(fit.x),
        y: Math.round(fit.y),
        width: Math.round(fit.width),
        height: Math.round(fit.height),
        offsetX: Math.round(fit.offsetX),
        offsetY: Math.round(fit.offsetY),
        bodySize: metrics.petBox
      });
    }
    updateBubblePlacement();
  }

  function updateBubblePlacement() {
    if (!displays || !Array.isArray(displays.areas) || displays.areas.length === 0) return;
    const space = buildThrowSpace();
    const idx = P.screenOfBox(space, bodyPos.x, bodyPos.y);
    const area = displays.areas[idx] || displays.areas[0];
    const headRoom = bodyPos.y - area.y;
    bubbleEl.classList.toggle('below', headRoom < 108);
  }

  function getMirrorFlag() {
    const baseFacing = activePack.facing === -1 ? -1 : 1;
    return facing === baseFacing ? 1 : -1;
  }

  function triggerSquash(depth = P.CONSTANTS.SQ_SQUASH, edge = 'floor') {
    const target = P.clamp(depth, 0.64, 0.94);
    const delta = 1 - target;
    if (edge === 'left' || edge === 'right') {
      squashSpring.axis = 'x';
      const mf = getMirrorFlag();
      squashSpring.anchorX = (edge === 'left' ? -1 : 1) * mf;
      squashSpring.anchorY = 0;
    } else if (edge === 'ceiling') {
      squashSpring.axis = 'y';
      squashSpring.anchorX = 0;
      squashSpring.anchorY = -1;
    } else {
      squashSpring.axis = 'y';
      squashSpring.anchorX = 0;
      squashSpring.anchorY = 1;
    }
    squashSpring.x = Math.min(squashSpring.x, 1 - delta * 0.55);
    squashSpring.v = Math.min(squashSpring.v, -delta * 14.5);
  }

  function spawnSparkles(kind, count, customX, customY) {
    const cx = customX ?? (metrics.petBox + 44) / 2;
    const cy = customY ?? (metrics.petBox + 44) * 0.48;
    const colors = ['#F6E2A8', '#D8C8F6', '#F2CBD8', '#C8DDF7', '#EFE4BE'];
    const outerR = metrics.petBox * 0.39;
    for (let i = 0; i < count; i += 1) {
      const ang = -Math.PI + Math.random() * Math.PI * 2;
      const spd = kind === 'celebrate' ? 46 + Math.random() * 76 : kind === 'key' ? 18 + Math.random() * 28 : 22 + Math.random() * 38;
      const useRing = customX === undefined && (kind === 'celebrate' || kind === 'star');
      const ox = useRing ? Math.cos(ang) * outerR : (Math.random() - 0.5) * (kind === 'key' ? 16 : 42);
      const oy = useRing ? Math.sin(ang) * outerR * 0.86 : (Math.random() - 0.5) * (kind === 'key' ? 8 : 34);
      particles.push({
        kind,
        x: cx + ox,
        y: cy + oy,
        vx: Math.cos(ang) * spd * (kind === 'steam' ? 0.25 : 1),
        vy: kind === 'steam' ? -24 - Math.random() * 14 : Math.sin(ang) * spd - (kind === 'celebrate' ? 40 : 18),
        gravity: kind === 'celebrate' ? 125 : 0,
        size: kind === 'celebrate' ? 4.5 + Math.random() * 4 : kind === 'steam' ? 6 + Math.random() * 4 : 3.4 + Math.random() * 2.8,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 5,
        life: 0,
        maxLife: kind === 'celebrate' ? 1.15 + Math.random() * 0.5 : kind === 'steam' ? 0.95 : 0.8 + Math.random() * 0.35,
        color: colors[i % colors.length],
        glyph: kind === 'key' ? ['✦', '<>', '{}', '01'][i % 4] : ''
      });
    }
  }

  function currentEffectivePose() {
    if (drag.dragging) return 'drag';
    if (throwState) {
      const groundedSlow =
        throwState.prevGrounded && Math.abs(throwState.vy) < 75 && Math.abs(throwState.vx) < 260;
      if (!groundedSlow) return 'drag';
    }
    if (wanderState) return 'idle';
    const p = targetPose || 'idle';
    const isMagePack = activePack.kind === 'live-rig' && activePack.rig?.kind === 'celestial-mage';
    if (isMagePack && p === 'sleep') return 'idle';
    if (p === 'idle' && idleSpinUntil > 0) return 'spin';
    if (p === 'waiting_bg') return 'thinking';
    if (p === 'canceled' || p === 'walk' || p === 'wander') return 'idle';
    return p;
  }

  function syncPoseDisplay(force = false) {
    const pose = currentEffectivePose();
    if (!force && pose === displayedPose) return;
    displayedPose = pose;

    if (activePack.kind === 'media') {
      rigCanvas.classList.add('hidden');
      mediaStage.classList.remove('hidden');
      mediaPlayer.play(pose);
      return;
    }

    mediaStage.classList.add('hidden');
    rigCanvas.classList.remove('hidden');
    rigEngine.setPose(pose);

    const isMageRig = activePack.kind === 'live-rig' && activePack.rig?.kind === 'celestial-mage';
    if (pose === 'done') {
      if (!isMageRig) {
        triggerSquash(0.84, 'floor');
        spawnSparkles('celebrate', 10);
      }
    } else if (pose === 'error') {
      triggerSquash(0.82, 'floor');
    }
  }

  function setInteractive(flag) {
    const next = Boolean(flag);
    if (next === isInteractive) return;
    isInteractive = next;
    window.agyPet.setInteractive(next);
  }

  function isPointInteractive(clientX, clientY) {
    if (!bubbleEl.classList.contains('hidden')) {
      const br = bubbleEl.getBoundingClientRect();
      if (clientX >= br.left && clientX <= br.right && clientY >= br.top && clientY <= br.bottom) return true;
    }
    if (!statusPillEl.classList.contains('hidden')) {
      const pr = statusPillEl.getBoundingClientRect();
      if (clientX >= pr.left && clientX <= pr.right && clientY >= pr.top && clientY <= pr.bottom) return true;
    }
    const hr = hitbox.getBoundingClientRect();
    if (hr.width > 0 && hr.height > 0 && activePack.kind === 'live-rig') {
      const rawU = (clientX - hr.left) / hr.width;
      const u = getMirrorFlag() === -1 ? 1 - rawU : rawU;
      const v = (clientY - hr.top) / hr.height;
      if (rigEngine.hitTestEar(u, v) || rigEngine.hitTestStarSpirit(u, v)) return true;
    }
    const nx = (clientX - (hr.left + hr.width / 2)) / (hr.width * 0.39);
    const ny = (clientY - (hr.top + hr.height * 0.50)) / (hr.height * 0.47);
    return nx * nx + ny * ny <= 1.0;
  }

  hitbox.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    wakeRenderLoop();
    const now = performance.now();
    const caughtFlying = throwState;
    throwState = null;
    wanderState = null;
    idleSpinUntil = 0;

    const isSling = settings.throwEnabled && now - drag.lastPressAt < P.CONSTANTS.SLINGSHOT_DOUBLE_MS;
    drag.lastPressAt = isSling ? 0 : now;

    drag.active = true;
    drag.dragging = false;
    drag.sling = isSling;
    drag.sxDown = e.screenX;
    drag.syDown = e.screenY;
    const hrDown = hitbox.getBoundingClientRect();
    if (hrDown.width > 0 && hrDown.height > 0) {
      const rawU = (e.clientX - hrDown.left) / hrDown.width;
      drag.downU = getMirrorFlag() === -1 ? 1 - rawU : rawU;
      drag.downV = (e.clientY - hrDown.top) / hrDown.height;
    } else {
      drag.downU = -1;
      drag.downV = -1;
    }
    drag.startBodyX = bodyPos.x;
    drag.startBodyY = bodyPos.y;
    drag.targetX = bodyPos.x;
    drag.targetY = bodyPos.y;
    drag.vx = 0;
    drag.vy = 0;
    drag.trail = [{ t: now, x: e.screenX, y: e.screenY }];

    hitbox.classList.add('dragging');
    try {
      hitbox.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    window.agyPet.setInputBusy(true);
    setInteractive(true);

    if (caughtFlying) {
      rigEngine.addImpulse(caughtFlying.vx * 0.65, caughtFlying.vy * 0.65, getMirrorFlag());
      tiltSpring.v += P.clamp(-caughtFlying.vx * 0.14, -220, 220);
      triggerSquash(0.78, 'floor');
      spawnSparkles('star', 5);
    }
  });

  window.addEventListener('pointermove', (e) => {
    // Feed normalized cursor brush coordinates into soft-body hair/ears/Lolita-skirt physics!
    const hr = hitbox.getBoundingClientRect();
    if (hr.width > 0 && hr.height > 0 && !drag.dragging) {
      wakeRenderLoop();
      const eyeCx = hr.left + hr.width * 0.5;
      const eyeCy = hr.top + hr.height * 0.41;
      lastWorldGaze = {
        gx: P.clamp((e.clientX - eyeCx) / 420, -1, 1),
        gy: P.clamp((e.clientY - eyeCy) / 340, -1, 1),
        dist: Math.hypot(e.clientX - eyeCx, e.clientY - eyeCy)
      };
      const rawU = (e.clientX - hr.left) / hr.width;
      const baseFacing = activePack.facing === -1 ? -1 : 1;
      const mirrorFlag = facing === baseFacing ? 1 : -1;
      const u = mirrorFlag === -1 ? 1 - rawU : rawU;
      const v = (e.clientY - hr.top) / hr.height;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
        rigEngine.updateCursorBrush(u, v);
      } else {
        rigEngine.updateCursorBrush(-1, -1);
      }
    }

    if (drag.active) {
      if (e.buttons === 0) {
        finishPointerUp(e);
        return;
      }
      const dx = e.screenX - drag.sxDown;
      const dy = e.screenY - drag.syDown;
      if (!drag.dragging) {
        if (Math.hypot(dx, dy) < P.CONSTANTS.DRAG_THRESHOLD) return;
        drag.dragging = true;
        if (clickTimer) {
          clearTimeout(clickTimer);
          clickTimer = null;
        }
        syncPoseDisplay();
      }
      const now = performance.now();
      drag.trail.push({ t: now, x: e.screenX, y: e.screenY });
      drag.trail = P.trimTrail(drag.trail, now);
      drag.targetX = drag.startBodyX + dx;
      drag.targetY = drag.startBodyY + dy;
      return;
    }

    setInteractive(isPointInteractive(e.clientX, e.clientY));
  });

  window.addEventListener('pointerleave', () => {
    rigEngine.updateCursorBrush(-1, -1);
  });

  function finishPointerUp(e) {
    if (!drag.active) return;
    const wasDragging = drag.dragging;
    const wasSling = drag.sling;
    drag.active = false;
    drag.dragging = false;
    drag.sling = false;
    hitbox.classList.remove('dragging');
    window.agyPet.setInputBusy(false);

    if (wasDragging) {
      justDragged = true;
      setTimeout(() => {
        justDragged = false;
      }, 90);

      let launchVel = null;
      if (settings.throwEnabled) {
        if (wasSling) {
          launchVel = P.slingshotVelocity(
            bodyPos.x - drag.startBodyX,
            bodyPos.y - drag.startBodyY,
            metrics.petBox,
            1.0
          );
        } else {
          launchVel = P.estimateReleaseVelocity(drag.trail, performance.now(), buildPhysicsParams());
        }
      }
      drag.trail = [];

      if (launchVel) {
        if (Math.abs(launchVel.vx) > 160) {
          facing = launchVel.vx >= 0 ? 1 : -1;
          lastFlipAt = performance.now();
        }
        throwState = {
          x: bodyPos.x,
          y: bodyPos.y,
          vx: launchVel.vx,
          vy: launchVel.vy,
          prevGrounded: false
        };
        syncPoseDisplay();
      } else {
        // Gentle release -> HOVER IN PLACE at ANY screen height with soft cloth & hair settle!
        commitBodyPosition(bodyPos.x, bodyPos.y);
        rigEngine.addImpulse(drag.vx * 0.45, Math.max(170, Math.abs(drag.vy) * 0.48), getMirrorFlag());
        tiltSpring.v += P.clamp(-drag.vx * 0.10, -160, 160);
        triggerSquash(0.86, 'floor');
        syncPoseDisplay();
        nextWanderDecisionAt = performance.now() + 8000;
      }
      if (e && Number.isFinite(e.clientX)) {
        setInteractive(isPointInteractive(e.clientX, e.clientY));
      }
      return;
    }

    if (justDragged) return;
    if (clickTimer) {
      clearTimeout(clickTimer);
      clickTimer = null;
      triggerSquash(0.74);
      window.agyPet.togglePanel();
    } else {
      const clickU = drag.downU;
      const clickV = drag.downV;
      clickTimer = setTimeout(() => {
        clickTimer = null;
        if (activePack.kind === 'live-rig') {
          const hit = rigEngine.hitTestInteractiveZone(clickU, clickV);
          if (hit) {
            let sfx = 'pop';
            if (hit.zone === 'star') {
              rigEngine.pokeStarSpirit(1.18, clickU, clickV);
              triggerSquash(0.95, 'floor');
              sfx = 'star';
            } else if (hit.zone === 'ear') {
              rigEngine.pokeEar(hit.side, 1.18, clickU, clickV);
              triggerSquash(0.92, 'floor');
            } else if (hit.zone === 'cheek') {
              rigEngine.pokeCheek(hit.side, 1.12, clickU, clickV);
              triggerSquash(0.93, 'floor');
              sfx = 'cheek';
            } else if (hit.zone === 'hat') {
              rigEngine.pokeHat(hit.side, 1.15, clickU, clickV);
              triggerSquash(0.91, 'floor');
              sfx = 'hat';
            } else if (hit.zone === 'feet') {
              rigEngine.pokeFeet(hit.side, 1.12, clickU, clickV);
              triggerSquash(0.90, 'floor');
            }
            if (!settings.dnd && settings.soundEnabled) sound.play(sfx);
            return;
          }
        }
        triggerSquash(0.79, 'floor');
        tiltSpring.v += (Math.random() < 0.5 ? -1 : 1) * 78;
        rigEngine.triggerBlinkNow();
        rigEngine.addImpulse((Math.random() - 0.5) * 260, 320, getMirrorFlag());
        spawnSparkles('heart', 4);
        window.agyPet.clickPet();
      }, 210);
    }
  }

  window.addEventListener('pointerup', finishPointerUp);
  window.addEventListener('pointercancel', finishPointerUp);

  hitbox.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    throwState = null;
    wanderState = null;
    window.agyPet.openContextMenu();
  });

  bubbleEl.addEventListener('click', () => {
    bubbleEl.classList.add('hidden');
    window.agyPet.acknowledgeBadge();
  });
  bubbleEl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    bubbleEl.classList.add('hidden');
  });
  statusPillEl.addEventListener('click', () => window.agyPet.acknowledgeBadge());

  function showBubble(payload) {
    if (!payload || !payload.text) return;
    if (bubbleTimer) clearTimeout(bubbleTimer);
    const tone = payload.tone || 'info';
    const icons = { done: '✦', error: '!', waiting: '⏳', running: '✦', info: '✦', muted: '·' };
    const isBelow = bubbleEl.classList.contains('below');
    bubbleEl.className = `bubble tone-${tone}${isBelow ? ' below' : ''}`;
    updateBubblePlacement();
    bubbleIconEl.textContent = icons[tone] || '✦';
    bubbleTextEl.textContent = payload.text;
    const ttl = Math.max(1800, Number(payload.ttlMs) || 4500);
    rigEngine.notifyTalking(Math.min(ttl, 3400));
    bubbleTimer = setTimeout(() => {
      bubbleEl.classList.add('hidden');
    }, ttl);
  }

  function renderStatusPill(snapshot) {
    if (!snapshot || !snapshot.counts) return;
    const { running, waitingBg, unreadDone, unreadError } = snapshot.counts;
    const parts = [];
    let kind = '';
    if (unreadError > 0) {
      kind = 'error';
      parts.push(`报错 ${unreadError}`);
    }
    if (running > 0) {
      if (!kind) kind = 'running';
      parts.push(`运行中 ${running}`);
    }
    if (waitingBg > 0) {
      if (!kind) kind = 'waiting';
      parts.push(`后台 ${waitingBg}`);
    }
    if (unreadDone > 0) {
      if (!kind) kind = 'done';
      parts.push(`已完成 ${unreadDone}`);
    }
    if (parts.length === 0) {
      statusPillEl.className = 'status-pill hidden';
      return;
    }
    statusPillEl.className = `status-pill kind-${kind}`;
    pillTextEl.textContent = parts.join(' · ');
    statusPillEl.title = `${snapshot.statusText}（点击查看看板）`;
  }

  function maybeStartIdleAct(now) {
    if (!activePack.rig?.spec?.spinLoopClosed || drag.active || throwState || wanderState || targetPose !== 'idle') {
      if (idleSpinUntil > 0) {
        idleSpinUntil = 0;
        syncPoseDisplay();
      }
      return;
    }
    if (idleSpinUntil > 0) {
      if (now >= idleSpinUntil) {
        idleSpinUntil = 0;
        nextIdleSpinAt = now + 28000 + Math.random() * 20000;
        // live-rig-engine finishes the active turn to 0.0 deg and injects settle momentum smoothly
        syncPoseDisplay();
      }
      return;
    }
    if (now < nextIdleSpinAt) return;
    idleSpinUntil = now + 1460;
    syncPoseDisplay();
  }

  function maybeStartWander(now) {
    if (!settings.wanderEnabled || drag.active || throwState || wanderState) return;
    if (targetPose !== 'idle') return;
    if (now < nextWanderDecisionAt) return;
    nextWanderDecisionAt = now + 8500 + Math.random() * 8000;
    if (Math.random() > 0.44) return;

    const space = buildThrowSpace();
    const curIdx = P.screenOfBox(space, bodyPos.x, bodyPos.y);
    const b = space.bounds[curIdx];
    if (!b || b.maxX - b.minX < 90) return;

    const dir = Math.random() < 0.5 ? -1 : 1;
    const dist = 100 + Math.random() * 230;
    const targetX = P.clamp(bodyPos.x + dir * dist, b.minX + 14, b.maxX - 14);
    if (Math.abs(targetX - bodyPos.x) < 46) return;

    facing = targetX >= bodyPos.x ? 1 : -1;
    wanderState = {
      targetX,
      speed: (56 + Math.random() * 24) * (metrics.scale || 1)
    };
    syncPoseDisplay();
  }

  function updateParticlesAndDraw(dt, nowSec, pose) {
    const w = metrics.petBox + 44;
    const h = metrics.petBox + 44;
    particleAcc += dt;

    const isMageRig = activePack.kind === 'live-rig' && activePack.rig?.kind === 'celestial-mage';
    // v8 mage natively renders staff-tip orbital magic (thinking/working) and Gemini sparks (done)
    if (pose === 'sleep' || (isMageRig && (pose === 'done' || pose === 'happy' || pose === 'working' || pose === 'thinking'))) {
      particleAcc = 0;
    } else if (pose === 'error' && particleAcc >= 0.85) {
      particleAcc = 0;
      spawnSparkles('steam', 1, w * 0.52, h * 0.22);
    } else if (pose === 'done' && particleAcc >= 0.65) {
      particleAcc = 0;
      spawnSparkles('celebrate', 1);
    } else if (wanderState && particleAcc >= 0.72) {
      particleAcc = 0;
      particles.push({
        kind: 'star',
        x: 22 + Math.random() * metrics.petBox,
        y: 38 + Math.random() * (metrics.petBox * 0.72),
        vx: -facing * 12,
        vy: -8 - Math.random() * 6,
        gravity: 0,
        size: 2.6 + Math.random() * 1.6,
        rot: 0,
        vrot: 1.2,
        life: 0,
        maxLife: 1.2,
        color: Math.random() < 0.5 ? '#F6E2A8' : '#D8C8F6'
      });
    }

    // Subtle sparse dream-stardust drift at night during calm celestial-mage idle (never blocks face)
    if (isMageRig && pose === 'idle' && !drag.dragging && !throwState && rigEngine.getEffectiveNightFactor() > 0.35) {
      nightDustAcc += dt;
      if (nightDustAcc >= 3.8) {
        nightDustAcc = 0;
        const side = Math.random() < 0.5 ? 0.14 + Math.random() * 0.16 : 0.72 + Math.random() * 0.18;
        particles.push({
          kind: 'stardust',
          x: 22 + side * metrics.petBox,
          y: 22 + (0.28 + Math.random() * 0.56) * metrics.petBox,
          vx: (Math.random() - 0.5) * 6,
          vy: -7 - Math.random() * 5,
          gravity: 0,
          size: 2.1 + Math.random() * 1.4,
          rot: Math.random() * Math.PI,
          vrot: 0.7,
          life: 0,
          maxLife: 2.4 + Math.random() * 0.9,
          color: Math.random() < 0.5 ? '#E6F2FF' : '#FFF3CC'
        });
      }
    } else {
      nightDustAcc = 0;
    }

    // Synchronized typing key-sparks while hands tap the starry holographic keyboard (legacy v7 rig only)
    if (!isMageRig && pose === 'working') {
      keySparkAcc += dt;
      if (keySparkAcc >= 0.24) {
        keySparkAcc = 0;
        const leftTap = Math.sin(rigEngine.time * 23.0) > 0;
        const kx = 22 + metrics.petBox * (leftTap ? 0.41 : 0.57);
        const ky = 22 + metrics.petBox * 0.72;
        spawnSparkles('key', 1, kx, ky);
      }
    }

    const hasSling = Boolean(drag.dragging && drag.sling);
    if (!hasSling && particles.length === 0) {
      if (fxHasContent) {
        fxCtx.clearRect(0, 0, w, h);
        fxHasContent = false;
      }
      if (fxCanvas.style.display !== 'none') fxCanvas.style.display = 'none';
      return;
    }
    if (fxCanvas.style.display === 'none') fxCanvas.style.display = '';
    fxHasContent = true;
    fxCtx.clearRect(0, 0, w, h);

    if (drag.dragging && drag.sling) {
      const pullX = bodyPos.x - drag.startBodyX;
      const pullY = bodyPos.y - drag.startBodyY;
      if (Math.hypot(pullX, pullY) > 10) {
        const cx = w / 2;
        const cy = h * 0.52;
        fxCtx.save();
        fxCtx.strokeStyle = 'rgba(176, 114, 255, 0.78)';
        fxCtx.lineWidth = 2.2;
        fxCtx.setLineDash([5, 5]);
        fxCtx.beginPath();
        fxCtx.moveTo(cx, cy);
        fxCtx.lineTo(cx - pullX * 0.55, cy - pullY * 0.55);
        fxCtx.stroke();
        fxCtx.restore();
      }
    }

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += (p.gravity || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.vrot) p.rot += p.vrot * dt;

      const prog = p.life / p.maxLife;
      const alpha = prog < 0.18 ? prog / 0.18 : P.clamp(1 - (prog - 0.35) / 0.65, 0, 1);
      fxCtx.save();
      fxCtx.globalAlpha = alpha;
      if (p.kind === 'zzz') {
        fxCtx.fillStyle = p.color;
        fxCtx.font = `700 ${Math.round(p.size * (0.75 + prog * 0.5))}px "Segoe UI", sans-serif`;
        fxCtx.fillText('Z', p.x, p.y);
      } else if (p.kind === 'key') {
        fxCtx.fillStyle = '#E8B6FF';
        fxCtx.font = '700 10px Consolas, monospace';
        fxCtx.fillText(p.glyph || '✦', p.x, p.y);
      } else if (p.kind === 'steam') {
        fxCtx.fillStyle = 'rgba(255, 255, 255, 0.82)';
        const r = p.size * (0.65 + prog * 0.65);
        fxCtx.beginPath();
        fxCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
        fxCtx.arc(p.x + r * 0.6, p.y + 1, r * 0.72, 0, Math.PI * 2);
        fxCtx.fill();
      } else if (p.kind === 'stardust') {
        fxCtx.globalAlpha = alpha * 0.52;
        fxCtx.translate(p.x, p.y);
        fxCtx.rotate(p.rot || nowSec);
        fxCtx.fillStyle = p.color;
        fxCtx.beginPath();
        for (let k = 0; k < 8; k += 1) {
          const r = k % 2 === 0 ? p.size : p.size * 0.28;
          const a = (k * Math.PI) / 4;
          if (k === 0) fxCtx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else fxCtx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        fxCtx.closePath();
        fxCtx.fill();
      } else if (p.kind === 'heart') {
        fxCtx.translate(p.x, p.y);
        const s = p.size * 1.45;
        fxCtx.scale(s, s);
        fxCtx.fillStyle = '#FF72A8';
        fxCtx.beginPath();
        fxCtx.moveTo(0, 0.35);
        fxCtx.bezierCurveTo(-0.7, -0.15, -0.75, -0.82, 0, -0.36);
        fxCtx.bezierCurveTo(0.75, -0.82, 0.7, -0.15, 0, 0.35);
        fxCtx.fill();
      } else {
        fxCtx.translate(p.x, p.y);
        fxCtx.rotate(p.rot || nowSec);
        fxCtx.fillStyle = p.color;
        fxCtx.beginPath();
        for (let k = 0; k < 8; k += 1) {
          const r = k % 2 === 0 ? p.size : p.size * 0.34;
          const a = (k * Math.PI) / 4;
          if (k === 0) fxCtx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else fxCtx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        fxCtx.closePath();
        fxCtx.fill();
        fxCtx.strokeStyle = 'rgba(104, 76, 126, 0.62)';
        fxCtx.lineWidth = 0.85;
        fxCtx.stroke();
      }
      fxCtx.restore();
    }
  }

  let fxHasContent = false;
  let lastAuraTransform = '';
  let lastAuraOpacity = '';
  let lastNow = performance.now();
  let frameRafId = 0;
  let frameTimerId = 0;

  function computeTargetFps(activePose) {
    const isSpinRendering = activePose === 'spin' || (activePack.kind === 'live-rig' && rigEngine.rigState === 'spin');
    if (isSpinRendering) return 120;
    const hasActiveParticles = particles.some((p) => p.kind !== 'stardust');
    if (drag.dragging || Boolean(throwState) || Boolean(wanderState) || hasActiveParticles) {
      return 60;
    }
    if (activePack.kind === 'live-rig') {
      return rigEngine.getTargetFps();
    }
    return activePose === 'done' ? 32 : 12;
  }

  function scheduleNextTick(targetFps) {
    if (frameRafId || frameTimerId) return;
    if (targetFps >= 55) {
      frameRafId = requestAnimationFrame(frame);
    } else {
      // Sleep cleanly via timer for 28-32fps casting/near-gaze, 20fps fidgets, 12fps far-gaze, or 210ms (20-slot) calm idle!
      const delayMs = targetFps >= 26 ? 30 : (targetFps >= 18 ? 48 : (targetFps >= 10 ? 80 : 206));
      frameTimerId = setTimeout(() => {
        frameTimerId = 0;
        frameRafId = requestAnimationFrame(frame);
      }, delayMs);
    }
  }

  function wakeRenderLoop() {
    if (frameTimerId) {
      clearTimeout(frameTimerId);
      frameTimerId = 0;
      if (!frameRafId) frameRafId = requestAnimationFrame(frame);
    }
  }

  function frame(now) {
    frameRafId = 0;
    const activePose = currentEffectivePose();
    const targetFps = computeTargetFps(activePose);
    // Cap redraw cadence: 120 fps spin, 60 fps interaction, 28-32 fps casting/near-gaze, 20 fps fidgets, 12 fps far-gaze, 4.76 fps calm idle.
    const minIntervalMs = targetFps >= 100
      ? 7.8
      : (targetFps >= 55 ? 15.6 : (targetFps >= 26 ? 29.0 : (targetFps >= 18 ? 46.0 : (targetFps >= 10 ? 78.0 : 202.0))));
    const elapsedMs = now - lastNow;
    if (elapsedMs < minIntervalMs) {
      scheduleNextTick(targetFps);
      return;
    }
    const animDt = Math.min(elapsedMs / 1000, 0.25);
    const dt = Math.min(animDt, P.CONSTANTS.MAX_STEP_DT);
    lastNow = now;
    const nowSec = now / 1000;

    let worldVx = 0;
    let worldVy = 0;
    const mirrorFlagNow = getMirrorFlag();

    if (drag.dragging) {
      const prevDragVx = drag.vx;
      let nx = bodyPos.x;
      let ny = bodyPos.y;
      if (settings.dragSpring !== false) {
        const next = P.stepDragSpring2D({ x: nx, y: ny }, { vx: drag.vx, vy: drag.vy }, { x: drag.targetX, y: drag.targetY }, dt, 1.0);
        nx = next.x;
        ny = next.y;
        drag.vx = next.vx;
        drag.vy = next.vy;
      } else {
        drag.vx = (drag.targetX - nx) / Math.max(dt, 0.004);
        drag.vy = (drag.targetY - ny) / Math.max(dt, 0.004);
        nx = drag.targetX;
        ny = drag.targetY;
      }
      worldVx = drag.vx;
      worldVy = drag.vy;
      // Collar-lift pendulum inertia driven by horizontal velocity + acceleration (smooth spring return, never snaps!)
      const dragAx = P.clamp((drag.vx - prevDragVx) / Math.max(dt, 0.006), -6500, 6500);
      const targetTilt = P.clamp(-drag.vx * 0.019 - dragAx * 0.0022, -22, 22);
      P.stepSpring1D(tiltSpring, targetTilt, 11.5, 0.46, dt, -28, 28);
      commitBodyPosition(nx, ny);
    } else if (throwState) {
      const preVx = throwState.vx;
      const preVy = throwState.vy;
      const space = buildThrowSpace();
      const res = P.throwFrameRegion(throwState, dt, space, buildPhysicsParams());
      throwState.x = res.x;
      throwState.y = res.y;
      throwState.vx = res.vx;
      throwState.vy = res.vy;
      worldVx = res.vx;
      worldVy = res.vy;

      const hitFloor = res.contacts.includes('floor');
      if (!hitFloor && Math.abs(res.vx) > 260 && now - lastFlipAt > 380) {
        const nextFacing = res.vx >= 0 ? 1 : -1;
        if (nextFacing !== facing) {
          facing = nextFacing;
          lastFlipAt = now;
        }
      }
      commitBodyPosition(res.x, res.y);

      if (res.hit && res.hit.speed > 170) {
        const edge = res.hit.edge;
        const dvx = res.vx - preVx;
        const dvy = Math.abs(res.vy - preVy);
        rigEngine.addImpulse(dvx, edge === 'ceiling' ? -dvy * 0.7 : dvy, mirrorFlagNow);
        rigEngine.notifyImpact(edge, res.hit.speed);
        if (edge === 'left' || edge === 'right') {
          const wallSign = edge === 'left' ? 1 : -1;
          tiltSpring.v += wallSign * P.clamp(res.hit.speed * 0.28, 70, 320);
        }
        if (res.hit.speed > 240) {
          triggerSquash(P.landingSquash(res.hit.speed), edge);
          spawnSparkles('star', 4);
        }
        if (res.hit.speed > 430 && !settings.dnd && settings.soundEnabled) sound.play('bonk');
      }

      if (hitFloor && !throwState.prevGrounded && preVy > 190) {
        triggerSquash(P.landingSquash(preVy), 'floor');
        rigEngine.addImpulse(0, preVy * 1.15, mirrorFlagNow);
        rigEngine.notifyLanded(preVy);
      }
      throwState.prevGrounded = hitFloor;
      syncPoseDisplay();

      if (res.atRest) {
        throwState = null;
        P.stepSpring1D(tiltSpring, 0, 14.5, 0.58, dt, -34, 34);
        rigEngine.notifyLanded(210);
        syncPoseDisplay();
        nextWanderDecisionAt = now + 8000;
      } else if (hitFloor || (settings.zeroGravity && Math.hypot(res.vx, res.vy) < 240)) {
        P.stepSpring1D(tiltSpring, 0, 15.0, 0.62, dt, -34, 34);
      } else {
        const targetFlightTilt = P.clamp(P.flightTiltDeg(res.vx, res.vy) * 0.65, -28, 28);
        P.stepSpring1D(tiltSpring, targetFlightTilt, 10.2, 0.56, dt, -34, 34);
      }
    } else if (wanderState) {
      const diff = wanderState.targetX - bodyPos.x;
      const stepPx = wanderState.speed * dt;
      if (Math.abs(diff) <= stepPx) {
        commitBodyPosition(wanderState.targetX, bodyPos.y);
        wanderState = null;
        syncPoseDisplay();
      } else {
        const dir = diff >= 0 ? 1 : -1;
        facing = dir;
        worldVx = dir * wanderState.speed;
        commitBodyPosition(bodyPos.x + dir * stepPx, bodyPos.y);
        P.stepSpring1D(tiltSpring, dir * 3.8, 8.5, 0.68, dt, -14, 14);
      }
    } else {
      P.stepSpring1D(tiltSpring, 0, 13.5, 0.54, dt, -30, 30);
      maybeStartWander(now);
      maybeStartIdleAct(now);
    }

    const pose = currentEffectivePose();
    const isMageIdle =
      activePack.kind === 'live-rig' &&
      activePack.rig?.kind === 'celestial-mage' &&
      pose === 'idle' &&
      !wanderState &&
      !drag.dragging &&
      !throwState;
    // Celestial-mage renderer already provides a silky 4.2s Antigravity hover cycle (`idleFloat = sin(u*TAU)*5.2`),
    // so skip extra off-frequency DOM/canvas floatY in calm idle (cleaner rhythm & zero hoverAura style churn!).
    let floatY = isMageIdle ? 0 : Math.sin(nowSec * 2.15) * (wanderState ? 4.2 : 2.6);
    if (pose === 'done' || pose === 'sleep' || pose === 'spin' || drag.dragging || throwState) {
      floatY = 0;
    }

    // Volume-preserving directional jelly spring (compresses X against left/right walls, Y on floor/ceiling)
    P.stepSpring1D(squashSpring, 1.0, 19.5, 0.44, dt, 0.62, 1.24);
    const prim = squashSpring.x;
    const comp = 1 / Math.sqrt(P.clamp(prim, 0.62, 1.24));
    const scaleXExtra = squashSpring.axis === 'x' ? prim : comp;
    const scaleY = squashSpring.axis === 'y' ? prim : comp;

    const mirrorFlag = getMirrorFlag();
    const isLiveRig = activePack.kind === 'live-rig' && !rigCanvas.classList.contains('hidden');
    const isDeforming =
      drag.dragging ||
      Boolean(throwState) ||
      Math.abs(tiltSpring.x) > 0.08 ||
      Math.abs(scaleY - 1) > 0.0025 ||
      Math.abs(scaleXExtra - 1) > 0.0025;
    motionRig.classList.toggle('animating', isDeforming);

    // Keep resting live-rig canvas pixel-locked (no subpixel DOM translateY blur on 1x displays);
    // feed the smooth gentle hover bob into the supersampled rig render coordinate space instead.
    const rigFloatCss = isLiveRig && floatY !== 0 ? floatY - (wanderState ? 4.2 : 2.6) : 0;
    const domTransform = isDeforming
      ? P.petTransform({
          facing: mirrorFlag,
          tiltDeg: tiltSpring.x,
          scaleY,
          scaleXExtra,
          anchorX: squashSpring.anchorX,
          anchorY: squashSpring.anchorY,
          floatY: isLiveRig ? 0 : floatY
        })
      : isLiveRig
        ? (mirrorFlag === -1 ? 'scaleX(-1)' : '')
        : P.petTransform({ facing: mirrorFlag, tiltDeg: 0, scaleY: 1, scaleXExtra: 1, floatY });
    if (motionRig.style.transform !== domTransform) {
      motionRig.style.transform = domTransform;
    }

    // Step & render v7/v8 complete-layer Live2D puppet with 17-DOF coupled secondary spring physics
    if (isLiveRig) {
      rigEngine.setFloatOffset(rigFloatCss);
      rigEngine.setCursorGaze(lastWorldGaze.gx, lastWorldGaze.gy, lastWorldGaze.dist, mirrorFlag);
      rigEngine.setMotionTelemetry(worldVx, worldVy, mirrorFlag, animDt);
      rigEngine.step(animDt, now);
      rigEngine.render();
    }

    const nextAuraTransform = isMageIdle
      ? 'translateX(-50%)'
      : `translateX(-50%) scale(${(1 - floatY * 0.02).toFixed(2)})`;
    const nextAuraOpacity = drag.dragging || throwState ? '0.16' : '0.88';
    if (nextAuraTransform !== lastAuraTransform) {
      lastAuraTransform = nextAuraTransform;
      hoverAura.style.transform = nextAuraTransform;
    }
    if (nextAuraOpacity !== lastAuraOpacity) {
      lastAuraOpacity = nextAuraOpacity;
      hoverAura.style.opacity = nextAuraOpacity;
    }

    updateParticlesAndDraw(animDt, nowSec, pose);
    scheduleNextTick(computeTargetFps(pose));
  }

  function syncSnapshotTelemetry(snapshot) {
    if (!snapshot) return;
    renderStatusPill(snapshot);
    rigEngine.setUnreadError(Boolean(snapshot.counts && snapshot.counts.unreadError > 0));
    const sessions = Array.isArray(snapshot.sessions) ? snapshot.sessions : [];
    let newestToolAt = lastSeenToolAt;
    let newestSession = null;
    for (const s of sessions) {
      if (s && s.status === 'running' && Number(s.lastToolAt) > newestToolAt) {
        newestToolAt = Number(s.lastToolAt);
        newestSession = s;
      }
    }
    if (newestSession && lastSeenToolAt > 0) {
      const isToolErr = newestSession.phase === 'tool_error';
      rigEngine.notifyToolPulse(isToolErr);
      const now = performance.now();
      if (!settings.dnd && settings.soundEnabled && now - lastToolPulseSoundAt > 2000) {
        lastToolPulseSoundAt = now;
        sound.play('pulse');
      }
    }
    if (newestToolAt > lastSeenToolAt) {
      lastSeenToolAt = newestToolAt;
    }
  }

  window.agyPet.onInit((data) => {
    settings = { ...settings, ...(data.settings || {}) };
    rigEngine.setZeroGravity(Boolean(settings.zeroGravity));
    if (data.displays) displays = data.displays;
    applyMetrics(data.metrics);
    if (data.position) {
      bodyPos.x = data.position.x + metrics.marginX;
      bodyPos.y = data.position.y + metrics.marginTop;
      winOffset.x = metrics.marginX;
      winOffset.y = metrics.marginTop;
      stage.style.setProperty('--offset-x', `${winOffset.x}px`);
      stage.style.setProperty('--offset-y', `${winOffset.y}px`);
    }
    activePack = data.pack || activePack;
    if (activePack.kind === 'live-rig') rigEngine.setRig(activePack.rig);
    mediaPlayer.setPack(activePack.kind === 'media' ? activePack : null);
    targetPose = data.pose || 'idle';
    syncPoseDisplay(true);
    if (data.snapshot) {
      const sessions = Array.isArray(data.snapshot.sessions) ? data.snapshot.sessions : [];
      for (const s of sessions) {
        if (s && Number(s.lastToolAt) > lastSeenToolAt) lastSeenToolAt = Number(s.lastToolAt);
      }
      syncSnapshotTelemetry(data.snapshot);
    }
  });

  window.agyPet.onDisplays((d) => {
    if (d) displays = d;
  });

  window.agyPet.onPack((pack) => {
    activePack = pack;
    if (activePack.kind === 'live-rig') rigEngine.setRig(activePack.rig);
    mediaPlayer.setPack(activePack.kind === 'media' ? activePack : null);
    syncPoseDisplay(true);
  });

  window.agyPet.onSettings((data) => {
    if (data.settings) {
      settings = { ...settings, ...data.settings };
      rigEngine.setZeroGravity(Boolean(settings.zeroGravity));
    }
    if (data.metrics) applyMetrics(data.metrics);
    if (data.position) {
      bodyPos.x = data.position.x + metrics.marginX;
      bodyPos.y = data.position.y + metrics.marginTop;
      lastFitKey = '';
      commitBodyPosition(bodyPos.x, bodyPos.y);
    }
    if (!settings.wanderEnabled) wanderState = null;
  });

  window.agyPet.onState((data) => {
    if (!data) return;
    wakeRenderLoop();
    targetPose = data.pose || 'idle';
    if (targetPose !== 'idle') {
      wanderState = null;
      idleSpinUntil = 0;
    }
    syncPoseDisplay();
    if (data.snapshot) syncSnapshotTelemetry(data.snapshot);
  });

  window.agyPet.onSnapshot((snapshot) => syncSnapshotTelemetry(snapshot));
  window.agyPet.onBubble((payload) => showBubble(payload));
  window.agyPet.onSound((kind) => sound.play(kind));
  if (typeof window.agyPet.onCursorGaze === 'function') {
    window.agyPet.onCursorGaze((g) => {
      if (g && !drag.dragging) {
        lastWorldGaze = g;
        if ((Number(g.dist) || 9999) < 380) wakeRenderLoop();
      }
    });
  }

  window.agyPet.onCommand((data) => {
    if (!data) return;
    if (data.cmd === 'teleport' && Number.isFinite(data.x) && Number.isFinite(data.y)) {
      throwState = null;
      wanderState = null;
      lastFitKey = '';
      commitBodyPosition(data.x + metrics.marginX, data.y + metrics.marginTop);
      rigEngine.addImpulse(0, 340);
      triggerSquash(0.74);
    } else if (data.cmd === 'pose' && data.pose) {
      wanderState = null;
      idleSpinUntil = 0;
      targetPose = data.pose;
      if (data.pose !== 'spin') triggerSquash(0.84);
      syncPoseDisplay(true);
    }
  });

  frameRafId = requestAnimationFrame(frame);
  window.agyPet.ready();
})();
