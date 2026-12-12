#!/usr/bin/env node
/**
 * Native Antigravity MCP Stdio Host Supervisor for Agy Pet.
 * Automatically spawns the Electron desktop pet when Antigravity loads the plugin,
 * gracefully shuts it down when the plugin is toggled off or Antigravity exits,
 * and exposes `agy_pet_control` for conversational control.
 */
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');

const {
  getDefaultDataDir,
  isLivePid,
  readAutoLaunchSetting,
  writeAutoLaunchSetting,
  writeHostLease,
  removeHostLeaseAndCountRemaining,
  readPauseState,
  resolveStartupPause,
  readRuntime,
  requestDaemon,
  ensurePetHealthy
} = require('../app/core/lifecycle');

const DATA_DIR = getDefaultDataDir();
const HOST_STARTED_AT = Date.now();
const SUPPORTED_MCP_VERSIONS = new Set(['2025-03-26', '2024-11-05', '2024-10-07']);
const DEFAULT_MCP_VERSION = '2024-11-05';

let shuttingDown = false;
let framingMode = 'line';
let rawBuffer = Buffer.alloc(0);
let watchTimer = null;
let watchBusy = false;

async function isOneShotCliParent() {
  if (process.platform !== 'win32' || !process.ppid) return false;
  return new Promise((resolve) => {
    const ps = `$p = Get-CimInstance Win32_Process -Filter 'ProcessId=${process.ppid}'; if ($p -and $p.CommandLine) { [string]$p.CommandLine }`;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { encoding: 'utf8', timeout: 1500, windowsHide: true },
      (err, stdout) => {
        if (err) return resolve(false);
        const cmd = String(stdout || '').trim();
        const isCli = /(?:agy|antigravity-cli)(?:\.exe)?/i.test(cmd);
        const isOneShot = /(?:^|\s)(?:-p\b|--print\b|--output-format\b)/i.test(cmd);
        resolve(isCli && isOneShot);
      }
    );
  });
}

const CONTROL_TOOL = {
  name: 'agy_pet_control',
  description:
    'Control or inspect the Agy Pet desktop companion (show/hide pet, open task board, play poses, adjust scale, toggle zero-gravity throw, toggle auto-launch on Antigravity startup, or query project statuses).',
  inputSchema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: [
          'status',
          'show',
          'hide',
          'panel',
          'play',
          'reset_position',
          'set_scale',
          'toggle_zero_gravity',
          'set_auto_launch'
        ],
        description: 'Control command to execute on the desktop pet.'
      },
      pose: {
        type: 'string',
        enum: ['idle', 'spin', 'thinking', 'working', 'done', 'error', 'sleep', 'drag'],
        description: 'Pose to trigger when action is "play".'
      },
      scale: {
        type: 'number',
        description: 'Window scale multiplier (0.75 to 1.6) when action is "set_scale".'
      },
      autoLaunch: {
        type: 'boolean',
        description: 'Whether to auto-open Agy Pet when Antigravity starts (used with action "set_auto_launch").'
      }
    },
    required: ['action']
  }
};

async function handleToolCall(args = {}) {
  const action = String(args.action || 'status');
  if (action === 'set_auto_launch') {
    const enabled = args.autoLaunch !== undefined ? Boolean(args.autoLaunch) : true;
    const saved = writeAutoLaunchSetting(DATA_DIR, enabled);
    if (readRuntime(DATA_DIR)) {
      await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'set_auto_launch', enabled: saved });
    }
    return saved
      ? '已开启：每次启动 Antigravity 时自动打开 Agy 桌宠。'
      : '已关闭：启动 Antigravity 时不再自动打开 Agy 桌宠。';
  }
  if (action === 'show') {
    const wake = await ensurePetHealthy({
      pluginRoot: PLUGIN_ROOT,
      dataDir: DATA_DIR,
      forceUnpause: true,
      ensureVisible: true,
      waitForReadyMs: 3200
    });
    if (wake.ready) {
      await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'show' });
    }
    return `Agy 桌宠已显示（${wake.ready ? '在线' : '正在启动中'}）。`;
  }
  if (action === 'status') {
    const res = await requestDaemon(DATA_DIR, '/health', 'GET');
    if (res && res.ok) {
      return JSON.stringify(res, null, 2);
    }
    return JSON.stringify(
      {
        ...res,
        paused: Boolean(readPauseState(DATA_DIR)),
        autoLaunchOnStartup: readAutoLaunchSetting(DATA_DIR)
      },
      null,
      2
    );
  }
  if (!readRuntime(DATA_DIR) && !readPauseState(DATA_DIR)) {
    await ensurePetHealthy({
      pluginRoot: PLUGIN_ROOT,
      dataDir: DATA_DIR,
      forceUnpause: false,
      ensureVisible: false,
      waitForReadyMs: 1800
    });
  }
  const res = await requestDaemon(DATA_DIR, '/control', 'POST', {
    action,
    pose: args.pose,
    scale: args.scale
  });
  return JSON.stringify(res);
}

