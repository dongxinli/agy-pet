#!/usr/bin/env node
/**
 * Native Antigravity MCP Stdio Host Supervisor for Agy Pet.
 * Automatically spawns the Electron desktop pet when Antigravity loads the plugin,
 * gracefully shuts it down when the plugin is toggled off or Antigravity exits,
 * and exposes `agy_pet_control` for conversational control.
 */
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const DATA_DIR =
  (process.env.AGY_PET_DATA_DIR && String(process.env.AGY_PET_DATA_DIR).trim()) ||
  path.join(os.homedir(), '.agy-pet');
const RUNTIME_FILE = path.join(DATA_DIR, 'runtime.json');
const PAUSED_FILE = path.join(DATA_DIR, 'paused.flag');
const LEASES_DIR = path.join(DATA_DIR, 'host-leases');

const SUPPORTED_MCP_VERSIONS = new Set(['2025-03-26', '2024-11-05', '2024-10-07']);
const DEFAULT_MCP_VERSION = '2024-11-05';
const LEASE_FILE = path.join(LEASES_DIR, `mcp-${process.pid}.json`);

let shuttingDown = false;
let framingMode = 'line';
let rawBuffer = Buffer.alloc(0);
let watchTimer = null;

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

function getElectronBinary() {
  const exeName = process.platform === 'win32' ? 'electron.exe' : 'electron';
  const candidate = path.join(PLUGIN_ROOT, 'node_modules', 'electron', 'dist', exeName);
  return fs.existsSync(candidate) ? candidate : '';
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

function writeHostLease() {
  try {
    fs.mkdirSync(LEASES_DIR, { recursive: true });
    fs.writeFileSync(
      LEASE_FILE,
      JSON.stringify({ pid: process.pid, ppid: process.ppid || 0, updatedAt: Date.now() }),
      'utf8'
    );
  } catch {
    // ignore
  }
}

function removeHostLeaseAndCountRemaining() {
  try {
    if (fs.existsSync(LEASE_FILE)) fs.unlinkSync(LEASE_FILE);
  } catch {
    // ignore
  }
  try {
    if (!fs.existsSync(LEASES_DIR)) return 0;
    let liveCount = 0;
    for (const file of fs.readdirSync(LEASES_DIR)) {
      if (!file.endsWith('.json')) continue;
      const full = path.join(LEASES_DIR, file);
      try {
        const data = JSON.parse(fs.readFileSync(full, 'utf8'));
        if (isLivePid(data.pid)) {
          liveCount += 1;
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
    return liveCount;
  } catch {
    return 0;
  }
}

function ensurePetRunning(forceUnpause = false) {
  if (shuttingDown) return false;
  if (forceUnpause && fs.existsSync(PAUSED_FILE)) {
    try {
      fs.unlinkSync(PAUSED_FILE);
    } catch {
      // ignore
    }
  }
  if (!forceUnpause && fs.existsSync(PAUSED_FILE)) return false;
  if (readRuntime()) return true;

  const electronBin = getElectronBinary();
  if (!electronBin) return false;
  try {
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
    return true;
  } catch {
    return false;
  }
}

function requestDaemon(pathname, method = 'GET', bodyObj = null) {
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
        timeout: 1200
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
    'Control or inspect the Agy Pet desktop companion (show/hide pet, open task board, play poses, adjust scale, toggle zero-gravity throw, or query project statuses).',
  inputSchema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['status', 'show', 'hide', 'panel', 'play', 'reset_position', 'set_scale', 'toggle_zero_gravity'],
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
      }
    },
    required: ['action']
  }
};

async function handleToolCall(args = {}) {
  const action = String(args.action || 'status');
  if (action === 'show') {
    ensurePetRunning(true);
    await new Promise((r) => setTimeout(r, 450));
    let res = await requestDaemon('/control', 'POST', { action: 'show' });
    if (!res.ok && String(res.error || '').includes('ECONNREFUSED')) {
      try { fs.unlinkSync(RUNTIME_FILE); } catch { /* ignore stale recycled-PID runtime */ }
      ensurePetRunning(true);
      await new Promise((r) => setTimeout(r, 800));
      res = await requestDaemon('/control', 'POST', { action: 'show' });
    }
    return `Agy 桌宠已显示（${res.ok ? '在线' : '正在启动中'}）。`;
  }
  if (!readRuntime()) {
    ensurePetRunning(false);
    await new Promise((r) => setTimeout(r, 500));
  }
  if (action === 'status') {
    const res = await requestDaemon('/health', 'GET');
    return JSON.stringify(res, null, 2);
  }
  const res = await requestDaemon('/control', 'POST', {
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

  const remainingHosts = removeHostLeaseAndCountRemaining();
  if (remainingHosts === 0) {
    const rt = readRuntime();
    if (rt) {
      await requestDaemon('/control', 'POST', { action: 'shutdown' });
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
    writeHostLease();
    ensurePetRunning(false);
    watchTimer = setInterval(() => {
      writeHostLease();
      ensurePetRunning(false);
    }, 5000);
    watchTimer.unref?.();
  })
  .catch(() => {
    if (shuttingDown) return;
    writeHostLease();
    ensurePetRunning(false);
  });
