'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  ipcMain,
  screen,
  shell
} = require('electron');

const {
  PLUGIN_ROOT,
  DATA_DIR,
  USER_PACKS_DIR,
  BUNDLED_PACKS_DIR,
  RUNTIME_FILE,
  PAUSED_FILE,
  EVENTS_FILE,
  DEFAULT_PORT,
  ensureDataDirs,
  loadSettings,
  saveSettings,
  writeJsonAtomic,
  getWindowMetrics,
  clipText
} = require('../core/config');
const { StateStore } = require('../core/state-store');
const { scanPacks } = require('../core/pack-loader');
const { writeSessionPause } = require('../core/lifecycle');
const { createTrayIcon } = require('./tray-icon');

function formatStatusReport(snapshot) {
  const c = snapshot?.counts || {};
  const sessions = Array.isArray(snapshot?.sessions) ? snapshot.sessions : [];
  if (c.unreadError > 0) {
    const first = sessions.find((s) => s.status === 'error' && s.unread);
    const detail = first?.lastError ? `：${first.lastError}` : '';
    return {
      pose: 'error',
      tone: 'error',
      text: c.unreadError === 1 && first
        ? `${clipText(first.projectName, 22)} 任务异常${clipText(detail, 56)}`
        : `有 ${c.unreadError} 个项目任务异常，请打开看板查看`
    };
  }
  if (c.running > 0) {
    const first = sessions.find((s) => s.status === 'running');
    return {
      pose: 'thinking',
      tone: 'running',
      text: c.running === 1 && first
        ? `${clipText(first.projectName, 22)}：${first.lastToolSummary || '任务执行中'}`
        : `当前有 ${c.running} 个项目运行中`
    };
  }
  if (c.waitingBg > 0) {
    return {
      pose: 'thinking',
      tone: 'waiting',
      text: `当前有 ${c.waitingBg} 个后台任务运行中`
    };
  }
  if (c.unreadDone > 0) {
    const first = sessions.find((s) => s.status === 'done' && s.unread);
    return {
      pose: 'done',
      tone: 'done',
      text: c.unreadDone === 1 && first
        ? `${clipText(first.projectName, 22)}：任务已完成`
        : `有 ${c.unreadDone} 个项目已完成，双击查看详情`
    };
  }
  return {
    pose: 'idle',
    tone: 'info',
    text: '当前空闲，暂无进行中的项目任务'
  };
}

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
  process.exit(0);
}

// Lightweight 2D sprite pet (~2.9ms/frame in software): avoid waking laptop 3D GPU engines in idle.
if (process.env.AGY_PET_USE_GPU !== '1') {
  app.disableHardwareAcceleration();
}

app.setAppUserModelId('com.antigravity.agypet');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

let settings = loadSettings();
let metrics = getWindowMetrics(settings.scale);
let packs = [];
let activePack = null;
let store = null;
let petWindow = null;
let panelWindow = null;
let menuWindow = null;
let tray = null;
let server = null;
let fsWatcher = null;
let pollTimer = null;
let pointerWatchTimer = null;
let savePosTimer = null;

let petReady = false;
let currentBounds = { x: 0, y: 0, width: metrics.width, height: metrics.height };
let currentOffset = { x: metrics.marginX, y: metrics.marginTop };
let lastRequestedBoundsKey = '';
let windowIgnored = true;
let inputBusy = false;
let offBodyMs = 0;
let lastGazeX = 0;
let lastGazeY = 0;
let lastCursorScreenX = Number.NaN;
let lastCursorScreenY = Number.NaN;
let lastCursorMovedAt = 0;
let lastTrayTooltip = '';
let manualPoseOverride = null;
let manualPoseTimer = null;
let currentTrayStatus = 'idle';
let isQuitting = false;
let panelShownAt = 0;
let lastPanelBlurHideAt = 0;
let panelBlurTimer = null;
let panelOpenOrigin = null;
let panelGotFocus = false;
let panelClosing = false;
let panelUnfocusedWatchTimer = null;
let panelPointerEntered = false;
let panelPointerLeftAt = 0;
let menuShownAt = 0;
let lastMenuBlurHideAt = 0;
let menuBlurTimer = null;
let menuGotFocus = false;
let menuClosing = false;
let menuUnfocusedWatchTimer = null;
let menuPointerEntered = false;
let menuPointerLeftAt = 0;
let menuAnchorPoint = null;
const MENU_WIDTH = 280;

function getDisplaysPayload() {
  const all = screen.getAllDisplays();
  const primaryId = screen.getPrimaryDisplay().id;
  const primaryIndex = Math.max(0, all.findIndex((d) => d.id === primaryId));
  return {
    primaryIndex,
    areas: all.map((d) => d.workArea),
    panels: all.map((d) => d.bounds)
  };
}

function defaultWindowOrigin() {
  const area = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(area.x + area.width - metrics.marginX - metrics.petBox - 28),
    y: Math.round(area.y + area.height - metrics.marginTop - metrics.petBox - 28)
  };
}

function reloadPacks(notifyRenderer = true) {
  ensureDataDirs();
  fs.mkdirSync(BUNDLED_PACKS_DIR, { recursive: true });
  packs = scanPacks([USER_PACKS_DIR, BUNDLED_PACKS_DIR]);
  activePack = packs.find((p) => p.id === settings.activePackId) || packs[0];
  settings.activePackId = activePack.id;
  if (notifyRenderer && petWindow && !petWindow.isDestroyed() && petReady) {
    petWindow.webContents.send('pet:pack', activePack);
  }
  refreshTrayMenu();
}

function setWindowIgnore(ignore) {
  if (!petWindow || petWindow.isDestroyed()) return;
  const next = inputBusy ? false : Boolean(ignore);
  if (next === windowIgnored) return;
  windowIgnored = next;
  petWindow.setIgnoreMouseEvents(next, { forward: true });
}

function keepOffTaskbar(win) {
  if (!win || win.isDestroyed()) return;
  win.setSkipTaskbar(true);
  setTimeout(() => {
    if (win && !win.isDestroyed()) win.setSkipTaskbar(true);
  }, 0);
}

function computeTrayStatus(snapshot) {
  if (snapshot.counts.unreadError > 0) return 'error';
  if (snapshot.counts.running > 0) return 'running';
  if (snapshot.counts.waitingBg > 0) return 'waiting_bg';
  if (snapshot.counts.unreadDone > 0) return 'done';
  return 'idle';
}

