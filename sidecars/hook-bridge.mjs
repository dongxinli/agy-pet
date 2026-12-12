#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');

const {
  getDefaultDataDir,
  readAutoLaunchSetting,
  readPauseState,
  readRuntime,
  removeRuntimeIfMatches,
  readRecentLaunchAttempt,
  recordLaunchAttempt,
  spawnElectronPet
} = require('../app/core/lifecycle');

const DATA_DIR = getDefaultDataDir();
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

function tryAutoWakePet() {
  if (process.env.AGY_PET_NO_AUTOWAKE === '1') return;
  if (!readAutoLaunchSetting(DATA_DIR)) return;
  if (readPauseState(DATA_DIR)) return;
  if (readRecentLaunchAttempt(DATA_DIR)) return;
  recordLaunchAttempt(DATA_DIR);
  spawnElectronPet(PLUGIN_ROOT, DATA_DIR);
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
        res.on('end', () => resolve({ ok: res.statusCode === 200 }));
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'timeout' });
    });
    req.on('error', (err) => resolve({ ok: false, error: err?.code || err?.message || 'error' }));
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

      const aliveRuntime = readRuntime(DATA_DIR);
      if (aliveRuntime) {
        const res = await postToDaemon(aliveRuntime, serialized);
        if (!res.ok && String(res.error || '').includes('ECONNREFUSED')) {
          removeRuntimeIfMatches(DATA_DIR, aliveRuntime.pid);
          tryAutoWakePet();
        }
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
