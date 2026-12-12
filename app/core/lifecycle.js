'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const LEASE_FRESH_MS = 25000;
const DEFAULT_SPAWN_COOLDOWN_MS = 6500;

function getDefaultDataDir() {
  return (
    (process.env.AGY_PET_DATA_DIR && String(process.env.AGY_PET_DATA_DIR).trim()) ||
    path.join(os.homedir(), '.agy-pet')
  );
}

function getPaths(dataDir = getDefaultDataDir()) {
  return {
    dataDir,
    runtimeFile: path.join(dataDir, 'runtime.json'),
    pausedFile: path.join(dataDir, 'paused.flag'),
    settingsFile: path.join(dataDir, 'settings.json'),
    leasesDir: path.join(dataDir, 'host-leases'),
    launchAttemptFile: path.join(dataDir, 'launch-attempt.json')
  };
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

function getElectronBinary(pluginRoot) {
  const exeName = process.platform === 'win32' ? 'electron.exe' : 'electron';
  const candidate = path.join(pluginRoot, 'node_modules', 'electron', 'dist', exeName);
  return fs.existsSync(candidate) ? candidate : '';
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
  }
}

function readAutoLaunchSetting(dataDir = getDefaultDataDir()) {
  const { settingsFile } = getPaths(dataDir);
  const saved = readJsonSafe(settingsFile, {});
  if (saved && typeof saved === 'object' && saved.autoLaunchOnStartup === false) {
    return false;
  }
  return true;
}

function writeAutoLaunchSetting(dataDir = getDefaultDataDir(), enabled = true) {
  const { settingsFile } = getPaths(dataDir);
  const saved = readJsonSafe(settingsFile, {});
  const next = {
    ...(saved && typeof saved === 'object' ? saved : {}),
    autoLaunchOnStartup: Boolean(enabled)
  };
  writeJsonAtomic(settingsFile, next);
  return next.autoLaunchOnStartup;
}

function pruneAndListLiveLeases(dataDir = getDefaultDataDir(), opts = {}) {
  const { leasesDir } = getPaths(dataDir);
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const maxAgeMs = Number.isFinite(opts.maxAgeMs) ? opts.maxAgeMs : LEASE_FRESH_MS;
  const isLivePidFn = typeof opts.isLivePidFn === 'function' ? opts.isLivePidFn : isLivePid;

  if (!fs.existsSync(leasesDir)) return [];
  const live = [];
  for (const file of fs.readdirSync(leasesDir)) {
    if (!file.endsWith('.json')) continue;
    const full = path.join(leasesDir, file);
    try {
      const data = JSON.parse(fs.readFileSync(full, 'utf8'));
      const pid = Number(data?.pid);
      const ppid = Number(data?.ppid) || 0;
      const updatedAt = Number(data?.updatedAt) || 0;
      const startedAt = Number(data?.startedAt) || updatedAt;
      const fresh = maxAgeMs <= 0 || (updatedAt > 0 && now - updatedAt <= maxAgeMs);
      if (isLivePidFn(pid) && fresh) {
        live.push({ pid, ppid, startedAt, updatedAt, file: full });
      } else {
        fs.unlinkSync(full);
      }
    } catch {
      try {
        fs.unlinkSync(full);
      } catch {
        // ignore
      }
    }
  }
  return live;
}

function writeHostLease(dataDir = getDefaultDataDir(), opts = {}) {
  const { leasesDir } = getPaths(dataDir);
  const pid = Number(opts.pid || process.pid);
  const ppid = Number(opts.ppid ?? (process.ppid || 0));
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const startedAt = Number.isFinite(opts.startedAt) ? opts.startedAt : now;
  const leaseFile = path.join(leasesDir, `mcp-${pid}.json`);
  try {
    fs.mkdirSync(leasesDir, { recursive: true });
    fs.writeFileSync(
      leaseFile,
      JSON.stringify({ pid, ppid, startedAt, updatedAt: now }),
      'utf8'
    );
  } catch {
    // ignore
  }
  if (opts.prune !== false) {
    try {
      pruneAndListLiveLeases(dataDir, { now, isLivePidFn: opts.isLivePidFn });
    } catch {
      // ignore
    }
  }
  return leaseFile;
}