function syncTrayIcon(snapshot) {
  if (!tray || tray.isDestroyed()) return;
  const next = computeTrayStatus(snapshot);
  if (next !== currentTrayStatus) {
    currentTrayStatus = next;
    tray.setImage(createTrayIcon(next));
  }
  const dndTag = settings.dnd ? ' [免打扰]' : '';
  const tip = `Agy 桌宠${dndTag} · ${snapshot.statusText}`;
  if (tip !== lastTrayTooltip) {
    lastTrayTooltip = tip;
    tray.setToolTip(tip);
  }
}

function clearManualPose() {
  if (manualPoseTimer) {
    clearTimeout(manualPoseTimer);
    manualPoseTimer = null;
  }
  manualPoseOverride = null;
}

function setManualPose(pose, durationMs) {
  clearManualPose();
  const dur = Math.max(800, Number(durationMs) || 3800);
  manualPoseOverride = { pose, until: Date.now() + dur };
  manualPoseTimer = setTimeout(() => {
    manualPoseTimer = null;
    if (manualPoseOverride && Date.now() >= manualPoseOverride.until) {
      manualPoseOverride = null;
      broadcastSnapshot();
    }
  }, dur + 40);
  manualPoseTimer.unref?.();
}

function resolveTargetPose(snapshot, now = Date.now()) {
  if (snapshot.isFlashActive) return snapshot.petMode;
  if (manualPoseOverride && manualPoseOverride.until > now) return manualPoseOverride.pose;
  if (manualPoseOverride) manualPoseOverride = null;
  return snapshot.petMode || 'idle';
}

function buildPackSummary(pack) {
  if (!pack) return { id: '', name: '', kind: 'live-rig', actionMenu: [] };
  return {
    id: pack.id,
    name: pack.name,
    kind: pack.kind,
    actionMenu: Array.isArray(pack.actionMenu) ? pack.actionMenu : []
  };
}

function buildPanelPayload(snapshot = store.getSnapshot()) {
  return {
    snapshot,
    settings,
    activePack: buildPackSummary(activePack),
    packs: packs.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))
  };
}

function buildMenuPayload(snapshot = store.getSnapshot()) {
  const now = Date.now();
  return {
    snapshot,
    settings,
    activePack: buildPackSummary(activePack),
    packs: packs.map((p) => ({ id: p.id, name: p.name, kind: p.kind })),
    isPetVisible: Boolean(petWindow && !petWindow.isDestroyed() && petWindow.isVisible()),
    isPanelVisible: isPanelVisible(),
    currentPose: resolveTargetPose(snapshot, now)
  };
}

function pushPanelUpdate(snapshot = store.getSnapshot()) {
  if (panelWindow && !panelWindow.isDestroyed()) {
    panelWindow.webContents.send('panel:update', buildPanelPayload(snapshot));
  }
}

function pushMenuUpdate(snapshot = store.getSnapshot()) {
  if (menuWindow && !menuWindow.isDestroyed() && !menuClosing) {
    menuWindow.webContents.send('menu:update', buildMenuPayload(snapshot));
  }
}

function broadcastSnapshot() {
  const now = Date.now();
  const snapshot = store.getSnapshot(now);
  syncTrayIcon(snapshot);
  refreshTrayMenu(snapshot);
  if (petWindow && !petWindow.isDestroyed() && petReady) {
    petWindow.webContents.send('pet:state', {
      pose: resolveTargetPose(snapshot, now),
      snapshot
    });
  }
  pushPanelUpdate(snapshot);
  pushMenuUpdate(snapshot);
}

function handleEffect(effect) {
  if (!effect) return;
  const now = Date.now();
  if (effect.hookEvent === 'Stop' || effect.hookEvent === 'PreInvocation') {
    clearManualPose();
  }

  if (effect.bubble && petWindow && !petWindow.isDestroyed() && petReady) {
    if (!settings.dnd || effect.bubble.tone === 'error') {
      petWindow.webContents.send('pet:bubble', effect.bubble);
    }
  }
  if (!settings.dnd && settings.soundEnabled && effect.sound && petWindow && !petWindow.isDestroyed() && petReady) {
    petWindow.webContents.send('pet:sound', effect.sound);
  }
  if (!settings.dnd && settings.notificationsEnabled && effect.notification && Notification.isSupported()) {
    const notice = new Notification({
      title: effect.notification.title,
      body: effect.notification.body,
      silent: settings.soundEnabled
    });
    notice.on('click', () => showPanel());
    notice.show();
  }
  broadcastSnapshot();
}

function scheduleSavePosition(x, y) {
  if (savePosTimer) clearTimeout(savePosTimer);
  savePosTimer = setTimeout(() => {
    settings.lastPosition = { x: Math.round(x), y: Math.round(y) };
    saveSettings(settings);
  }, 450);
}

function updateSetting(key, value) {
  if (!(key in settings)) return;
  settings[key] = value;

  if (key === 'scale') {
    const prevCenterX = currentBounds.x + metrics.width / 2;
    const prevCenterY = currentBounds.y + metrics.marginTop + metrics.petBox / 2;
    metrics = getWindowMetrics(value);
    const nx = Math.round(prevCenterX - metrics.width / 2);
    const ny = Math.round(prevCenterY - metrics.marginTop - metrics.petBox / 2);
    currentBounds = { x: nx, y: ny, width: metrics.width, height: metrics.height };
    lastRequestedBoundsKey = `${nx},${ny},${metrics.width},${metrics.height}`;
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.setContentBounds(currentBounds, false);
    }
    if (isMenuVisible() && menuWindow && !menuWindow.isDestroyed()) {
      menuWindow.moveTop();
    }
    scheduleSavePosition(nx, ny);
  } else if (key === 'alwaysOnTop') {
    if (petWindow && !petWindow.isDestroyed()) {
      const level = isPanelVisible() || isMenuVisible() ? 'floating' : 'screen-saver';
      petWindow.setAlwaysOnTop(Boolean(value), level);
    }
  } else if (key === 'activePackId') {
    reloadPacks(true);
  }

  saveSettings(settings);
  if (petWindow && !petWindow.isDestroyed() && petReady) {
    petWindow.webContents.send('pet:settings', { settings, metrics, position: currentBounds });
  }
  const snap = store.getSnapshot();
  syncTrayIcon(snap);
  refreshTrayMenu(snap);
  pushPanelUpdate(snap);
  pushMenuUpdate(snap);
}

