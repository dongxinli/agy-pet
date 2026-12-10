/**
 * Native Antigravity Auxiliary-Pane UI Sidecar for Agy Pet.
 * Gives users a permanent clickable button & control drawer inside Antigravity
 * to launch, show, hide, quit, reposition, resize, or trigger poses on Agy Pet.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Response, SidecarApp } from 'sidecar_sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');
const DATA_DIR =
  (process.env.AGY_PET_DATA_DIR && String(process.env.AGY_PET_DATA_DIR).trim()) ||
  path.join(os.homedir(), '.agy-pet');
const RUNTIME_FILE = path.join(DATA_DIR, 'runtime.json');
const PAUSED_FILE = path.join(DATA_DIR, 'paused.flag');
const LOGO_FILE = path.join(PLUGIN_ROOT, 'assets', 'logo.png');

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

function isLivePid(pid) {
  const num = Number(pid);
  if (!Number.isInteger(num) || num <= 0) return false;
  try {
    process.kill(num, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function readRuntime() {
  try {
    if (!fs.existsSync(RUNTIME_FILE)) return null;
    const rt = JSON.parse(fs.readFileSync(RUNTIME_FILE, 'utf8'));
    if (rt && rt.port && isLivePid(rt.pid)) return rt;
    return null;
  } catch {
    return null;
  }
}

function getElectronBinary() {
  const exeName = process.platform === 'win32' ? 'electron.exe' : 'electron';
  const candidate = path.join(PLUGIN_ROOT, 'node_modules', 'electron', 'dist', exeName);
  return fs.existsSync(candidate) ? candidate : '';
}

function requestDaemon(pathname, method = 'GET', bodyObj = null, timeoutMs = 1400) {
  return new Promise((resolve) => {
    const rt = readRuntime();
    if (!rt) {
      resolve({ ok: false, error: 'pet_not_running' });
      return;
    }
    const bodyStr = bodyObj ? JSON.stringify(bodyObj) : '';
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: Number(rt.port),
        path: pathname,
        method,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(bodyStr),
          'X-Agy-Pet-Token': String(rt.token || '')
        },
        timeout: timeoutMs
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            resolve({ ok: res.statusCode === 200 });
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'timeout' });
    });
    req.on('error', (err) => resolve({ ok: false, error: err.message }));
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function ensurePetAwake() {
  if (fs.existsSync(PAUSED_FILE)) {
    try {
      fs.unlinkSync(PAUSED_FILE);
    } catch {
      // ignore
    }
  }
  if (!readRuntime()) {
    const electronBin = getElectronBinary();
    if (!electronBin) {
      return { ok: false, error: 'electron_missing' };
    }
    const cleanEnv = { ...process.env };
    delete cleanEnv.ELECTRON_RUN_AS_NODE;
    const child = spawn(electronBin, [PLUGIN_ROOT], {
      cwd: PLUGIN_ROOT,
      env: cleanEnv,
      detached: true,
      windowsHide: true,
      stdio: 'ignore'
    });
    child.unref();

    const deadline = Date.now() + 5500;
    while (Date.now() < deadline) {
      await sleep(200);
      const health = await requestDaemon('/health', 'GET', null, 500);
      if (health && health.ok) return { ok: true, spawned: true };
    }
    return { ok: false, error: 'launch_timeout' };
  }
  return { ok: true, spawned: false };
}

async function getStatusSnapshot() {
  const paused = fs.existsSync(PAUSED_FILE);
  const health = await requestDaemon('/health', 'GET', null, 900);
  if (!health || !health.ok) {
    return {
      ok: true,
      running: false,
      visible: false,
      panelVisible: false,
      paused,
      pid: null,
      status: paused ? '已暂停退出，点击「打开桌宠」重新启动' : '桌宠尚未运行，点击「打开桌宠」启动',
      counts: { total: 0, running: 0, waitingBg: 0, unreadDone: 0, unreadError: 0, stale: 0 },
      settings: { scale: 1, zeroGravity: false, dragSpring: true }
    };
  }
  return {
    ok: true,
    running: true,
    visible: health.visible !== undefined ? Boolean(health.visible) : true,
    panelVisible: Boolean(health.panelVisible),
    paused,
    pid: health.pid || null,
    status: health.status || '运行中，空闲待命',
    counts: health.counts || { total: 0, running: 0, waitingBg: 0, unreadDone: 0, unreadError: 0, stale: 0 },
    settings: health.settings || { scale: 1, zeroGravity: false, dragSpring: true }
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
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon('/control', 'POST', { action: 'show' });
    return { ok: true, message: wake.spawned ? '已启动并显示 Agy 桌宠' : '已显示 Agy 桌宠', snapshot: await getStatusSnapshot() };
  }
  if (action === 'hide') {
    const res = await requestDaemon('/control', 'POST', { action: 'hide' });
    return { ok: Boolean(res.ok), message: '已隐藏桌宠（保留托盘图标）', snapshot: await getStatusSnapshot() };
  }
  if (action === 'quit') {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(PAUSED_FILE, String(Date.now()), 'utf8');
    } catch {
      // ignore
    }
    await requestDaemon('/control', 'POST', { action: 'shutdown' });
    await sleep(320);
    return { ok: true, message: '已暂停并退出桌宠', snapshot: await getStatusSnapshot() };
  }
  if (action === 'panel') {
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon('/control', 'POST', { action: 'panel', toggle: !wake.spawned });
    return { ok: true, message: '已切换悬浮项目看板', snapshot: await getStatusSnapshot() };
  }
  if (action === 'play') {
    const pose = ALLOWED_POSES.has(String(body.pose)) ? String(body.pose) : 'done';
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon('/control', 'POST', { action: 'show' });
    await requestDaemon('/control', 'POST', { action: 'play', pose });
    return { ok: true, message: '已触发姿态动作', snapshot: await getStatusSnapshot() };
  }
  if (action === 'reset_position') {
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon('/control', 'POST', { action: 'reset_position' });
    return { ok: true, message: '已归位到屏幕右下角', snapshot: await getStatusSnapshot() };
  }
  if (action === 'set_scale') {
    const scale = Math.max(0.75, Math.min(1.6, Number(body.scale) || 1));
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon('/control', 'POST', { action: 'set_scale', scale });
    return { ok: true, message: `已调整尺寸为 ${Math.round(scale * 100)}%`, snapshot: await getStatusSnapshot() };
  }
  if (action === 'toggle_zero_gravity') {
    const wake = await ensurePetAwake();
    if (!wake.ok) {
      return { ok: false, error: wake.error, snapshot: await getStatusSnapshot() };
    }
    await requestDaemon('/control', 'POST', { action: 'toggle_zero_gravity' });
    return { ok: true, message: '已切换抛飞重力模式', snapshot: await getStatusSnapshot() };
  }
  return { ok: false, error: 'unknown_action', snapshot: await getStatusSnapshot() };
}

function readStatic(filename) {
  return fs.readFileSync(path.join(__dirname, filename), 'utf8');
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