function removeHostLeaseAndCountRemaining(dataDir = getDefaultDataDir(), pid = process.pid, opts = {}) {
  const { leasesDir } = getPaths(dataDir);
  const leaseFile = path.join(leasesDir, `mcp-${Number(pid)}.json`);
  try {
    if (fs.existsSync(leaseFile)) fs.unlinkSync(leaseFile);
  } catch {
    // ignore
  }
  try {
    return pruneAndListLiveLeases(dataDir, opts).length;
  } catch {
    return 0;
  }
}

function readPauseState(dataDir = getDefaultDataDir()) {
  const { pausedFile } = getPaths(dataDir);
  try {
    if (!fs.existsSync(pausedFile)) return null;
    const raw = fs.readFileSync(pausedFile, 'utf8').trim();
    if (!raw) {
      return { pausedAt: 0, hostPids: [], parentPids: [], legacy: true };
    }
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw);
      const hostPids = Array.isArray(parsed.hostPids)
        ? parsed.hostPids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
        : [];
      const parentPids = Array.isArray(parsed.parentPids)
        ? parsed.parentPids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
        : [];
      return {
        pausedAt: Number(parsed.pausedAt) || 0,
        hostPids,
        parentPids,
        legacy: false
      };
    }
    return {
      pausedAt: Number(raw) || 0,
      hostPids: [],
      parentPids: [],
      legacy: true
    };
  } catch {
    return { pausedAt: 0, hostPids: [], parentPids: [], legacy: true };
  }
}

function writeSessionPause(dataDir = getDefaultDataDir(), opts = {}) {
  const { pausedFile } = getPaths(dataDir);
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const liveLeases = pruneAndListLiveLeases(dataDir, {
    now,
    isLivePidFn: opts.isLivePidFn
  });
  const hostPids = Array.from(new Set(liveLeases.map((l) => l.pid)));
  const parentPids = Array.from(new Set(liveLeases.map((l) => l.ppid).filter((p) => p > 0)));
  const payload = {
    pausedAt: now,
    hostPids,
    parentPids
  };
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(pausedFile, JSON.stringify(payload), 'utf8');
  } catch {
    // ignore
  }
  return payload;
}