function playManualPose(poseId, customDurationMs = 0) {
  const item = (activePack.actionMenu || []).find((a) => a.id === poseId);
  const custom = Number(customDurationMs);
  const durationMs = Number.isFinite(custom) && custom >= 800
    ? Math.min(30000, Math.round(custom))
    : (item ? Number(item.durationMs) || 5000 : 5000);
  const now = Date.now();
  store.touchActivity(now);
  setManualPose(poseId, durationMs);
  if (petWindow && !petWindow.isDestroyed() && petReady) {
    petWindow.webContents.send('pet:command', { cmd: 'pose', pose: poseId });
    if (item) {
      petWindow.webContents.send('pet:bubble', {
        tone: 'info',
        text: `已切换动作：${item.label}`,
        ttlMs: 2200
      });
    }
  }
  broadcastSnapshot();
}

function runSimulation(kind) {
  const project = kind === 'bg' ? 'comsol-sweep' : 'agy-demo';
  const convId = `sim-${project}`;
  const now = Date.now();
  const base = {
    eventId: `sim-${now}-${Math.random().toString(16).slice(2, 8)}`,
    receivedAt: now,
    conversationId: convId,
    workspacePaths: [`C:/projects/${project}`],
    cwd: `C:/projects/${project}`,
    modelName: 'antigravity',
    lastUserInput: kind === 'bg' ? '运行长时仿真任务' : '构建核心功能并跑通测试',
    simulated: true
  };
  const map = {
    thinking: { ...base, hookEventName: 'PreInvocation', invocationNum: 0 },
    working: {
      ...base,
      hookEventName: 'PostToolUse',
      toolCall: { id: 't1', name: 'edit_file', args: { Path: 'src/app.tsx' } }
    },
    bg: { ...base, hookEventName: 'Stop', terminationReason: 'NO_TOOL_CALL', fullyIdle: false },
    done: { ...base, hookEventName: 'Stop', terminationReason: 'NO_TOOL_CALL', fullyIdle: true },
    error: {
      ...base,
      hookEventName: 'Stop',
      terminationReason: 'ERROR',
      error: '单元测试退出码非 0（示例）',
      fullyIdle: true
    }
  };
  if (!map[kind]) return;
  handleEffect(store.applyEvent(map[kind], { notify: true }));
}

function resetPetPosition() {
  const origin = defaultWindowOrigin();
  currentBounds = { x: origin.x, y: origin.y, width: metrics.width, height: metrics.height };
  lastRequestedBoundsKey = `${currentBounds.x},${currentBounds.y},${currentBounds.width},${currentBounds.height}`;
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.setContentBounds(currentBounds, false);
    petWindow.showInactive();
    keepOffTaskbar(petWindow);
    if (petReady) {
      petWindow.webContents.send('pet:command', { cmd: 'teleport', x: origin.x, y: origin.y });
    }
  }
  scheduleSavePosition(origin.x, origin.y);
}

function positionPanelNearPet() {
  if (!panelWindow || panelWindow.isDestroyed()) return;
  const [pw, ph] = panelWindow.getSize();
  const cx = currentBounds.x + metrics.width / 2;
  const cy = currentBounds.y + metrics.marginTop + metrics.petBox / 2;
  const disp = screen.getDisplayNearestPoint({ x: Math.round(cx), y: Math.round(cy) });
  const area = disp.workArea;

  let x = Math.round(cx - pw / 2);
  let y = Math.round(currentBounds.y - ph + metrics.marginTop - 8);
  if (y < area.y + 12) {
    y = Math.round(Math.min(area.y + area.height - ph - 14, currentBounds.y + 20));
    x = cx > area.x + area.width / 2
      ? Math.round(currentBounds.x - pw + metrics.marginX - 10)
      : Math.round(currentBounds.x + metrics.width - metrics.marginX + 10);
  }
  x = Math.max(area.x + 12, Math.min(area.x + area.width - pw - 12, x));
  y = Math.max(area.y + 12, Math.min(area.y + area.height - ph - 12, y));
  panelWindow.setPosition(x, y);
}

function isPanelVisible() {
  return Boolean(panelWindow && !panelWindow.isDestroyed() && !panelClosing);
}

function isMenuVisible() {
  return Boolean(menuWindow && !menuWindow.isDestroyed() && !menuClosing);
}

function restorePetTopmost() {
  if (isPanelVisible() || isMenuVisible()) return;
  if (petWindow && !petWindow.isDestroyed() && settings.alwaysOnTop) {
    petWindow.setAlwaysOnTop(true, 'screen-saver');
  }
}

function clearPanelTimers() {
  if (panelBlurTimer) {
    clearTimeout(panelBlurTimer);
    panelBlurTimer = null;
  }
  if (panelUnfocusedWatchTimer) {
    clearInterval(panelUnfocusedWatchTimer);
    panelUnfocusedWatchTimer = null;
  }
}

function startUnfocusedPanelWatchdog() {
  if (panelUnfocusedWatchTimer) clearInterval(panelUnfocusedWatchTimer);
  panelPointerEntered = false;
  panelPointerLeftAt = 0;
  panelUnfocusedWatchTimer = setInterval(() => {
    if (!panelWindow || panelWindow.isDestroyed() || panelClosing) {
      clearPanelTimers();
      return;
    }
    if (panelGotFocus || panelWindow.isFocused()) {
      clearInterval(panelUnfocusedWatchTimer);
      panelUnfocusedWatchTimer = null;
      return;
    }
    const b = panelWindow.getBounds();
    const pt = screen.getCursorScreenPoint();
    const inside = pt.x >= b.x && pt.x <= b.x + b.width && pt.y >= b.y && pt.y <= b.y + b.height;
    if (inside) {
      panelPointerEntered = true;
      panelPointerLeftAt = 0;
    } else if (panelPointerEntered) {
      if (!panelPointerLeftAt) {
        panelPointerLeftAt = Date.now();
      } else if (Date.now() - panelPointerLeftAt >= 750) {
        hidePanel(true);
      }
    }
  }, 120);
  panelUnfocusedWatchTimer.unref?.();
}

function hidePanel(fromBlur = false) {
  clearPanelTimers();
  if (fromBlur) {
    lastPanelBlurHideAt = Date.now();
  }
  const win = panelWindow;
  panelWindow = null;
  panelOpenOrigin = null;
  panelGotFocus = false;
  if (!win || win.isDestroyed() || panelClosing) {
    restorePetTopmost();
    return;
  }
  panelClosing = true;
  try {
    // Destroy the HWND outright instead of hiding a Windows transparent topmost layered window,
    // eliminating DWM ghost frames and stuck topmost overlays permanently.
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(false);
    win.setOpacity(0);
    win.hide();
    win.destroy();
  } catch {
    // ignore
  } finally {
    panelClosing = false;
    restorePetTopmost();
    refreshTrayMenu();
  }
}

