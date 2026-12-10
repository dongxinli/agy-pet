#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const version = pkg.version || '1.0.0';
const distDir = path.join(ROOT, 'dist');
const stageBase = path.join(distDir, '_stage');

const INCLUDE_ENTRIES = [
  'app',
  'assets',
  'docs',
  'scripts',
  'sidecars',
  'skills',
  'tests',
  'CHANGELOG.md',
  'hooks.json',
  'LICENSE',
  'mcp_config.json',
  'package.json',
  'plugin.json',
  'README.md'
];

const skipFull = process.argv.includes('--lite-only');

function copyTree(src, dst) {
  fs.cpSync(src, dst, {
    recursive: true,
    filter: (p) => {
      const base = path.basename(p);
      return base !== '.git' && base !== '.DS_Store' && base !== 'Thumbs.db' && !base.startsWith('_tmp_') && !base.endsWith('.log') && !base.endsWith('.tmp');
    }
  });
}

function zipDir(sourceFolder, outZip) {
  if (fs.existsSync(outZip)) fs.unlinkSync(outZip);
  const tarBin = process.platform === 'win32' ? 'tar.exe' : 'tar';
  const parent = path.dirname(sourceFolder);
  const folderName = path.basename(sourceFolder);
  const res =
    process.platform === 'win32'
      ? spawnSync(tarBin, ['-a', '-cf', outZip, '-C', parent, folderName], { stdio: 'inherit' })
      : spawnSync('zip', ['-rq', outZip, folderName], { cwd: parent, stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`Failed to create archive ${outZip} (exit ${res.status})`);
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytes = 0;
    while ((bytes = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytes));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(stageBase, { recursive: true });

const artifacts = [];

const liteRoot = path.join(stageBase, `agy-pet-v${version}`);
fs.mkdirSync(liteRoot, { recursive: true });
for (const entry of INCLUDE_ENTRIES) {
  const src = path.join(ROOT, entry);
  if (fs.existsSync(src)) copyTree(src, path.join(liteRoot, entry));
}
const liteZip = path.join(distDir, `agy-pet-v${version}-plugin.zip`);
zipDir(liteRoot, liteZip);
artifacts.push(liteZip);

const electronWin = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
if (!skipFull && process.platform === 'win32' && fs.existsSync(electronWin)) {
  const fullRoot = path.join(stageBase, `agy-pet-v${version}-win-x64`);
  fs.mkdirSync(fullRoot, { recursive: true });
  for (const entry of INCLUDE_ENTRIES) {
    const src = path.join(ROOT, entry);
    if (fs.existsSync(src)) copyTree(src, path.join(fullRoot, entry));
  }
  copyTree(path.join(ROOT, 'node_modules'), path.join(fullRoot, 'node_modules'));
  const fullZip = path.join(distDir, `agy-pet-v${version}-win-x64-full.zip`);
  zipDir(fullRoot, fullZip);
  artifacts.push(fullZip);
}

fs.rmSync(stageBase, { recursive: true, force: true });

const sumLines = artifacts.map((fp) => `${sha256File(fp)}  ${path.basename(fp)}`);
fs.writeFileSync(path.join(distDir, 'SHA256SUMS.txt'), `${sumLines.join('\n')}\n`, 'utf8');

for (const fp of artifacts) {
  const mb = (fs.statSync(fp).size / (1024 * 1024)).toFixed(2);
  console.log(`PACKED ${path.basename(fp)} (${mb} MB)`);
}
console.log('PACKED SHA256SUMS.txt');