async function handleJsonRpc(msg) {
  if (!msg || typeof msg !== 'object') return null;
  if (!Object.prototype.hasOwnProperty.call(msg, 'id') || msg.id === undefined) return null;

  const { id, method } = msg;
  if (method === 'initialize') {
    const reqVer = String(msg.params?.protocolVersion || '').trim();
    const protocolVersion = SUPPORTED_MCP_VERSIONS.has(reqVer) ? reqVer : DEFAULT_MCP_VERSION;
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'agy-pet-host', version: '1.0.0' }
      }
    };
  }
  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: [CONTROL_TOOL] } };
  if (method === 'tools/call') {
    const toolName = String(msg.params?.name || '');
    if (toolName !== 'agy_pet_control') {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${toolName}` } };
    }
    const text = await handleToolCall(msg.params?.arguments || {});
    return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } };
  }
  if (method === 'resources/list') return { jsonrpc: '2.0', id, result: { resources: [] } };
  if (method === 'resources/templates/list') return { jsonrpc: '2.0', id, result: { resourceTemplates: [] } };
  if (method === 'prompts/list') return { jsonrpc: '2.0', id, result: { prompts: [] } };

  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}

function sendResponse(payload, mode) {
  if (!payload) return;
  const str = JSON.stringify(payload);
  if (mode === 'lsp') {
    process.stdout.write(`Content-Length: ${Buffer.byteLength(str, 'utf8')}\r\n\r\n${str}`);
  } else {
    process.stdout.write(`${str}\n`);
  }
}

async function dispatchPayload(parsed, mode) {
  if (Array.isArray(parsed)) {
    const out = (await Promise.all(parsed.map((m) => handleJsonRpc(m)))).filter(Boolean);
    if (out.length > 0) sendResponse(out, mode);
    return;
  }
  const res = await handleJsonRpc(parsed);
  if (res) sendResponse(res, mode);
}

function drainStdin() {
  while (rawBuffer.length > 0) {
    const preview = rawBuffer.subarray(0, Math.min(rawBuffer.length, 64)).toString('utf8');
    if (/^Content-Length:/i.test(preview.trimStart())) {
      framingMode = 'lsp';
      const crlf = rawBuffer.indexOf('\r\n\r\n');
      const lf = crlf < 0 ? rawBuffer.indexOf('\n\n') : -1;
      const end = crlf >= 0 ? crlf : lf;
      const sep = crlf >= 0 ? 4 : 2;
      if (end < 0) return;
      const hdr = rawBuffer.subarray(0, end).toString('utf8');
      const m = hdr.match(/Content-Length:\s*(\d+)/i);
      if (!m) {
        rawBuffer = rawBuffer.subarray(end + sep);
        continue;
      }
      const len = Number(m[1]);
      if (rawBuffer.length < end + sep + len) return;
      const body = rawBuffer.subarray(end + sep, end + sep + len).toString('utf8');
      rawBuffer = rawBuffer.subarray(end + sep + len);
      try {
        void dispatchPayload(JSON.parse(body), 'lsp');
      } catch {
        // ignore malformed frame
      }
      continue;
    }

    const nl = rawBuffer.indexOf(0x0a);
    if (nl < 0) return;
    const line = rawBuffer.subarray(0, nl).toString('utf8').trim();
    rawBuffer = rawBuffer.subarray(nl + 1);
    if (!line) continue;
    try {
      void dispatchPayload(JSON.parse(line), framingMode);
    } catch {
      // ignore
    }
  }
}

async function shutdownHost() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (watchTimer) clearInterval(watchTimer);

  const remainingHosts = removeHostLeaseAndCountRemaining(DATA_DIR, process.pid);
  if (remainingHosts === 0) {
    const rt = readRuntime(DATA_DIR);
    if (rt) {
      await requestDaemon(DATA_DIR, '/control', 'POST', { action: 'shutdown' });
      setTimeout(() => {
        if (isLivePid(rt.pid)) {
          try {
            process.kill(rt.pid);
          } catch {
            // ignore
          }
        }
        process.exit(0);
      }, 350).unref();
      return;
    }
  }
  process.exit(0);
}

async function bootstrapSupervisor() {
  if (shuttingDown) return;
  writeHostLease(DATA_DIR, {
    pid: process.pid,
    ppid: process.ppid || 0,
    startedAt: HOST_STARTED_AT
  });

  const startup = resolveStartupPause(DATA_DIR, {
    currentHostPid: process.pid,
    currentParentPid: process.ppid || 0,
    processStartedAt: HOST_STARTED_AT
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

  watchTimer = setInterval(() => {
    if (shuttingDown) return;
    writeHostLease(DATA_DIR, {
      pid: process.pid,
      ppid: process.ppid || 0,
      startedAt: HOST_STARTED_AT
    });
    if (watchBusy) return;
    if (!readAutoLaunchSetting(DATA_DIR) || readPauseState(DATA_DIR)) return;
    watchBusy = true;
    void ensurePetHealthy({
      pluginRoot: PLUGIN_ROOT,
      dataDir: DATA_DIR,
      forceUnpause: false,
      ensureVisible: false
    }).finally(() => {
      watchBusy = false;
    });
  }, 5000);
  watchTimer.unref?.();
}

process.stdin.on('data', (chunk) => {
  const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
  rawBuffer = rawBuffer.length === 0 ? buf : Buffer.concat([rawBuffer, buf]);
  drainStdin();
});
process.stdin.on('end', () => void shutdownHost());
process.stdin.on('close', () => void shutdownHost());
process.on('SIGTERM', () => void shutdownHost());
process.on('SIGINT', () => void shutdownHost());
process.stdin.resume();

isOneShotCliParent()
  .then((skip) => {
    if (skip || shuttingDown) return;
    void bootstrapSupervisor();
  })
  .catch(() => {
    if (shuttingDown) return;
    void bootstrapSupervisor();
  });
