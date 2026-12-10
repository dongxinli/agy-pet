#!/usr/bin/env node
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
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
const EVENTS_FILE = path.join(DATA_DIR, 'events.ndjson');

function getSafeResponse(hookEventName) {
  switch (hookEventName) {
    case 'PreInvocation':
    case 'PostInvocation':
      return '{"terminationBehavior":""}';
    case 'Stop':
      return '{"decision":""}';
    default:
      return '{}';
  }
}

function readStdin() {
  return new Promise((resolve) => {
    const chunks = [];
    process.stdin.on('data', (chunk) => chunks.push(chunk));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', () => resolve(''));
    setTimeout(() => resolve(Buffer.concat(chunks).toString('utf8')), 1200).unref();
  });
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

function getElectronBinary() {
  const exeName = process.platform === 'win32' ? 'electron.exe' : 'electron';
  const candidate = path.join(PLUGIN_ROOT, 'node_modules', 'electron', 'dist', exeName);
  return fs.existsSync(candidate) ? candidate : '';
}

function tryAutoWakePet() {
  if (process.env.AGY_PET_NO_AUTOWAKE === '1') return;
  if (fs.existsSync(PAUSED_FILE)) return;
  const electronBin = getElectronBinary();
  if (!electronBin) return;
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
  } catch {
    // ignore wake failure
  }
}

function postToDaemon(runtime, bodyStr) {
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: Number(runtime.port),
        path: '/event',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(bodyStr),
          'X-Agy-Pet-Token': String(runtime.token || '')
        },
        timeout: 180
      },
      (res) => {
        res.resume();
        res.on('end', resolve);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve();
    });
    req.on('error', resolve);
    req.end(bodyStr);
  });
}

async function main() {
  let hookEventName = '';
  try {
    const raw = (await readStdin()).trim();
    if (raw) {
      const payload = JSON.parse(raw);
      hookEventName = String(payload.hookEventName || '');
      const envelope = {
        ...payload,
        eventId: payload.eventId || `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        receivedAt: Date.now()
      };
      const serialized = JSON.stringify(envelope);
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.appendFileSync(EVENTS_FILE, `${serialized}\n`, 'utf8');

      let aliveRuntime = null;
      if (fs.existsSync(RUNTIME_FILE)) {
        const runtime = JSON.parse(fs.readFileSync(RUNTIME_FILE, 'utf8'));
        if (runtime && runtime.port && isProcessAlive(Number(runtime.pid))) {
          aliveRuntime = runtime;
        }
      }

      if (aliveRuntime) {
        await postToDaemon(aliveRuntime, serialized);
      } else {
        tryAutoWakePet();
      }
    }
  } catch {
    // Always fail open
  }
  process.stdout.write(`${getSafeResponse(hookEventName)}\n`);
}

main();
