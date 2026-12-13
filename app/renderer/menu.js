(() => {
  'use strict';

  const shellEl = document.getElementById('menu-shell');
  const viewMain = document.getElementById('view-main');
  const viewMore = document.getElementById('view-more');

  const statusDot = document.getElementById('status-dot');
  const statusLabel = document.getElementById('status-label');
  const btnReadAll = document.getElementById('btn-read-all');
  const packBadge = document.getElementById('pack-badge');

  const btnPanel = document.getElementById('btn-panel');
  const btnPanelText = document.getElementById('btn-panel-text');
  const panelBadge = document.getElementById('panel-badge');
  const btnReset = document.getElementById('btn-reset');

  const poseGrid = document.getElementById('pose-grid');
  const scaleReadout = document.getElementById('scale-readout');
  const scaleBtns = Array.from(document.querySelectorAll('[data-scale]'));
  const toggleEls = Array.from(document.querySelectorAll('[data-toggle]'));
  const simBtns = Array.from(document.querySelectorAll('[data-sim]'));

  const btnToMore = document.getElementById('btn-to-more');
  const btnBack = document.getElementById('btn-back');
  const btnToggleVis = document.getElementById('btn-toggle-vis');
  const btnQuit = document.getElementById('btn-quit');

  const packList = document.getElementById('pack-list');
  const btnOpenPacks = document.getElementById('btn-open-packs');
  const btnReloadPacks = document.getElementById('btn-reload-packs');
  const btnClearDone = document.getElementById('btn-clear-done');

  let currentView = 'main';
  let latestData = null;
  let lastReportedHeight = 0;
  let activePoseHint = '';

  function shortPackLabel(pack) {
    if (!pack || !pack.name) return 'Agy';
    if (pack.id === 'builtin-celestial-mage') return '星穹魔法师';
    if (pack.id === 'builtin-astral-neko') return '紫猫娘 v7';
    return pack.name.length > 8 ? `${pack.name.slice(0, 7)}…` : pack.name;
  }

  function compactStatus(snapshot) {
    const c = snapshot?.counts || {};
    if (c.unreadError > 0) return { kind: 'error', text: `${c.unreadError} 项任务异常` };
    if (c.running > 0) return { kind: 'running', text: `${c.running} 个任务运行中` };
    if (c.waitingBg > 0) return { kind: 'waiting', text: `${c.waitingBg} 个后台运行中` };
    if (c.unreadDone > 0) return { kind: 'done', text: `${c.unreadDone} 个任务已完成` };
    return { kind: 'idle', text: '空闲待命中' };
  }

  function reportHeight() {
    requestAnimationFrame(() => {
      const rect = shellEl.getBoundingClientRect();
      const total = Math.ceil(rect.height + 20);
      if (total > 120 && Math.abs(total - lastReportedHeight) >= 1) {
        lastReportedHeight = total;
        window.agyMenu.resize(total);
      }
    });
  }

  function switchView(next) {
    currentView = next === 'more' ? 'more' : 'main';
    viewMain.classList.toggle('hidden', currentView !== 'main');
    viewMore.classList.toggle('hidden', currentView !== 'more');
    reportHeight();
  }

  function renderPoses(actions) {
    const list = Array.isArray(actions) && actions.length > 0
      ? actions
      : [
          { id: 'idle', label: '待机' },
          { id: 'thinking', label: '施法思考' },
          { id: 'done', label: '星火完成' }
        ];
    poseGrid.classList.toggle('many', list.length > 3);
    poseGrid.textContent = '';
    for (const act of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pose-chip${activePoseHint === act.id ? ' active' : ''}`;
      btn.textContent = act.label;
      btn.addEventListener('click', () => {
        activePoseHint = act.id;
        poseGrid.querySelectorAll('.pose-chip').forEach((el) => el.classList.toggle('active', el === btn));
        window.agyMenu.dispatch({ type: 'play-pose', poseId: act.id });
      });
      poseGrid.appendChild(btn);
    }
  }

  function formatPackDisplay(pack) {
    if (!pack) return { title: 'Agy', badge: 'Live' };
    if (pack.id === 'builtin-celestial-mage') return { title: '星穹魔法师 Agy', badge: 'v8' };
    if (pack.id === 'builtin-astral-neko') return { title: '星辉紫猫娘 Agy', badge: 'v7' };
    return { title: pack.name || pack.id, badge: pack.kind === 'live-rig' ? 'Live' : 'WebM' };
  }

  function renderPacks(packs, activePackId) {
    packList.textContent = '';
    const items = Array.isArray(packs) ? packs : [];
    for (const p of items) {
      const display = formatPackDisplay(p);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pack-item${p.id === activePackId ? ' active' : ''}`;

      const left = document.createElement('span');
      left.className = 'pack-item-left';
      const radio = document.createElement('span');
      radio.className = 'radio-dot';
      const name = document.createElement('span');
      name.className = 'pack-name';
      name.textContent = display.title;
      left.appendChild(radio);
      left.appendChild(name);

      const kind = document.createElement('span');
      kind.className = 'pack-kind';
      kind.textContent = display.badge;

      btn.appendChild(left);
      btn.appendChild(kind);
      btn.addEventListener('click', () => {
        window.agyMenu.dispatch({ type: 'select-pack', packId: p.id });
      });
      packList.appendChild(btn);
    }
  }

  function render() {
    if (!latestData) return;
    const { snapshot, settings, activePack, packs, isPetVisible, isPanelVisible, currentPose } = latestData;
    const counts = snapshot?.counts || {};
    const unreadTotal = (counts.unreadDone || 0) + (counts.unreadError || 0);
    const st = compactStatus(snapshot);

    statusDot.className = `status-dot ${st.kind}`;
    statusLabel.textContent = st.text;

    btnReadAll.classList.toggle('hidden', unreadTotal === 0);
    packBadge.classList.toggle('hidden', unreadTotal > 0);
    packBadge.textContent = shortPackLabel(activePack);

    btnPanelText.textContent = isPanelVisible ? '收起看板' : '项目看板';
    if (unreadTotal > 0 && !isPanelVisible) {
      panelBadge.textContent = String(unreadTotal);
      panelBadge.className = `count-badge${counts.unreadError > 0 ? ' err' : ''}`;
    } else {
      panelBadge.className = 'count-badge hidden';
    }

    if (!activePoseHint && currentPose) activePoseHint = currentPose;
    renderPoses(activePack?.actionMenu);

    const curScale = Number(settings?.scale) || 1;
    scaleReadout.textContent = `${Math.round(curScale * 100)}%`;
    for (const btn of scaleBtns) {
      const val = Number(btn.dataset.scale);
      btn.classList.toggle('active', Math.abs(curScale - val) < 0.025);
    }

    for (const el of toggleEls) {
      const key = el.dataset.toggle;
      const val = key === 'autoLaunchOnStartup'
        ? settings?.[key] !== false
        : Boolean(settings?.[key]);
      el.setAttribute('aria-pressed', val ? 'true' : 'false');
    }

    btnToggleVis.textContent = isPetVisible ? '隐藏到托盘' : '显示桌宠';
    renderPacks(packs, activePack?.id);
    reportHeight();
  }

  btnReadAll.addEventListener('click', () => {
    window.agyMenu.dispatch({ type: 'mark-all-read' });
  });
  btnPanel.addEventListener('click', () => {
    window.agyMenu.dispatch({ type: 'toggle-panel' });
  });
  btnReset.addEventListener('click', () => {
    window.agyMenu.dispatch({ type: 'reset-position' });
  });

  for (const btn of scaleBtns) {
    btn.addEventListener('click', () => {
      window.agyMenu.dispatch({ type: 'set-setting', key: 'scale', value: Number(btn.dataset.scale) });
    });
  }

  for (const el of toggleEls) {
    el.addEventListener('click', () => {
      const key = el.dataset.toggle;
      const prev = el.getAttribute('aria-pressed') === 'true';
      el.setAttribute('aria-pressed', prev ? 'false' : 'true');
      window.agyMenu.dispatch({ type: 'set-setting', key, value: !prev });
    });
  }

  btnToMore.addEventListener('click', () => switchView('more'));
  btnBack.addEventListener('click', () => switchView('main'));
  btnToggleVis.addEventListener('click', () => window.agyMenu.dispatch({ type: 'toggle-pet-visibility' }));
  btnQuit.addEventListener('click', () => window.agyMenu.dispatch({ type: 'quit-pet' }));

  btnOpenPacks.addEventListener('click', () => window.agyMenu.dispatch({ type: 'open-packs-dir' }));
  btnReloadPacks.addEventListener('click', () => window.agyMenu.dispatch({ type: 'reload-packs' }));
  btnClearDone.addEventListener('click', () => window.agyMenu.dispatch({ type: 'clear-finished' }));

  for (const btn of simBtns) {
    btn.addEventListener('click', () => {
      window.agyMenu.dispatch({ type: 'simulate', kind: btn.dataset.sim });
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (currentView === 'more') switchView('main');
      else window.agyMenu.close();
    }
  });

  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    window.agyMenu.close();
  });

  window.agyMenu.onUpdate((data) => {
    latestData = data;
    render();
  });

  window.agyMenu.getInitial().then((data) => {
    latestData = data;
    render();
  });
})();