function showPanel() {
  clearPanelTimers();
  hideContextMenu(false);
  if (panelWindow && !panelWindow.isDestroyed()) {
    hidePanel(false);
  }
  panelGotFocus = false;
  panelClosing = false;

  const win = new BrowserWindow({
    width: 400,
    height: 536,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: true,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-panel.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  panelWindow = win;
  panelOpenOrigin = { x: currentBounds.x, y: currentBounds.y };
  positionPanelNearPet();

  let revealed = false;
  const reveal = () => {
    if (revealed || win !== panelWindow || win.isDestroyed() || panelClosing) return;
    revealed = true;
    positionPanelNearPet();
    pushPanelUpdate();
    // Temporarily yield pet window's topmost z-slot so the panel strictly stacks above it
    if (petWindow && !petWindow.isDestroyed() && settings.alwaysOnTop) {
      petWindow.setAlwaysOnTop(true, 'floating');
    }
    win.setAlwaysOnTop(true, 'screen-saver');
    win.show();
    win.moveTop();
    win.focus();
    win.webContents.focus();
    panelShownAt = Date.now();
    if (win.isFocused()) {
      panelGotFocus = true;
    } else {
      startUnfocusedPanelWatchdog();
    }
    refreshTrayMenu();
  };

  win.once('ready-to-show', reveal);
  setTimeout(reveal, 260).unref?.();
  win.on('focus', () => {
    if (win === panelWindow) panelGotFocus = true;
  });
  win.on('blur', () => {
    if (win !== panelWindow || panelClosing) return;
    if (panelBlurTimer) clearTimeout(panelBlurTimer);
    panelBlurTimer = setTimeout(() => {
      panelBlurTimer = null;
      if (win !== panelWindow || win.isDestroyed() || panelClosing) return;
      if (Date.now() - panelShownAt < 180) return;
      if (!win.isFocused()) {
        hidePanel(true);
      }
    }, 60);
  });
  win.on('close', (evt) => {
    if (!panelClosing) {
      evt.preventDefault();
      hidePanel(false);
    }
  });
  win.on('closed', () => {
    if (win === panelWindow) {
      clearPanelTimers();
      panelWindow = null;
      panelOpenOrigin = null;
      panelGotFocus = false;
      restorePetTopmost();
      refreshTrayMenu();
    }
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'panel.html'));
  refreshTrayMenu();
}

function togglePanel() {
  if (isPanelVisible()) {
    hidePanel(false);
    return;
  }
  // Suppress immediate re-open when clicking tray/pet/badge dismissed the panel via blur moments earlier
  if (Date.now() - lastPanelBlurHideAt < 550) {
    lastPanelBlurHideAt = 0;
    return;
  }
  showPanel();
}

function clearMenuTimers() {
  if (menuBlurTimer) {
    clearTimeout(menuBlurTimer);
    menuBlurTimer = null;
  }
  if (menuUnfocusedWatchTimer) {
    clearInterval(menuUnfocusedWatchTimer);
    menuUnfocusedWatchTimer = null;
  }
}

function positionMenuWindow(targetHeight = 400) {
  if (!menuWindow || menuWindow.isDestroyed()) return;
  const width = MENU_WIDTH;
  const height = Math.max(220, Math.min(580, Math.round(Number(targetHeight) || 400)));
  const anchor = menuAnchorPoint || screen.getCursorScreenPoint();
  const disp = screen.getDisplayNearestPoint({ x: Math.round(anchor.x), y: Math.round(anchor.y) });
  const area = disp.workArea;

  let x = Math.round(anchor.x - 4);
  if (x + width > area.x + area.width - 8) {
    x = Math.round(anchor.x - width + 10);
  }
  let y = Math.round(anchor.y - 6);
  if (y + height > area.y + area.height - 8) {
    y = Math.round(anchor.y - height + 10);
  }
  x = Math.max(area.x + 8, Math.min(area.x + area.width - width - 8, x));
  y = Math.max(area.y + 8, Math.min(area.y + area.height - height - 8, y));
  menuWindow.setBounds({ x, y, width, height }, false);
}

function startUnfocusedMenuWatchdog() {
  if (menuUnfocusedWatchTimer) clearInterval(menuUnfocusedWatchTimer);
  menuPointerEntered = false;
  menuPointerLeftAt = 0;
  menuUnfocusedWatchTimer = setInterval(() => {
    if (!menuWindow || menuWindow.isDestroyed() || menuClosing) {
      clearMenuTimers();
      return;
    }
    if (menuGotFocus || menuWindow.isFocused()) {
      clearInterval(menuUnfocusedWatchTimer);
      menuUnfocusedWatchTimer = null;
      return;
    }
    const b = menuWindow.getBounds();
    const pt = screen.getCursorScreenPoint();
    const inside = pt.x >= b.x && pt.x <= b.x + b.width && pt.y >= b.y && pt.y <= b.y + b.height;
    if (inside) {
      menuPointerEntered = true;
      menuPointerLeftAt = 0;
    } else if (menuPointerEntered) {
      if (!menuPointerLeftAt) {
        menuPointerLeftAt = Date.now();
      } else if (Date.now() - menuPointerLeftAt >= 520) {
        hideContextMenu(true);
      }
    }
  }, 100);
  menuUnfocusedWatchTimer.unref?.();
}

function hideContextMenu(fromBlur = false) {
  clearMenuTimers();
  if (fromBlur) {
    lastMenuBlurHideAt = Date.now();
  }
  const win = menuWindow;
  menuWindow = null;
  menuAnchorPoint = null;
  menuGotFocus = false;
  if (!win || win.isDestroyed() || menuClosing) {
    restorePetTopmost();
    return;
  }
  menuClosing = true;
  try {
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(false);
    win.setOpacity(0);
    win.hide();
    win.destroy();
  } catch {
    // ignore
  } finally {
    menuClosing = false;
    restorePetTopmost();
  }
}

function showContextMenu(anchorPoint) {
  clearMenuTimers();
  if (isPanelVisible()) {
    hidePanel(false);
  }
  if (menuWindow && !menuWindow.isDestroyed()) {
    hideContextMenu(false);
  }
  if (Date.now() - lastMenuBlurHideAt < 180) {
    lastMenuBlurHideAt = 0;
  }
  menuGotFocus = false;
  menuClosing = false;
  menuAnchorPoint = anchorPoint || screen.getCursorScreenPoint();

  const win = new BrowserWindow({
    width: MENU_WIDTH,
    height: 410,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: true,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-menu.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  menuWindow = win;
  positionMenuWindow(410);

  let revealed = false;
  const reveal = (heightHint) => {
    if (revealed || win !== menuWindow || win.isDestroyed() || menuClosing) return;
    revealed = true;
    if (Number.isFinite(heightHint) && heightHint > 120) {
      positionMenuWindow(heightHint);
    }
    pushMenuUpdate();
    if (petWindow && !petWindow.isDestroyed() && settings.alwaysOnTop) {
      petWindow.setAlwaysOnTop(true, 'floating');
    }
    win.setAlwaysOnTop(true, 'screen-saver');
    win.show();
    win.moveTop();
    win.focus();
    win.webContents.focus();
    menuShownAt = Date.now();
    if (win.isFocused()) {
      menuGotFocus = true;
    } else {
      startUnfocusedMenuWatchdog();
    }
  };
  win._revealMenu = reveal;

  setTimeout(() => reveal(), 220).unref?.();
  win.on('focus', () => {
    if (win === menuWindow) menuGotFocus = true;
  });
  win.on('blur', () => {
    if (win !== menuWindow || menuClosing) return;
    if (menuBlurTimer) clearTimeout(menuBlurTimer);
    menuBlurTimer = setTimeout(() => {
      menuBlurTimer = null;
      if (win !== menuWindow || win.isDestroyed() || menuClosing) return;
      if (Date.now() - menuShownAt < 180) return;
      if (!win.isFocused()) {
        hideContextMenu(true);
      }
    }, 60);
  });
  win.on('close', (evt) => {
    if (!menuClosing) {
      evt.preventDefault();
      hideContextMenu(false);
    }
  });
  win.on('closed', () => {
    if (win === menuWindow) {
      clearMenuTimers();
      menuWindow = null;
      menuAnchorPoint = null;
      menuGotFocus = false;
      restorePetTopmost();
    }
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'menu.html'));
}

function togglePetVisibility() {
  if (!petWindow || petWindow.isDestroyed()) return;
  if (petWindow.isVisible()) {
    petWindow.hide();
  } else {
    try {
      if (fs.existsSync(PAUSED_FILE)) fs.unlinkSync(PAUSED_FILE);
    } catch {
      // ignore
    }
    petWindow.showInactive();
    keepOffTaskbar(petWindow);
  }
  refreshTrayMenu();
  pushMenuUpdate();
}

function pauseAndQuitPet() {
  try {
    ensureDataDirs();
    writeSessionPause(DATA_DIR);
  } catch {
    // ignore
  }
  isQuitting = true;
  app.quit();
}

function buildContextMenuTemplate(snapshot = store.getSnapshot()) {
  const actionItems = (activePack.actionMenu || []).map((act) => ({
    label: act.label,
    click: () => playManualPose(act.id)
  }));

  const packItems = packs.map((pack) => ({
    label: pack.name,
    type: 'radio',
    checked: pack.id === activePack.id,
    click: () => updateSetting('activePackId', pack.id)
  }));

  const unreadTotal = snapshot.counts.unreadDone + snapshot.counts.unreadError;
  const shortStatus =
    snapshot.counts.unreadError > 0
      ? `${snapshot.counts.unreadError} 项异常`
      : snapshot.counts.running > 0
        ? `${snapshot.counts.running} 项运行中`
        : snapshot.counts.waitingBg > 0
          ? `${snapshot.counts.waitingBg} 项后台中`
          : snapshot.counts.unreadDone > 0
            ? `${snapshot.counts.unreadDone} 项已完成`
            : '空闲';

  return [
    { label: `✦ Agy 桌宠 · ${shortStatus}`, enabled: false },
    { type: 'separator' },
    {
      label: isPanelVisible()
        ? '收起项目看板'
        : unreadTotal > 0
          ? `项目看板（${unreadTotal} 条未读）`
          : '打开项目看板',
      click: () => (isPanelVisible() ? hidePanel(false) : showPanel())
    },
    {
      label: '全部标为已读',
      enabled: unreadTotal > 0,
      click: () => {
        store.markAllRead();
        broadcastSnapshot();
      }
    },
    {
      label: '姿态动作',
      submenu: actionItems
    },
    { type: 'separator' },
    {
      label: '宠物尺寸',
      submenu: [0.75, 0.9, 1.0, 1.2, 1.4].map((s) => ({
        label: `${Math.round(s * 100)}%`,
        type: 'radio',
        checked: Math.abs(settings.scale - s) < 0.02,
        click: () => updateSetting('scale', s)
      }))
    },
    {
      label: '外观与物理',
      submenu: [
        {
          label: '窗口始终置顶',
          type: 'checkbox',
          checked: settings.alwaysOnTop,
          click: (item) => updateSetting('alwaysOnTop', item.checked)
        },
        {
          label: '太空零重力抛飞',
          type: 'checkbox',
          checked: settings.zeroGravity,
          click: (item) => updateSetting('zeroGravity', item.checked)
        },
        {
          label: '弹簧跟手惯性',
          type: 'checkbox',
          checked: settings.dragSpring,
          click: (item) => updateSetting('dragSpring', item.checked)
        },
        {
          label: '快甩抛飞与弹弓',
          type: 'checkbox',
          checked: settings.throwEnabled,
          click: (item) => updateSetting('throwEnabled', item.checked)
        },
        {
          label: '空闲柔和飘移',
          type: 'checkbox',
          checked: settings.wanderEnabled,
          click: (item) => updateSetting('wanderEnabled', item.checked)
        },
        { type: 'separator' },
        {
          label: '提示音效',
          type: 'checkbox',
          checked: settings.soundEnabled,
          click: (item) => updateSetting('soundEnabled', item.checked)
        },
        {
          label: '系统通知',
          type: 'checkbox',
          checked: settings.notificationsEnabled,
          click: (item) => updateSetting('notificationsEnabled', item.checked)
        },
        {
          label: '免打扰模式',
          type: 'checkbox',
          checked: settings.dnd,
          click: (item) => updateSetting('dnd', item.checked)
        },
        {
          label: '随 Antigravity 自动打开',
          type: 'checkbox',
          checked: settings.autoLaunchOnStartup !== false,
          click: (item) => updateSetting('autoLaunchOnStartup', item.checked)
        }
      ]
    },
    {
      label: '角色与素材包',
      submenu: [
        ...packItems,
        { type: 'separator' },
        { label: '打开 WebM 素材目录', click: () => shell.openPath(USER_PACKS_DIR) },
        { label: '重新扫描素材包', click: () => reloadPacks(true) }
      ]
    },
    {
      label: '模拟状态测试',
      submenu: [
        { label: '思考中', click: () => runSimulation('thinking') },
        { label: '写代码中', click: () => runSimulation('working') },
        { label: '后台运行中', click: () => runSimulation('bg') },
        { label: '任务已完成', click: () => runSimulation('done') },
        { label: '任务报错', click: () => runSimulation('error') },
        { type: 'separator' },
        {
          label: '清空已结束记录',
          click: () => {
            store.clearFinished();
            broadcastSnapshot();
          }
        }
      ]
    },
    { type: 'separator' },
    { label: '归位到右下角', click: () => resetPetPosition() },
    {
      label: petWindow && !petWindow.isDestroyed() && petWindow.isVisible() ? '隐藏到托盘' : '显示桌宠',
      click: () => togglePetVisibility()
    },
    {
      label: '退出桌宠',
      click: () => pauseAndQuitPet()
    }
  ];
}

function refreshTrayMenu(snapshot = store ? store.getSnapshot() : null) {
  if (!tray || tray.isDestroyed() || !snapshot) return;
  tray.setContextMenu(Menu.buildFromTemplate(buildContextMenuTemplate(snapshot)));
}

/**
 * Adaptive pointer fallback watchdog: 60ms near/on pet for crisp hit-testing, 140ms when far away & click-through,
 * with zero-work early exit when the mouse cursor is stationary in idle.
 */
function startPointerFallbackWatchdog() {
  const stepWatchdog = () => {
    let nextDelay = 160;
    if (petWindow && !petWindow.isDestroyed() && petWindow.isVisible()) {
      const now = Date.now();
      const pt = screen.getCursorScreenPoint();
      const moved = pt.x !== lastCursorScreenX || pt.y !== lastCursorScreenY;
      lastCursorScreenX = pt.x;
      lastCursorScreenY = pt.y;
      if (moved) lastCursorMovedAt = now;

      const bodyLeft = currentBounds.x + currentOffset.x;
      const bodyTop = currentBounds.y + currentOffset.y;
      const eyeCx = bodyLeft + metrics.petBox * 0.5;
      const eyeCy = bodyTop + metrics.petBox * 0.41;
      const dist = Math.round(Math.hypot(pt.x - eyeCx, pt.y - eyeCy));
      const inBody =
        pt.x >= bodyLeft &&
        pt.x <= bodyLeft + metrics.petBox &&
        pt.y >= bodyTop &&
        pt.y <= bodyTop + metrics.petBox + 24;
      const nearBody =
        inBody ||
        (pt.x >= bodyLeft - 72 &&
          pt.x <= bodyLeft + metrics.petBox + 72 &&
          pt.y >= bodyTop - 72 &&
          pt.y <= bodyTop + metrics.petBox + 88);

      if (moved && petReady) {
        const gx = Math.max(-1, Math.min(1, (pt.x - eyeCx) / 420));
        const gy = Math.max(-1, Math.min(1, (pt.y - eyeCy) / 340));
        const deltaThresh = dist < 1350 ? 0.012 : 0.05;
        if (Math.abs(gx - lastGazeX) > deltaThresh || Math.abs(gy - lastGazeY) > deltaThresh) {
          lastGazeX = gx;
          lastGazeY = gy;
          petWindow.webContents.send('pet:cursor-gaze', { gx, gy, dist });
        }
      }

      if (inputBusy) {
        offBodyMs = 0;
        if (windowIgnored) setWindowIgnore(false);
        nextDelay = 32;
      } else {
        const cursorActive = dist < 1350 && now - lastCursorMovedAt < 420;
        if (!inBody) {
          offBodyMs += windowIgnored ? nextDelay : 60;
          if (offBodyMs >= 120 && !windowIgnored) {
            setWindowIgnore(true);
          }
        } else {
          offBodyMs = 0;
        }
        if (cursorActive) nextDelay = 32;
        else if (nearBody || !windowIgnored) nextDelay = 60;
      }
    }
    pointerWatchTimer = setTimeout(stepWatchdog, nextDelay);
    pointerWatchTimer.unref?.();
  };
  pointerWatchTimer = setTimeout(stepWatchdog, 100);
  pointerWatchTimer.unref?.();
}

function createPetWindow() {
  const saved = settings.lastPosition;
  const origin =
    saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
      ? { x: Math.round(saved.x), y: Math.round(saved.y) }
      : defaultWindowOrigin();

  currentBounds = {
    x: origin.x,
    y: origin.y,
    width: metrics.width,
    height: metrics.height
  };
  lastRequestedBoundsKey = `${currentBounds.x},${currentBounds.y},${currentBounds.width},${currentBounds.height}`;

  petWindow = new BrowserWindow({
    x: currentBounds.x,
    y: currentBounds.y,
    width: currentBounds.width,
    height: currentBounds.height,
    useContentSize: true,
    enableLargerThanScreen: true,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: settings.alwaysOnTop,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-pet.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  if (settings.alwaysOnTop) {
    petWindow.setAlwaysOnTop(true, 'screen-saver');
  }
  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  petWindow.setIgnoreMouseEvents(true, { forward: true });
  windowIgnored = true;

  petWindow.loadFile(path.join(__dirname, '..', 'renderer', 'pet.html'));
  petWindow.once('ready-to-show', () => {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.showInactive();
      keepOffTaskbar(petWindow);
    }
  });
  petWindow.on('close', (evt) => {
    if (!isQuitting) {
      evt.preventDefault();
      petWindow.hide();
    }
  });
}

function handleControlCommand(body = {}) {
  const action = String(body.action || '');
  if (action === 'shutdown') {
    setTimeout(() => {
      isQuitting = true;
      app.quit();
    }, 40);
    return { ok: true, action: 'shutdown' };
  }
  if (action === 'show') {
    try {
      if (fs.existsSync(PAUSED_FILE)) fs.unlinkSync(PAUSED_FILE);
    } catch {
      // ignore
    }
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.showInactive();
      keepOffTaskbar(petWindow);
    }
    return { ok: true, visible: true };
  }
  if (action === 'hide') {
    hidePanel(false);
    hideContextMenu(false);
    if (petWindow && !petWindow.isDestroyed()) petWindow.hide();
    return { ok: true, visible: false };
  }
  if (action === 'panel') {
    if (body.toggle) togglePanel();
    else showPanel();
    return { ok: true, panel: isPanelVisible() };
  }
  if (action === 'play') {
    playManualPose(String(body.pose || 'done'), body.durationMs);
    return { ok: true, pose: body.pose || 'done' };
  }
  if (action === 'reset_position') {
    resetPetPosition();
    return { ok: true };
  }
  if (action === 'set_scale') {
    const s = Math.max(0.7, Math.min(1.6, Number(body.scale) || 1.0));
    updateSetting('scale', s);
    return { ok: true, scale: s };
  }
  if (action === 'toggle_zero_gravity') {
    updateSetting('zeroGravity', !settings.zeroGravity);
    return { ok: true, zeroGravity: settings.zeroGravity };
  }
  if (action === 'set_auto_launch') {
    const enabled = body.enabled !== undefined ? Boolean(body.enabled) : true;
    updateSetting('autoLaunchOnStartup', enabled);
    return { ok: true, autoLaunchOnStartup: settings.autoLaunchOnStartup !== false };
  }
  if (action === 'toggle_auto_launch') {
    const next = !(settings.autoLaunchOnStartup !== false);
    updateSetting('autoLaunchOnStartup', next);
    return { ok: true, autoLaunchOnStartup: settings.autoLaunchOnStartup !== false };
  }
  return { ok: false, error: 'unknown_action' };
}

function startEventBridgeServer() {
  ensureDataDirs();
  try {
    if (fs.existsSync(PAUSED_FILE)) fs.unlinkSync(PAUSED_FILE);
  } catch {
    // ignore
  }
  const token = crypto.randomBytes(18).toString('hex');

  server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      const snap = store.getSnapshot();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: true,
          pid: process.pid,
          visible: Boolean(petWindow && !petWindow.isDestroyed() && petWindow.isVisible()),
          panelVisible: isPanelVisible(),
          status: snap.statusText,
          counts: snap.counts,
          settings: {
            autoLaunchOnStartup: settings.autoLaunchOnStartup !== false,
            scale: settings.scale,
            zeroGravity: settings.zeroGravity,
            dragSpring: settings.dragSpring
          }
        })
      );
      return;
    }

    if (req.method === 'POST' && (req.url === '/event' || req.url === '/control')) {
      const headerToken = String(req.headers['x-agy-pet-token'] || '');
      if (headerToken !== token) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      const chunks = [];
      let total = 0;
      req.on('data', (c) => {
        total += c.length;
        if (total <= 256 * 1024) chunks.push(c);
      });
      req.on('end', () => {
        try {
          const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          if (req.url === '/event') {
            handleEffect(store.applyEvent(payload, { notify: true }));
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{"ok":true}');
          } else {
            const out = handleControlCommand(payload);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(out));
          }
        } catch {
          res.writeHead(400);
          res.end('{"ok":false}');
        }
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  const writeRuntime = () => {
    const addr = server.address();
    if (addr && typeof addr === 'object') {
      writeJsonAtomic(RUNTIME_FILE, {
        pid: process.pid,
        port: addr.port,
        token,
        pluginRoot: PLUGIN_ROOT,
        startedAt: Date.now()
      });
    }
  };

  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      server.listen(0, '127.0.0.1', writeRuntime);
    }
  });
  server.listen(DEFAULT_PORT, '127.0.0.1', writeRuntime);

  try {
    fsWatcher = fs.watch(DATA_DIR, (_evtType, filename) => {
      if (filename === path.basename(EVENTS_FILE)) {
        const effects = store.consumeEventsFile({ notify: true });
        for (const eff of effects) handleEffect(eff);
      }
    });
  } catch {
    // fallback polling handles it
  }

  pollTimer = setInterval(() => {
    const effects = store.consumeEventsFile({ notify: true });
    for (const eff of effects) handleEffect(eff);
    if (store.sweepStale()) broadcastSnapshot();
    syncTrayIcon(store.getSnapshot());
  }, 2500);
  pollTimer.unref?.();
}