function clearPauseFlag(dataDir = getDefaultDataDir()) {
  const { pausedFile } = getPaths(dataDir);
  try {
    if (fs.existsSync(pausedFile)) {
      fs.unlinkSync(pausedFile);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

/**
 * Evaluate `paused.flag` once at Antigravity startup.
 * - If `autoLaunchOnStartup` is disabled, keep any existing pause flag and do not auto-launch.
 * - If `autoLaunchOnStartup` is enabled, clear stale pause flags left over from an earlier
 *   Antigravity session, while strictly honoring a pause triggered within the current session.
 */
function resolveStartupPause(dataDir = getDefaultDataDir(), opts = {}) {
  const autoLaunch = readAutoLaunchSetting(dataDir);
  const pause = readPauseState(dataDir);
  if (!autoLaunch) {
    return { autoLaunch: false, clearedStalePause: false, paused: Boolean(pause) };
  }
  if (!pause) {
    return { autoLaunch: true, clearedStalePause: false, paused: false };
  }

  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const processStartedAt = Number.isFinite(opts.processStartedAt) ? opts.processStartedAt : now;
  const currentHostPid = Number(opts.currentHostPid) || 0;
  const currentParentPid = Number(opts.currentParentPid) || 0;
  const isLivePidFn = typeof opts.isLivePidFn === 'function' ? opts.isLivePidFn : isLivePid;

  const liveLeases = pruneAndListLiveLeases(dataDir, { now, isLivePidFn });
  const otherLiveLeases = liveLeases.filter((l) => l.pid !== currentHostPid);

  const pausedAfterProcessStart = pause.pausedAt > 0 && pause.pausedAt >= processStartedAt;
  const hasActivePausedHost =
    pause.hostPids.length > 0 &&
    otherLiveLeases.some((l) => pause.hostPids.includes(l.pid));
  const sameActiveParent =
    currentParentPid > 0 &&
    pause.parentPids.includes(currentParentPid) &&
    (pausedAfterProcessStart || otherLiveLeases.some((l) => l.ppid === currentParentPid));

  if (pausedAfterProcessStart || hasActivePausedHost || sameActiveParent) {
    return { autoLaunch: true, clearedStalePause: false, paused: true };
  }

  const cleared = clearPauseFlag(dataDir);
  return { autoLaunch: true, clearedStalePause: cleared, paused: false };
}

function readRuntime(dataDir = getDefaultDataDir(), isLivePidFn = isLivePid) {
  const { runtimeFile } = getPaths(dataDir);
  try {
    if (!fs.existsSync(runtimeFile)) return null;
    const rt = JSON.parse(fs.readFileSync(runtimeFile, 'utf8'));
    if (rt && rt.port && isLivePidFn(rt.pid)) return rt;
    return null;
  } catch {
    return null;
  }
}

function removeRuntimeIfMatches(dataDir = getDefaultDataDir(), expectedPid = null) {
  const { runtimeFile } = getPaths(dataDir);
  try {
    if (!fs.existsSync(runtimeFile)) return false;
    if (expectedPid !== null && expectedPid !== undefined) {
      const rt = JSON.parse(fs.readFileSync(runtimeFile, 'utf8'));
      if (Number(rt?.pid) !== Number(expectedPid)) return false;
    }
    fs.unlinkSync(runtimeFile);
    return true;
  } catch {
    try {
      if (fs.existsSync(runtimeFile)) fs.unlinkSync(runtimeFile);
      return true;
    } catch {
      return false;
    }
  }
}

function readRecentLaunchAttempt(dataDir = getDefaultDataDir(), opts = {}) {
  const { launchAttemptFile } = getPaths(dataDir);
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const cooldownMs = Number.isFinite(opts.cooldownMs) ? opts.cooldownMs : DEFAULT_SPAWN_COOLDOWN_MS;
  const data = readJsonSafe(launchAttemptFile, null);
  if (!data || !Number.isFinite(Number(data.at))) return null;
  const age = now - Number(data.at);
  if (age >= 0 && age < cooldownMs) return data;
  return null;
}

function recordLaunchAttempt(dataDir = getDefaultDataDir(), now = Date.now()) {
  const { launchAttemptFile } = getPaths(dataDir);
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(launchAttemptFile, JSON.stringify({ pid: process.pid, at: now }), 'utf8');
  } catch {
    // ignore
  }
}

function requestDaemon(
  dataDir = getDefaultDataDir(),
  pathname = '/health',
  method = 'GET',
  bodyObj = null,
  timeoutMs = 1200,
  isLivePidFn = isLivePid
) {
  return new Promise((resolve) => {
    const rt = readRuntime(dataDir, isLivePidFn);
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

function spawnElectronPet(pluginRoot, dataDir) {
  const electronBin = getElectronBinary(pluginRoot);
  if (!electronBin) return { ok: false, error: 'electron_missing' };
  try {
    const cleanEnv = { ...process.env };
    delete cleanEnv.ELECTRON_RUN_AS_NODE;
    if (dataDir) cleanEnv.AGY_PET_DATA_DIR = dataDir;
    const child = spawn(electronBin, [pluginRoot], {
      cwd: pluginRoot,
      env: cleanEnv,
      detached: true,
      windowsHide: true,
      stdio: 'ignore'
    });
    child.unref();
    return { ok: true, pid: child.pid || null };
  } catch (err) {
    return { ok: false, error: err?.message || 'spawn_failed' };
  }
}

/**
 * Verify that the pet daemon is genuinely reachable over HTTP `/health` (protecting against
 * Windows PID reuse leaving stale `runtime.json` behind), auto-spawn Electron if needed,
 * and optionally ensure the desktop pet window is visible.
 */
async function ensurePetHealthy(opts = {}) {
  const pluginRoot = opts.pluginRoot;
  const dataDir = opts.dataDir || getDefaultDataDir();
  const forceUnpause = Boolean(opts.forceUnpause);
  const ensureVisible = Boolean(opts.ensureVisible);
  const waitForReadyMs = Number.isFinite(opts.waitForReadyMs) ? opts.waitForReadyMs : 0;
  const cooldownMs = Number.isFinite(opts.cooldownMs) ? opts.cooldownMs : DEFAULT_SPAWN_COOLDOWN_MS;
  const healthTimeoutMs = Number.isFinite(opts.healthTimeoutMs) ? opts.healthTimeoutMs : 900;
  const nowFn = typeof opts.nowFn === 'function' ? opts.nowFn : Date.now;
  const isLivePidFn = typeof opts.isLivePidFn === 'function' ? opts.isLivePidFn : isLivePid;
  const requestFn =
    typeof opts.requestFn === 'function'
      ? opts.requestFn
      : (pathname, method, body, timeout) =>
          requestDaemon(dataDir, pathname, method, body, timeout, isLivePidFn);
  const spawnFn =
    typeof opts.spawnFn === 'function'
      ? opts.spawnFn
      : () => spawnElectronPet(pluginRoot, dataDir);

  if (forceUnpause) {
    clearPauseFlag(dataDir);
  } else if (readPauseState(dataDir)) {
    return { ok: false, skipped: 'paused' };
  }

  const rt = readRuntime(dataDir, isLivePidFn);
  if (rt) {
    const health = await requestFn('/health', 'GET', null, healthTimeoutMs);
    if (health && health.ok) {
      if (ensureVisible && health.visible === false) {
        await requestFn('/control', 'POST', { action: 'show' }, healthTimeoutMs);
      }
      return { ok: true, spawned: false, ready: true, health };
    }
    // `runtime.json` points to an unreachable process (e.g. Windows recycled PID).
    const recent = readRecentLaunchAttempt(dataDir, { now: nowFn(), cooldownMs });
    if (recent && !forceUnpause) {
      return { ok: false, starting: true, spawned: false };
    }
    removeRuntimeIfMatches(dataDir, rt.pid);
  }

  const recent = readRecentLaunchAttempt(dataDir, { now: nowFn(), cooldownMs });
  if (recent) {
    if (waitForReadyMs > 0) {
      const deadline = nowFn() + waitForReadyMs;
      while (nowFn() < deadline) {
        await sleep(200);
        const health = await requestFn('/health', 'GET', null, 500);
        if (health && health.ok) {
          if (ensureVisible && health.visible === false) {
            await requestFn('/control', 'POST', { action: 'show' }, healthTimeoutMs);
          }
          return { ok: true, spawned: false, ready: true, health };
        }
      }
      return { ok: false, error: 'launch_timeout', starting: true };
    }
    return { ok: true, spawned: false, starting: true };
  }

  recordLaunchAttempt(dataDir, nowFn());
  const spawned = spawnFn();
  if (!spawned || !spawned.ok) {
    return { ok: false, error: spawned?.error || 'spawn_failed', spawned: false };
  }

  if (waitForReadyMs > 0) {
    const deadline = nowFn() + waitForReadyMs;
    while (nowFn() < deadline) {
      await sleep(200);
      const health = await requestFn('/health', 'GET', null, 500);
      if (health && health.ok) {
        if (ensureVisible && health.visible === false) {
          await requestFn('/control', 'POST', { action: 'show' }, healthTimeoutMs);
        }
        return { ok: true, spawned: true, ready: true, health };
      }
    }
    return { ok: false, error: 'launch_timeout', spawned: true, starting: true };
  }

  return { ok: true, spawned: true, ready: false };
}

module.exports = {
  LEASE_FRESH_MS,
  DEFAULT_SPAWN_COOLDOWN_MS,
  getDefaultDataDir,
  getPaths,
  isLivePid,
  getElectronBinary,
  readAutoLaunchSetting,
  writeAutoLaunchSetting,
  pruneAndListLiveLeases,
  writeHostLease,
  removeHostLeaseAndCountRemaining,
  readPauseState,
  writeSessionPause,
  clearPauseFlag,
  resolveStartupPause,
  readRuntime,
  removeRuntimeIfMatches,
  readRecentLaunchAttempt,
  recordLaunchAttempt,
  requestDaemon,
  spawnElectronPet,
  ensurePetHealthy
};
