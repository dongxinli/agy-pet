/**
 * Native Antigravity Auxiliary-Pane UI Sidecar for Agy Pet.
 * Gives users a permanent clickable button & control drawer inside Antigravity
 * to launch, show, hide, quit, reposition, resize, toggle auto-launch, or trigger poses on Agy Pet.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Response, SidecarApp } from 'sidecar_sdk';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');

const {
  getDefaultDataDir,
  readAutoLaunchSetting,
  writeAutoLaunchSetting,
  readPauseState,
  writeSessionPause,
  resolveStartupPause,
  readRuntime,
  requestDaemon,
  ensurePetHealthy
} = require('../../app/core/lifecycle');

const DATA_DIR = getDefaultDataDir();
const LOGO_FILE = path.join(PLUGIN_ROOT, 'assets', 'logo.png');
const PANEL_STARTED_AT = Date.now();

const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };
const ALLOWED_POSES = new Set(['idle', 'spin', 'thinking', 'done', 'sleep', 'drag']);

let cachedAvatarDataUrl = '';
try {
  if (fs.existsSync(LOGO_FILE)) {
    cachedAvatarDataUrl = `data:image/png;base64,${fs.readFileSync(LOGO_FILE).toString('base64')}`;
  }
} catch {
  cachedAvatarDataUrl = '';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function ensurePetAwake() {
  return ensurePetHealthy({
    pluginRoot: PLUGIN_ROOT,
    dataDir: DATA_DIR,
    forceUnpause: true,
    ensureVisible: false,
    waitForReadyMs: 5500
  });
}

async function getStatusSnapshot() {
  const paused = Boolean(readPauseState(DATA_DIR));
  const autoLaunchOnStartup = readAutoLaunchSetting(DATA_DIR);
  const health = await requestDaemon(DATA_DIR, '/health', 'GET', null, 900);
  if (!health || !health.ok) {
    return {
      ok: true,
      running: false,
      visible: false,
      panelVisible: false,
      paused,
      pid: null,
      status: paused ? '本次会话已暂停退出，下次开启 Antigravity 将自动恢复' : '桌宠尚未运行，点击「打开桌宠」启动',
      counts: { total: 0, running: 0, waitingBg: 0, unreadDone: 0, unreadError: 0, stale: 0 },
      settings: { autoLaunchOnStartup, scale: 1, zeroGravity: false, dragSpring: true }
    };
  }
  const mergedSettings = {
    autoLaunchOnStartup,
    scale: 1,
    zeroGravity: false,
    dragSpring: true,
    ...(health.settings || {})
  };
  return {
    ok: true,
    running: true,
    visible: health.visible !== undefined ? Boolean(health.visible) : true,
    panelVisible: Boolean(health.panelVisible),
    paused,
    pid: health.pid || null,
    status: health.status || '运行中，空闲待命',
    counts: health.counts || { total: 0, running: 0, waitingBg: 0, unreadDone: 0, unreadError: 0, stale: 0 },
    settings: mergedSettings
  };
}

function parsePayload(raw) {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? raw : {};
}

async function handleControl(raw) {
  const body = parsePayload(raw);
  const action = String(body.action || '').trim();

  if (action === 'toggle') {
    const cur = await getStatusSnapshot();
    return handleControl({ action: cur.running && cur.visible ? 'hide' : 'show' });
  }
  if (action === 'show') {
    const wake = await ensurePetHealthy({
      pluginRoot: PLUGIN_ROOT,
      dataDir: DATA_DIR,
      forceUnpause: true,
      ensureVisible: true,
      waitForReadyMs: 5500
    });
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'show' });
    return { ok: true, message: wake.spawned ? '已启动并显示 Agy 桌宠' : '已显示 Agy 桌宠', snapshot: await getStatusSnapshot() };
  }
  if (action === 'hide') {
    const res = await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'hide' });
    return { ok: Boolean(res.ok), message: '已隐藏桌宠（保留托盘图标）', snapshot: await getStatusSnapshot() };
  }
  if (action === 'quit') {
    writeSessionPause(DATA_DIR);
    await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'shutdown' });
    await sleep(320);
    return { ok: true, message: '已暂停并退出桌宠', snapshot: await getStatusSnapshot() };
  }
  if (action === 'toggle_auto_launch' || action === 'set_auto_launch') {
    const cur = readAutoLaunchSetting(DATA_DIR);
    const next = action === 'set_auto_launch' && body.enabled !== undefined ? Boolean(body.enabled) : !cur;
    const saved = writeAutoLaunchSetting(DATA_DIR, next);
    if (readRuntime(DATA_DIR)) {
      await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'set_auto_launch', enabled: saved });
    }
    return {
      ok: true,
      message: saved ? '已开启：启动 Antigravity 时自动打开桌宠' : '已关闭：启动 Antigravity 时不自动打开桌宠',
      snapshot: await getStatusSnapshot()
    };
  }
  if (action === 'panel') {
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'panel', toggle: !wake.spawned });
    return { ok: true, message: '已切换悬浮项目看板', snapshot: await getStatusSnapshot() };
  }
  if (action === 'play') {
    const pose = ALLOWED_POSES.has(String(body.pose)) ? String(body.pose) : 'done';
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'show' });
    await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'play', pose });
    return { ok: true, message: '已触发姿态动作', snapshot: await getStatusSnapshot() };
  }
  if (action === 'reset_position') {
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'reset_position' });
    return { ok: true, message: '已归位到屏幕右下角', snapshot: await getStatusSnapshot() };
  }
  if (action === 'set_scale') {
    const scale = Math.max(0.75, Math.min(1.6, Number(body.scale) || 1));
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'set_scale', scale });
    return { ok: true, message: `已调整尺寸为 ${Math.round(scale * 100)}%`, snapshot: await getStatusSnapshot() };
  }
  if (action === 'toggle_zero_gravity') {
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'toggle_zero_gravity' });
    return { ok: true, message: '已切换抛飞重力模式', snapshot: await getStatusSnapshot() };
  }
  return { ok: false, error: 'unknown_action', snapshot: await getStatusSnapshot() };
}

function readStatic(filename) {
  return fs.readFileSync(path.join(__dirname, filename), 'utf8');
}

// Secondary startup safety net: if mcp-host did not launch the pet yet when Antigravity opened,
// ensure the desktop pet is running and visible when `autoLaunchOnStartup` is enabled.
if (process.env.AGY_PET_NO_AUTOWAKE !== '1') {
  const startupFallbackTimer = setTimeout(() => {
    const startup = resolveStartupPause(DATA_DIR, {
      processStartedAt: PANEL_STARTED_AT
    });
    if (startup.autoLaunch && !startup.paused) {
      void ensurePetHealthy({
        pluginRoot: PLUGIN_ROOT,
        dataDir: DATA_DIR,
        forceUnpause: false,
        ensureVisible: true,
        waitForReadyMs: 4500
      });
    }
  }, 2800);
  startupFallbackTimer.unref?.();
}

const app = new SidecarApp();

app.page('/', () => new Response(readStatic('index.html'), {
  contentType: 'text/html; charset=utf-8',
  headers: NO_STORE
}));
app.page('/styles.css', () => new Response(readStatic('styles.css'), {
  contentType: 'text/css; charset=utf-8',
  headers: NO_STORE
}));
app.page('/app.js', () => new Response(readStatic('app.js'), {
  contentType: 'application/javascript; charset=utf-8',
  headers: NO_STORE
}));

app.api('/api/meta', () => ({
  ok: true,
  name: 'Agy Pet 桌面宠物',
  version: '1.0.0',
  avatar: cachedAvatarDataUrl
}), 'GET');

app.api('/api/status', async () => getStatusSnapshot(), 'GET');
app.api('/api/control', async (data) => handleControl(data), 'POST');

app.run();
