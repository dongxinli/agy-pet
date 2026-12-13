(() => {
  'use strict';

  const closeBtn = document.getElementById('btn-close');
  const toolsBtn = document.getElementById('btn-tools');
  const debugDrawer = document.getElementById('debug-drawer');
  const subLineEl = document.getElementById('sub-line');
  const listEl = document.getElementById('session-list');
  const tabsEl = document.getElementById('filter-tabs');
  const poseBtnsEl = document.getElementById('pose-btns');
  const footSummaryEl = document.getElementById('foot-summary');
  const readAllBtn = document.getElementById('btn-read-all');
  const clearDoneBtn = document.getElementById('btn-clear-done');
  const packsBtn = document.getElementById('btn-packs');

  const cntAll = document.getElementById('cnt-all');
  const cntRunning = document.getElementById('cnt-running');
  const cntDone = document.getElementById('cnt-done');
  const cntError = document.getElementById('cnt-error');
  const errTabBtn = tabsEl.querySelector('[data-filter="error"]');

  let currentFilter = 'all';
  let latestData = null;
  let lastPoseSignature = '';

  const STATUS_META = {
    running: '运行中',
    waiting_bg: '后台运行中',
    done: '已完成',
    error: '报错',
    canceled: '已取消',
    stale: '超时无响应',
    idle: '已就绪'
  };

  function shortPackName(pack) {
    if (!pack || !pack.name) return 'Agy 桌宠';
    if (pack.id === 'builtin-celestial-mage') return '星穹魔法师';
    if (pack.id === 'builtin-astral-neko') return '紫猫娘 v7';
    return pack.name;
  }

  function formatRelative(ts) {
    if (!ts) return '';
    const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (diffSec < 10) return '刚刚';
    if (diffSec < 60) return `${diffSec} 秒前`;
    const min = Math.floor(diffSec / 60);
    if (min < 60) return `${min} 分钟前`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} 小时前`;
    return `${Math.floor(hr / 24)} 天前`;
  }

  function formatDuration(ms) {
    if (!Number.isFinite(ms) || ms < 0) return '';
    const sec = Math.round(ms / 1000);
    if (sec < 60) return `${sec}s`;
    const min = Math.floor(sec / 60);
    const rem = sec % 60;
    return rem > 0 ? `${min}m ${rem}s` : `${min}m`;
  }

  function matchesFilter(s) {
    if (currentFilter === 'all') return true;
    if (currentFilter === 'running') return s.status === 'running' || s.status === 'waiting_bg';
    return s.status === currentFilter;
  }

  function renderPoseButtons(activePack) {
    const actions = Array.isArray(activePack?.actionMenu) && activePack.actionMenu.length > 0
      ? activePack.actionMenu
      : [
          { id: 'idle', label: '待机' },
          { id: 'thinking', label: '施法思考' },
          { id: 'done', label: '星火完成' }
        ];
    const sig = actions.map((a) => `${a.id}:${a.label}`).join('|');
    if (sig === lastPoseSignature) return;
    lastPoseSignature = sig;
    poseBtnsEl.textContent = '';
    for (const act of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mini-btn';
      btn.textContent = act.label;
      btn.addEventListener('click', () => window.agyPanel.playAction(act.id));
      poseBtnsEl.appendChild(btn);
    }
  }

  function render() {
    if (!latestData) return;
    const { snapshot, activePack } = latestData;
    const sessions = snapshot.sessions || [];
    const counts = snapshot.counts || {};
    const runningCount = (counts.running || 0) + (counts.waitingBg || 0);
    const doneCount = sessions.filter((s) => s.status === 'done').length;
    const errorCount = sessions.filter((s) => s.status === 'error').length;
    const unreadTotal = (counts.unreadDone || 0) + (counts.unreadError || 0);
    const finishedCount = sessions.filter((s) => s.status !== 'running' && s.status !== 'waiting_bg').length;

    subLineEl.textContent = `${shortPackName(activePack)} · ${runningCount > 0 ? `${runningCount} 个任务进行中` : '实时监控中'}`;
    cntAll.textContent = String(sessions.length);
    cntRunning.textContent = String(runningCount);
    cntDone.textContent = String(doneCount);
    cntError.textContent = String(errorCount);
    if (errTabBtn) errTabBtn.classList.toggle('has-err', (counts.unreadError || 0) > 0);

    readAllBtn.disabled = unreadTotal === 0;
    clearDoneBtn.disabled = finishedCount === 0;
    footSummaryEl.textContent =
      unreadTotal > 0
        ? `${unreadTotal} 条未读提醒`
        : sessions.length > 0
          ? `共 ${sessions.length} 条会话记录`
          : '暂无未读提醒';

    renderPoseButtons(activePack);

    const visible = sessions.filter(matchesFilter);
    listEl.textContent = '';

    if (visible.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      const orb = document.createElement('div');
      orb.className = 'empty-orb';
      orb.textContent = '✦';
      const title = document.createElement('strong');
      title.textContent = sessions.length === 0 ? '暂无项目记录' : '当前分类暂无记录';
      const desc = document.createElement('span');
      desc.textContent =
        sessions.length === 0
          ? 'Antigravity 执行、完成或中断任务时，进度会自动同步到这里。'
          : '可切换上方标签查看其他项目会话。';
      empty.appendChild(orb);
      empty.appendChild(title);
      empty.appendChild(desc);
      listEl.appendChild(empty);
      return;
    }

    for (const s of visible) {
      const card = document.createElement('article');
      card.className = 'card';
      if (s.unread && s.status === 'done') card.classList.add('unread-done');
      if (s.unread && s.status === 'error') card.classList.add('unread-error');

      const top = document.createElement('div');
      top.className = 'card-top';

      const name = document.createElement('div');
      name.className = 'project-name';
      name.textContent = s.simulated ? `${s.projectName}（示例）` : s.projectName;

      const badge = document.createElement('span');
      badge.className = `badge ${s.status}`;
      badge.textContent = STATUS_META[s.status] || s.status;

      top.appendChild(name);
      top.appendChild(badge);
      card.appendChild(top);

      if (s.lastUserInput) {
        const prompt = document.createElement('div');
        prompt.className = 'card-prompt';
        prompt.textContent = s.lastUserInput;
        card.appendChild(prompt);
      }

      const detailText =
        s.status === 'error'
          ? s.lastError || '任务异常中止'
          : s.status === 'waiting_bg'
            ? '主回合已结束，后台任务仍在运行中'
            : s.status === 'stale'
              ? '长时间无新事件，可能已中断'
              : s.lastToolSummary || (s.status === 'running' ? '正在分析任务' : '');
      if (detailText) {
        const detail = document.createElement('div');
        detail.className = `card-detail${s.status === 'error' ? ' err' : ''}`;
        detail.textContent = detailText;
        card.appendChild(detail);
      }

      const meta = document.createElement('div');
      meta.className = 'card-meta';
      const parts = [formatRelative(s.updatedAt)];
      if (s.status === 'running' && s.startedAt) {
        parts.push(`已运行 ${formatDuration(Date.now() - s.startedAt)}`);
      } else if (Number.isFinite(s.lastDurationMs)) {
        parts.push(`耗时 ${formatDuration(s.lastDurationMs)}`);
      }
      if (s.toolCount > 0) parts.push(`${s.toolCount} 次工具`);

      const left = document.createElement('span');
      left.textContent = parts.filter(Boolean).join(' · ');

      const actions = document.createElement('div');
      actions.className = 'card-actions';

      if (s.unread) {
        const btnRead = document.createElement('button');
        btnRead.type = 'button';
        btnRead.className = 'tiny-link';
        btnRead.textContent = '标已读';
        btnRead.addEventListener('click', () => window.agyPanel.markRead(s.conversationId));
        actions.appendChild(btnRead);
      }
      if (s.workspacePath && !s.simulated) {
        const btnOpen = document.createElement('button');
        btnOpen.type = 'button';
        btnOpen.className = 'tiny-link';
        btnOpen.textContent = '目录';
        btnOpen.addEventListener('click', () => window.agyPanel.openWorkspace(s.workspacePath));
        actions.appendChild(btnOpen);
      }
      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'tiny-link danger';
      btnDel.textContent = '移除';
      btnDel.addEventListener('click', () => window.agyPanel.removeSession(s.conversationId));
      actions.appendChild(btnDel);

      meta.appendChild(left);
      meta.appendChild(actions);
      card.appendChild(meta);
      listEl.appendChild(card);
    }
  }

  tabsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (!btn) return;
    currentFilter = btn.dataset.filter || 'all';
    tabsEl.querySelectorAll('.tab').forEach((el) => el.classList.toggle('active', el === btn));
    render();
  });

  toolsBtn.addEventListener('click', () => {
    const open = debugDrawer.classList.toggle('hidden') === false;
    toolsBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
  });

  document.querySelectorAll('[data-sim]').forEach((btn) => {
    btn.addEventListener('click', () => window.agyPanel.simulate(btn.dataset.sim));
  });

  let closingRequested = false;
  const requestClose = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (closingRequested) return;
    closingRequested = true;
    try {
      window.agyPanel.close();
    } catch {
      window.close();
    }
    setTimeout(() => {
      try {
        window.close();
      } catch {
        // ignore
      }
      closingRequested = false;
    }, 120);
  };
  closeBtn.addEventListener('pointerdown', requestClose);
  closeBtn.addEventListener('mousedown', requestClose);
  closeBtn.addEventListener('click', requestClose);
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    requestClose(e);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') requestClose(e);
  });
  readAllBtn.addEventListener('click', () => window.agyPanel.markAllRead());
  clearDoneBtn.addEventListener('click', () => window.agyPanel.clearFinished());
  packsBtn.addEventListener('click', () => window.agyPanel.openPacksDir());

  window.agyPanel.onUpdate((data) => {
    latestData = data;
    render();
  });
  window.agyPanel.getInitial().then((data) => {
    latestData = data;
    render();
  });
  setInterval(() => {
    if (latestData) render();
  }, 5000);
})();
