import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const lifecycle = require('../app/core/lifecycle');

function makeTempDir(prefix = 'agy-pet-autolaunch-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('autoLaunchOnStartup defaults to true and persists without clobbering other settings', () => {
  const dir = makeTempDir();
  try {
    assert.equal(lifecycle.readAutoLaunchSetting(dir), true);

    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({ scale: 1.2, zeroGravity: true }),
      'utf8'
    );
    assert.equal(lifecycle.readAutoLaunchSetting(dir), true);

    assert.equal(lifecycle.writeAutoLaunchSetting(dir, false), false);
    assert.equal(lifecycle.readAutoLaunchSetting(dir), false);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
    assert.equal(saved.scale, 1.2);
    assert.equal(saved.zeroGravity, true);
    assert.equal(saved.autoLaunchOnStartup, false);

    assert.equal(lifecycle.writeAutoLaunchSetting(dir, true), true);
    assert.equal(lifecycle.readAutoLaunchSetting(dir), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveStartupPause clears stale pause from previous Antigravity session while honoring in-session pause', () => {
  const dir = makeTempDir();
  try {
    const t0 = 1_700_000_000_000;

    // 1. Legacy plain-timestamp paused.flag is cleared on new Antigravity startup
    fs.writeFileSync(path.join(dir, 'paused.flag'), String(t0 - 60_000), 'utf8');
    const legacyRes = lifecycle.resolveStartupPause(dir, {
      currentHostPid: 2001,
      currentParentPid: 2000,
      processStartedAt: t0,
      now: t0 + 100,
      isLivePidFn: (pid) => pid === 2001 || pid === 2000
    });
    assert.equal(legacyRes.autoLaunch, true);
    assert.equal(legacyRes.clearedStalePause, true);
    assert.equal(legacyRes.paused, false);
    assert.equal(lifecycle.readPauseState(dir), null);

    // 2. Pause triggered in session A (host 1001, parent 1000) is honored while session A is still alive
    lifecycle.writeHostLease(dir, {
      pid: 1001,
      ppid: 1000,
      startedAt: t0,
      now: t0 + 1000,
      isLivePidFn: (pid) => pid === 1001
    });
    lifecycle.writeSessionPause(dir, {
      now: t0 + 2000,
      isLivePidFn: (pid) => pid === 1001
    });
    // E.g. panel sidecar restarted within the same session A
    const sameSessionRes = lifecycle.resolveStartupPause(dir, {
      currentHostPid: 0,
      currentParentPid: 1000,
      processStartedAt: t0 + 5000,
      now: t0 + 6000,
      isLivePidFn: (pid) => pid === 1001 || pid === 1000
    });
    assert.equal(sameSessionRes.clearedStalePause, false);
    assert.equal(sameSessionRes.paused, true);
    assert.ok(lifecycle.readPauseState(dir));

    // 3. After session A closes and a fresh Antigravity session B starts (even if old PID 1001 is recycled
    //    to an unrelated OS process whose lease is stale!), stale pause is cleared automatically
    const freshSessionRes = lifecycle.resolveStartupPause(dir, {
      currentHostPid: 3001,
      currentParentPid: 3000,
      processStartedAt: t0 + 60_000,
      now: t0 + 60_500,
      isLivePidFn: (pid) => pid === 1001 || pid === 3001 || pid === 3000
    });
    assert.equal(freshSessionRes.clearedStalePause, true);
    assert.equal(freshSessionRes.paused, false);
    assert.equal(lifecycle.readPauseState(dir), null);

    // 4. Pause triggered AFTER panel started (e.g., user clicked quit during 2.8s fallback delay) is honored
    lifecycle.writeSessionPause(dir, {
      now: t0 + 62_000,
      isLivePidFn: () => false
    });
    const postStartPauseRes = lifecycle.resolveStartupPause(dir, {
      currentHostPid: 0,
      currentParentPid: 0,
      processStartedAt: t0 + 60_000,
      now: t0 + 62_800,
      isLivePidFn: () => false
    });
    assert.equal(postStartPauseRes.clearedStalePause, false);
    assert.equal(postStartPauseRes.paused, true);

    // 5. When autoLaunchOnStartup is disabled, startup never clears paused.flag
    lifecycle.writeAutoLaunchSetting(dir, false);
    const disabledRes = lifecycle.resolveStartupPause(dir, {
      currentHostPid: 4001,
      currentParentPid: 4000,
      processStartedAt: t0 + 120_000,
      now: t0 + 120_500,
      isLivePidFn: (pid) => pid === 4001
    });
    assert.equal(disabledRes.autoLaunch, false);
    assert.equal(disabledRes.clearedStalePause, false);
    assert.equal(disabledRes.paused, true);
    assert.ok(lifecycle.readPauseState(dir));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ensurePetHealthy recovers from stale recycled-PID runtime.json, respects cooldown, and shows hidden pet on startup', async () => {
  const dir = makeTempDir();
  try {
    let now = 1_700_000_000_000;
    const runtimeFile = path.join(dir, 'runtime.json');

    // 1. Stale runtime.json whose PID is recycled by Windows (isLivePid=true, but /health ECONNREFUSED)
    fs.writeFileSync(
      runtimeFile,
      JSON.stringify({ pid: 9999, port: 47340, token: 'stale' }),
      'utf8'
    );
    let spawnCount = 0;
    const recovered = await lifecycle.ensurePetHealthy({
      pluginRoot: ROOT,
      dataDir: dir,
      forceUnpause: false,
      ensureVisible: true,
      nowFn: () => now,
      isLivePidFn: (pid) => pid === 9999,
      requestFn: async () => ({ ok: false, error: 'connect ECONNREFUSED 127.0.0.1:47340' }),
      spawnFn: () => {
        spawnCount += 1;
        return { ok: true, pid: 12345 };
      }
    });
    assert.equal(recovered.ok, true);
    assert.equal(recovered.spawned, true);
    assert.equal(spawnCount, 1);
    assert.equal(fs.existsSync(runtimeFile), false);

    // 2. Immediate second call within launch cooldown must NOT spawn a duplicate Electron process
    now += 1500;
    const throttled = await lifecycle.ensurePetHealthy({
      pluginRoot: ROOT,
      dataDir: dir,
      forceUnpause: false,
      ensureVisible: true,
      nowFn: () => now,
      isLivePidFn: () => false,
      requestFn: async () => ({ ok: false, error: 'pet_not_running' }),
      spawnFn: () => {
        spawnCount += 1;
        return { ok: true, pid: 12346 };
      }
    });
    assert.equal(throttled.spawned, false);
    assert.equal(throttled.starting, true);
    assert.equal(spawnCount, 1);

    // 3. Running but hidden pet is shown when ensureVisible=true, and left hidden when ensureVisible=false
    fs.writeFileSync(
      runtimeFile,
      JSON.stringify({ pid: 12345, port: 47340, token: 'live' }),
      'utf8'
    );
    const controlCalls = [];
    const hiddenCheck = await lifecycle.ensurePetHealthy({
      pluginRoot: ROOT,
      dataDir: dir,
      ensureVisible: false,
      nowFn: () => now + 10_000,
      isLivePidFn: (pid) => pid === 12345,
      requestFn: async (pathname, method, body) => {
        if (pathname === '/health') return { ok: true, pid: 12345, visible: false };
        controlCalls.push({ pathname, method, body });
        return { ok: true };
      },
      spawnFn: () => {
        spawnCount += 1;
        return { ok: true, pid: 99999 };
      }
    });
    assert.equal(hiddenCheck.ok, true);
    assert.equal(hiddenCheck.spawned, false);
    assert.equal(controlCalls.length, 0);

    const startupShow = await lifecycle.ensurePetHealthy({
      pluginRoot: ROOT,
      dataDir: dir,
      ensureVisible: true,
      nowFn: () => now + 10_000,
      isLivePidFn: (pid) => pid === 12345,
      requestFn: async (pathname, method, body) => {
        if (pathname === '/health') return { ok: true, pid: 12345, visible: false };
        controlCalls.push({ pathname, method, body });
        return { ok: true };
      },
      spawnFn: () => {
        spawnCount += 1;
        return { ok: true, pid: 99999 };
      }
    });
    assert.equal(startupShow.ok, true);
    assert.equal(startupShow.spawned, false);
    assert.equal(controlCalls.length, 1);
    assert.deepEqual(controlCalls[0], { pathname: '/control', method: 'POST', body: { action: 'show' } });
    assert.equal(spawnCount, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pruneAndListLiveLeases cleans up dead and stale host-lease files', () => {
  const dir = makeTempDir();
  try {
    const now = 1_700_000_100_000;
    const leasesDir = path.join(dir, 'host-leases');
    fs.mkdirSync(leasesDir, { recursive: true });
    fs.writeFileSync(path.join(leasesDir, 'mcp-111.json'), JSON.stringify({ pid: 111, ppid: 10, updatedAt: now - 1000 }));
    fs.writeFileSync(path.join(leasesDir, 'mcp-222.json'), JSON.stringify({ pid: 222, ppid: 20, updatedAt: now - 1000 }));
    fs.writeFileSync(path.join(leasesDir, 'mcp-333.json'), JSON.stringify({ pid: 333, ppid: 30, updatedAt: now - 90_000 }));
    fs.writeFileSync(path.join(leasesDir, 'mcp-bad.json'), '{broken');

    // PID 111 is alive & fresh; PID 222 is dead; PID 333 is recycled/alive but lease is stale (>25s)
    const live = lifecycle.pruneAndListLiveLeases(dir, {
      now,
      isLivePidFn: (pid) => pid === 111 || pid === 333
    });
    assert.equal(live.length, 1);
    assert.equal(live[0].pid, 111);
    assert.deepEqual(fs.readdirSync(leasesDir), ['mcp-111.json']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('hook-bridge cleans stale recycled-PID runtime.json on ECONNREFUSED without blocking hooks', async () => {
  const dir = makeTempDir();
  try {
    // Grab an unused local port deterministically
    const probe = http.createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const deadPort = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));

    const runtimeFile = path.join(dir, 'runtime.json');
    // Use current process PID so isLivePid(rt.pid) returns true, simulating Windows PID reuse!
    fs.writeFileSync(
      runtimeFile,
      JSON.stringify({ pid: process.pid, port: deadPort, token: 'stale' }),
      'utf8'
    );

    const bridge = path.join(ROOT, 'sidecars', 'hook-bridge.mjs');
    const res = spawnSync(process.execPath, [bridge], {
      input: JSON.stringify({ hookEventName: 'PreInvocation', conversationId: 'stale-test' }),
      env: { ...process.env, AGY_PET_DATA_DIR: dir, AGY_PET_NO_AUTOWAKE: '1' },
      encoding: 'utf8',
      timeout: 3000
    });
    assert.equal(res.status, 0);
    assert.deepEqual(JSON.parse(res.stdout.trim()), { terminationBehavior: '' });
    assert.equal(fs.existsSync(runtimeFile), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
