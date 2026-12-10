'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { BUILTIN_ACTIONS, PLUGIN_ROOT } = require('./config');

const RIG_DIR = path.join(PLUGIN_ROOT, 'assets', 'rig_v7');
const SUPPORTED_EXTS = new Set(['.webm', '.mp4', '.mov', '.png', '.webp', '.gif']);

function normalizeClip(packDir, entry) {
  if (typeof entry === 'string') entry = { file: entry };
  if (!entry || typeof entry.file !== 'string' || !entry.file.trim()) return null;
  const resolved = path.resolve(packDir, entry.file);
  if (!resolved.startsWith(path.resolve(packDir))) return null;
  const ext = path.extname(resolved).toLowerCase();
  if (!SUPPORTED_EXTS.has(ext) || !fs.existsSync(resolved)) return null;

  return {
    file: entry.file,
    url: pathToFileURL(resolved).href,
    mediaType: ext === '.webm' || ext === '.mp4' || ext === '.mov' ? 'video' : 'image',
    weight: Number(entry.weight) > 0 ? Number(entry.weight) : 1,
    loop: Boolean(entry.loop),
    mirror: Boolean(entry.mirror),
    durationMs: Number(entry.durationMs) > 0 ? Number(entry.durationMs) : 3800,
    playbackRate: Number(entry.playbackRate) > 0 ? Number(entry.playbackRate) : 1
  };
}

function toRigUrl(relFile) {
  if (!relFile) return null;
  const full = path.join(RIG_DIR, relFile);
  return fs.existsSync(full) ? pathToFileURL(full).href : null;
}

function getBuiltinPack() {
  const manifestPath = path.join(RIG_DIR, 'rig_spec.json');
  let rig = null;
  try {
    const spec = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const imageUrls = {};
    for (const [stateName, entry] of Object.entries(spec.states || {})) {
      const urls = {};
      for (const [partName, meta] of Object.entries(entry.parts || {})) {
        urls[partName] = toRigUrl(meta?.file);
      }
      imageUrls[stateName] = urls;
    }
    const propUrls = {};
    for (const [propName, meta] of Object.entries(spec.props || {})) {
      propUrls[propName] = toRigUrl(meta?.file);
    }
    const spinUrls = Array.isArray(spec.spinFrames)
      ? spec.spinFrames.map((meta) => toRigUrl(meta?.file))
      : [];
    rig = {
      version: spec.version || 7,
      canvasSize: spec.canvasSize || 1024,
      spec,
      imageUrls,
      propUrls,
      spinUrls
    };
  } catch {
    rig = null;
  }

  return {
    id: 'builtin-astral-neko',
    kind: 'live-rig',
    name: '星辉洛丽塔紫猫娘 Agy（v7 全图层物理版）',
    author: 'agy-pet',
    facing: 1,
    rig,
    actionMenu: BUILTIN_ACTIONS
  };
}

function loadPackFromDir(packDir) {
  const manifestPath = path.join(packDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return null;
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;

  const id = String(raw.id || path.basename(packDir)).trim();
  if (!id || id === 'builtin-astral-neko') return null;

  const states = {};
  for (const [stateName, list] of Object.entries(raw.states || {})) {
    const arr = Array.isArray(list) ? list : [list];
    const clips = arr.map((item) => normalizeClip(packDir, item)).filter(Boolean);
    if (clips.length > 0) states[stateName] = clips;
  }

  const actions = {};
  const actionMenu = [];
  for (const [actionId, spec] of Object.entries(raw.actions || {})) {
    const arr = Array.isArray(spec) ? spec : Array.isArray(spec?.clips) ? spec.clips : [spec];
    const clips = arr.map((item) => normalizeClip(packDir, item)).filter(Boolean);
    if (clips.length > 0) {
      actions[actionId] = clips;
      actionMenu.push({
        id: actionId,
        label: String(spec?.label || actionId),
        weight: Number(spec?.weight) > 0 ? Number(spec.weight) : 1,
        durationMs: Number(spec?.durationMs) > 0 ? Number(spec.durationMs) : clips[0].durationMs
      });
    }
  }

  if (Object.keys(states).length === 0 && Object.keys(actions).length === 0) return null;

  return {
    id,
    kind: 'media',
    name: String(raw.name || id),
    author: String(raw.author || ''),
    facing: raw.facing === 'left' ? -1 : 1,
    dir: packDir,
    states,
    actions,
    actionMenu: actionMenu.length > 0 ? actionMenu : BUILTIN_ACTIONS
  };
}

function scanPacks(roots) {
  const packs = [getBuiltinPack()];
  const seen = new Set([packs[0].id]);
  for (const root of roots) {
    if (!root || !fs.existsSync(root)) continue;
    let entries;
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
      const pack = loadPackFromDir(path.join(root, entry.name));
      if (pack && !seen.has(pack.id)) {
        seen.add(pack.id);
        packs.push(pack);
      }
    }
  }
  return packs;
}

module.exports = {
  scanPacks,
  getBuiltinPack,
  loadPackFromDir
};