function registerIpc() {
  ipcMain.on('pet:ready', (evt) => {
    petReady = true;
    const now = Date.now();
    const snapshot = store.getSnapshot(now);
    evt.sender.send('pet:init', {
      pack: activePack,
      settings,
      metrics,
      position: { x: currentBounds.x, y: currentBounds.y },
      displays: getDisplaysPayload(),
      snapshot,
      pose: resolveTargetPose(snapshot, now)
    });
    const report = formatStatusReport(snapshot);
    evt.sender.send('pet:bubble', {
      tone: report.tone,
      text: `已就绪 · ${report.text}`,
      ttlMs: 3800
    });
  });

  // Renderer rAF drives window position smoothly; deduplicate against lastRequestedBoundsKey!
  ipcMain.on('pet:set-bounds', (_evt, rect) => {
    if (!petWindow || petWindow.isDestroyed() || !rect) return;
    const x = Math.round(Number(rect.x));
    const y = Math.round(Number(rect.y));
    const width = Math.round(Number(rect.width) || metrics.width);
    const height = Math.round(Number(rect.height) || metrics.height);
    if (![x, y, width, height].every(Number.isFinite)) return;

    if (Number.isFinite(rect.offsetX)) currentOffset.x = Math.round(rect.offsetX);
    if (Number.isFinite(rect.offsetY)) currentOffset.y = Math.round(rect.offsetY);

    const key = `${x},${y},${width},${height}`;
    if (key === lastRequestedBoundsKey) return;
    lastRequestedBoundsKey = key;
    currentBounds = { x, y, width, height };
    petWindow.setContentBounds(currentBounds, false);
    if (panelOpenOrigin && isPanelVisible() && Math.hypot(x - panelOpenOrigin.x, y - panelOpenOrigin.y) > 24) {
      hidePanel(false);
    }
    scheduleSavePosition(x, y);
  });

  ipcMain.on('pet:set-interactive', (_evt, interactive) => {
    setWindowIgnore(!interactive);
  });

  ipcMain.on('pet:input-busy', (_evt, busy) => {
    inputBusy = Boolean(busy);
    if (inputBusy) {
      setWindowIgnore(false);
      // Fallback dismiss even when Windows foreground lock prevented popup from acquiring focus
      if (isPanelVisible()) hidePanel(true);
      if (isMenuVisible()) hideContextMenu(true);
    }
  });

  ipcMain.on('pet:click', () => {
    const now = Date.now();
    store.touchActivity(now);
    const snapshot = store.getSnapshot(now);
    const report = formatStatusReport(snapshot);
    setManualPose(report.pose, 2600);
    if (petWindow && !petWindow.isDestroyed() && petReady) {
      petWindow.webContents.send('pet:bubble', {
        tone: report.tone,
        text: report.text,
        ttlMs: 3600
      });
      if (!settings.dnd && settings.soundEnabled) {
        petWindow.webContents.send('pet:sound', 'pop');
      }
    }
    broadcastSnapshot();
  });

  ipcMain.on('pet:toggle-panel', () => togglePanel());
  ipcMain.on('pet:ack-badge', () => togglePanel());

  ipcMain.on('pet:context-menu', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    showContextMenu(screen.getCursorScreenPoint());
  });

  ipcMain.handle('menu:get-initial', () => buildMenuPayload());

  ipcMain.on('menu:close', () => {
    hideContextMenu(false);
  });

  ipcMain.on('menu:resize', (_evt, height) => {
    if (!menuWindow || menuWindow.isDestroyed() || menuClosing) return;
    const h = Number(height);
    if (!Number.isFinite(h) || h < 120) return;
    if (typeof menuWindow._revealMenu === 'function' && !menuWindow.isVisible()) {
      menuWindow._revealMenu(h);
    } else {
      positionMenuWindow(h);
    }
  });

  const MENU_SETTING_KEYS = new Set([
    'scale',
    'alwaysOnTop',
    'zeroGravity',
    'soundEnabled',
    'dnd',
    'dragSpring',
    'throwEnabled',
    'wanderEnabled',
    'notificationsEnabled',
    'autoLaunchOnStartup'
  ]);

  ipcMain.on('menu:action', (_evt, payload = {}) => {
    const type = String(payload?.type || '');
    if (type === 'toggle-panel') {
      hideContextMenu(false);
      togglePanel();
    } else if (type === 'mark-all-read') {
      store.markAllRead();
      broadcastSnapshot();
    } else if (type === 'play-pose') {
      playManualPose(String(payload.poseId || 'idle'));
    } else if (type === 'set-setting') {
      const key = String(payload.key || '');
      if (!MENU_SETTING_KEYS.has(key)) return;
      if (key === 'scale') {
        const s = Math.max(0.7, Math.min(1.6, Number(payload.value) || 1.0));
        updateSetting('scale', s);
      } else {
        updateSetting(key, Boolean(payload.value));
      }
    } else if (type === 'select-pack') {
      const id = String(payload.packId || '');
      if (packs.some((p) => p.id === id)) {
        updateSetting('activePackId', id);
      }
    } else if (type === 'open-packs-dir') {
      hideContextMenu(false);
      shell.openPath(USER_PACKS_DIR);
    } else if (type === 'reload-packs') {
      reloadPacks(true);
      pushPanelUpdate();
      pushMenuUpdate();
    } else if (type === 'simulate') {
      runSimulation(String(payload.kind || 'done'));
    } else if (type === 'clear-finished') {
      store.clearFinished();
      broadcastSnapshot();
    } else if (type === 'reset-position') {
      hideContextMenu(false);
      resetPetPosition();
    } else if (type === 'toggle-pet-visibility') {
      hideContextMenu(false);
      togglePetVisibility();
    } else if (type === 'quit-pet') {
      hideContextMenu(false);
      pauseAndQuitPet();
    }
  });

  ipcMain.handle('panel:get-initial', () => buildPanelPayload());

  ipcMain.on('panel:close', () => {
    hidePanel(false);
  });
  ipcMain.on('panel:mark-all-read', () => {
    store.markAllRead();
    broadcastSnapshot();
  });
  ipcMain.on('panel:mark-read', (_evt, id) => {
    store.markRead(String(id || ''));
    broadcastSnapshot();
  });
  ipcMain.on('panel:remove-session', (_evt, id) => {
    store.removeSession(String(id || ''));
    broadcastSnapshot();
  });
  ipcMain.on('panel:clear-finished', () => {
    store.clearFinished();
    broadcastSnapshot();
  });
  ipcMain.on('panel:open-workspace', (_evt, ws) => {
    if (typeof ws === 'string' && ws && fs.existsSync(ws)) shell.openPath(ws);
  });
  ipcMain.on('panel:open-packs-dir', () => shell.openPath(USER_PACKS_DIR));
  ipcMain.on('panel:simulate', (_evt, kind) => runSimulation(String(kind || 'done')));
  ipcMain.on('panel:play-action', (_evt, poseId) => playManualPose(String(poseId || 'idle')));
}

