(() => {
  'use strict';

  const avatarEl = document.getElementById('avatar');
  const avatarFallbackEl = document.getElementById('avatar-fallback');
  const statePillEl = document.getElementById('state-pill');
  const statusTextEl = document.getElementById('status-text');
  const toastEl = document.getElementById('toast');
  const metaLineEl = document.getElementById('meta-line');

  const openBtn = document.getElementById('btn-open');
  const hideBtn = document.getElementById('btn-hide');
  const quitBtn = document.getElementById('btn-quit');
  const panelBtn = document.getElementById('btn-panel');
  const resetBtn = document.getElementById('btn-reset');
  const zeroGBtn = document.getElementById('btn-zero-g');
  const zeroGLabelEl = document.getElementById('zero-g-label');
  const autoLaunchBtn = document.getElementById('btn-auto-launch');
  const autoLaunchLabelEl = document.getElementById('auto-launch-label');
  const refreshBtn = document.getElementById('btn-refresh');

  const cntRunningEl = document.getElementById('cnt-running');
  const cntDoneEl = document.getElementById('cnt-done');
  const cntErrorEl = document.getElementById('cnt-error');
  const scaleBtns = Array.from(document.querySelectorAll('[data-scale]'));
  const poseBtns = Array.from(document.querySelectorAll('[data-pose]'));

  let busy = false;
  let toastTimer = null;

  function doFetch(url, init) {
    const fn = window.sidecar && typeof window.sidecar.fetch === 'function'
      ? window.sidecar.fetch.bind(window.sidecar)
      : window.fetch.bind(window);
    return fn(url, init);
  }

  async function apiGet(url) {
    const res = await doFetch(url, { method: 'GET', cache: 'no-store' });
    return res.json();
  }

  async function apiPost(url, payload) {
    const res = await doFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    });
    return res.json();
  }

  function showToast(text, isErr = false) {
    if (toastTimer) clearTimeout(toastTimer);
    toastEl.textContent = text || '';
    toastEl.className = isErr ? 'toast err' : 'toast';
    if (text) {
      toastTimer = setTimeout(() => {
        toastEl.textContent = '';
      }, 2800);
    }
  }

  function setBusy(flag) {
    busy = flag;
    for (const el of [openBtn, hideBtn, quitBtn, panelBtn, resetBtn, zeroGBtn, autoLaunchBtn, ...scaleBtns, ...poseBtns]) {
      el.disabled = flag;
    }
  }

  function applySnapshot(snap) {
    if (!snap) return;
    if (snap.running && snap.visible) {
      statePillEl.textContent = '显示中';
      statePillEl.className = 'pill on';
      openBtn.textContent = '✦ 置前显示桌宠';
      hideBtn.disabled = busy;
      quitBtn.disabled = busy;
    } else if (snap.running) {
      statePillEl.textContent = '已隐藏';
      statePillEl.className = 'pill hidden-tray';
      openBtn.textContent = '✦ 显示桌宠';
      hideBtn.disabled = true;
      quitBtn.disabled = busy;
    } else {
      statePillEl.textContent = snap.paused ? '已退出' : '未运行';
      statePillEl.className = 'pill off';
      openBtn.textContent = '✦ 打开桌宠';
      hideBtn.disabled = true;
      quitBtn.disabled = true;
    }

    statusTextEl.textContent = snap.status || '';
    const counts = snap.counts || {};
    cntRunningEl.textContent = String((counts.running || 0) + (counts.waitingBg || 0));
    cntDoneEl.textContent = String(counts.unreadDone || 0);
    cntErrorEl.textContent = String(counts.unreadError || 0);

    const curScale = Number(snap.settings?.scale) || 1;
    for (const btn of scaleBtns) {
      const val = Number(btn.dataset.scale);
      btn.classList.toggle('active', Math.abs(curScale - val) < 0.03);
    }
    const zeroG = Boolean(snap.settings?.zeroGravity);
    zeroGBtn.setAttribute('aria-pressed', zeroG ? 'true' : 'false');
    zeroGLabelEl.textContent = zeroG ? '开启' : '关闭';
    const autoLaunch = snap.settings?.autoLaunchOnStartup !== false;
    autoLaunchBtn.setAttribute('aria-pressed', autoLaunch ? 'true' : 'false');
    autoLaunchLabelEl.textContent = autoLaunch ? '开启' : '关闭';
    panelBtn.textContent = snap.panelVisible ? '收起悬浮看板' : '悬浮项目看板';
    metaLineEl.textContent = snap.pid ? `v1.0.0 · PID ${snap.pid}` : 'v1.0.0 · 透明桌面伴侣';
  }

  async function refreshStatus() {
    try {
      const snap = await apiGet('/api/status');
      applySnapshot(snap);
    } catch {
      statePillEl.textContent = '未连接';
      statePillEl.className = 'pill off';
    }
  }

  async function sendControl(payload, pendingMsg) {
    if (busy) return;
    setBusy(true);
    if (pendingMsg) showToast(pendingMsg);
    try {
      const res = await apiPost('/api/control', payload);
      if (res.snapshot) applySnapshot(res.snapshot);
      else await refreshStatus();
      if (res.ok) {
        showToast(res.message || '操作已完成');
      } else {
        const errMap = {
          electron_missing: '未找到 Electron 运行时，请检查插件依赖',
          launch_timeout: '正在后台拉起桌宠，请稍候点击「刷新状态」'
        };
        showToast(errMap[res.error] || `操作失败：${res.error || '未知错误'}`, true);
      }
    } catch (err) {
      showToast(`请求失败：${err?.message || '连接中断'}`, true);
    } finally {
      setBusy(false);
      await refreshStatus();
    }
  }

  openBtn.addEventListener('click', () => sendControl({ action: 'show' }, '正在打开 Agy 桌宠…'));
  hideBtn.addEventListener('click', () => sendControl({ action: 'hide' }));
  quitBtn.addEventListener('click', () => sendControl({ action: 'quit' }));
  panelBtn.addEventListener('click', () => sendControl({ action: 'panel' }));
  resetBtn.addEventListener('click', () => sendControl({ action: 'reset_position' }));
  zeroGBtn.addEventListener('click', () => sendControl({ action: 'toggle_zero_gravity' }));
  autoLaunchBtn.addEventListener('click', () => sendControl({ action: 'toggle_auto_launch' }));
  refreshBtn.addEventListener('click', () => refreshStatus());

  for (const btn of poseBtns) {
    btn.addEventListener('click', () => sendControl({ action: 'play', pose: btn.dataset.pose }));
  }
  for (const btn of scaleBtns) {
    btn.addEventListener('click', () => sendControl({ action: 'set_scale', scale: Number(btn.dataset.scale) }));
  }

  apiGet('/api/meta')
    .then((meta) => {
      if (meta && meta.avatar) {
        avatarEl.src = meta.avatar;
        avatarEl.classList.remove('hidden');
        avatarFallbackEl.classList.add('hidden');
      }
    })
    .catch(() => {});

  refreshStatus();
  setInterval(() => {
    if (!busy && !document.hidden) refreshStatus();
  }, 3000);
})();