function cleanup() {
  clearPanelTimers();
  clearMenuTimers();
  clearManualPose();
  if (pointerWatchTimer) clearTimeout(pointerWatchTimer);
  if (pollTimer) clearInterval(pollTimer);
  if (fsWatcher) {
    try {
      fsWatcher.close();
    } catch {
      // ignore
    }
  }
  if (server) {
    try {
      server.close();
    } catch {
      // ignore
    }
  }
  try {
    if (fs.existsSync(RUNTIME_FILE)) {
      const rt = JSON.parse(fs.readFileSync(RUNTIME_FILE, 'utf8'));
      if (Number(rt.pid) === process.pid) fs.unlinkSync(RUNTIME_FILE);
    }
  } catch {
    // ignore
  }
}

app.on('second-instance', () => {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.showInactive();
    keepOffTaskbar(petWindow);
  }
});

app.whenReady().then(() => {
  store = new StateStore({
    staleMinutes: settings.staleMinutes,
    sleepAfterSeconds: settings.sleepAfterSeconds
  });
  reloadPacks(false);

  const snapshot = store.getSnapshot();
  currentTrayStatus = computeTrayStatus(snapshot);
  tray = new Tray(createTrayIcon(currentTrayStatus));
  tray.on('click', () => togglePanel());
  tray.on('double-click', () => {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.showInactive();
      keepOffTaskbar(petWindow);
    }
  });
  syncTrayIcon(snapshot);
  refreshTrayMenu(snapshot);

  registerIpc();
  createPetWindow();
  startEventBridgeServer();
  startPointerFallbackWatchdog();

  const pushDisplays = () => {
    if (petWindow && !petWindow.isDestroyed() && petReady) {
      petWindow.webContents.send('pet:displays', getDisplaysPayload());
    }
  };
  screen.on('display-metrics-changed', pushDisplays);
  screen.on('display-added', pushDisplays);
  screen.on('display-removed', pushDisplays);
});

app.on('before-quit', () => {
  isQuitting = true;
  cleanup();
});

app.on('window-all-closed', () => {
  if (isQuitting) app.quit();
});
