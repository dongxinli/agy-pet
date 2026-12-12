'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');
const DATA_DIR =
  (process.env.AGY_PET_DATA_DIR && String(process.env.AGY_PET_DATA_DIR).trim()) ||
  path.join(os.homedir(), '.agy-pet');
const USER_PACKS_DIR = path.join(DATA_DIR, 'packs');
const BUNDLED_PACKS_DIR = path.join(PLUGIN_ROOT, 'assets', 'packs');
const SPRITES_DIR = path.join(PLUGIN_ROOT, 'assets', 'sprites');
const RUNTIME_FILE = path.join(DATA_DIR, 'runtime.json');
const PAUSED_FILE = path.join(DATA_DIR, 'paused.flag');
const LEASES_DIR = path.join(DATA_DIR, 'host-leases');
const EVENTS_FILE = path.join(DATA_DIR, 'events.ndjson');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

const DEFAULT_PORT = 47340;
const BASE_PET_SIZE = 272;
const BASE_MARGIN_X = 80;
const BASE_MARGIN_TOP = 132;
const BASE_MARGIN_BOTTOM = 92;

const DEFAULT_SETTINGS = {
  autoLaunchOnStartup: true,
  scale: 1.0,
  alwaysOnTop: true,
  wanderEnabled: false,
  dragSpring: true,
  throwEnabled: true,
  zeroGravity: false,
  notificationsEnabled: true,
  soundEnabled: true,
  dnd: false,
  activePackId: 'builtin-celestial-mage',
  staleMinutes: 25,
  sleepAfterSeconds: 95,
  lastPosition: null
};

const MAGE_ACTIONS = [
  { id: 'idle', label: '待机', durationMs: 4200 },
  { id: 'thinking', label: '施法思考', durationMs: 5200 },
  { id: 'done', label: '星火完成', durationMs: 5000 }
];

const BUILTIN_ACTIONS = [
  { id: 'idle', label: '乖巧待机', durationMs: 4200 },
  { id: 'spin', label: '转圈圈', durationMs: 3060 },
  { id: 'thinking', label: '摸下巴思考', durationMs: 5200 },
  { id: 'done', label: '举手欢呼', durationMs: 5000 },
  { id: 'sleep', label: '吹泡打盹', durationMs: 8500 }
];

function ensureDataDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(USER_PACKS_DIR, { recursive: true });
}

function readJsonSafe(filePath, fallback) {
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
  ensureDataDirs();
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

function loadSettings() {
  const saved = readJsonSafe(SETTINGS_FILE, {});
  return { ...DEFAULT_SETTINGS, ...saved };
}

function saveSettings(settings) {
  writeJsonAtomic(SETTINGS_FILE, settings);
}

function getWindowMetrics(scale = 1.0) {
  const s = Math.max(0.65, Math.min(1.75, Number(scale) || 1.0));
  const petBox = Math.round(BASE_PET_SIZE * s);
  const marginX = Math.round(BASE_MARGIN_X * s);
  const marginTop = Math.round(BASE_MARGIN_TOP * s);
  const marginBottom = Math.round(BASE_MARGIN_BOTTOM * s);
  return {
    scale: s,
    petBox,
    marginX,
    marginTop,
    marginBottom,
    width: petBox + marginX * 2,
    height: petBox + marginTop + marginBottom
  };
}

function clipText(text, maxLen = 64) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

/**
 * Concise work-report descriptions for incoming tool execution events.
 */
function summarizeToolCute(toolCall) {
  if (!toolCall || typeof toolCall !== 'object') return '';
  const name = String(toolCall.name || '').trim();
  if (!name) return '';
  const args = toolCall.args && typeof toolCall.args === 'object' ? toolCall.args : {};

  const fileBase =
    typeof args.Path === 'string' && args.Path
      ? path.basename(args.Path.replace(/\\/g, '/'))
      : typeof args.path === 'string' && args.path
        ? path.basename(args.path.replace(/\\/g, '/'))
        : '';

  if (name === 'read_file' || name === 'view_file') {
    return fileBase ? `读取 ${clipText(fileBase, 24)}` : '读取文件';
  }
  if (name === 'edit_file') {
    return fileBase ? `编辑 ${clipText(fileBase, 24)}` : '编辑文件';
  }
  if (name === 'write_file') {
    return fileBase ? `写入 ${clipText(fileBase, 24)}` : '写入文件';
  }
  if (name === 'run_command') {
    const cmd = clipText(args.toolSummary || args.CommandLine || '', 26);
    return cmd ? `执行：${cmd}` : '执行终端命令';
  }
  if (name === 'search_web') {
    const q = clipText(args.query || '', 20);
    return q ? `检索：${q}` : '执行网络检索';
  }
  if (name === 'grep_search' || name === 'find_by_name' || name === 'list_dir') {
    return '检索工作区文件';
  }
  if (name === 'invoke_subagent') {
    const role = clipText(args.Role || '', 20);
    return role ? `委派子任务：${role}` : '委派子任务';
  }
  if (name === 'ask_question') {
    return '等待确认';
  }
  if (name === 'update_steps' || name === 'update_focus') {
    return '更新任务进度';
  }
  return `已完成：${clipText(name, 22)}`;
}

function extractProjectInfo(payload) {
  const workspaces = Array.isArray(payload.workspacePaths) ? payload.workspacePaths : [];
  const rawPath = String(workspaces.find((item) => typeof item === 'string' && item.trim()) || payload.cwd || '').trim();
  if (!rawPath) {
    return { workspacePath: '', projectName: '当前会话' };
  }
  const normalized = rawPath.replace(/[\\/]+$/, '');
  const base = path.basename(normalized.replace(/\\/g, '/')) || normalized;
  return { workspacePath: rawPath, projectName: base };
}

module.exports = {
  PLUGIN_ROOT,
  DATA_DIR,
  USER_PACKS_DIR,
  BUNDLED_PACKS_DIR,
  SPRITES_DIR,
  RUNTIME_FILE,
  PAUSED_FILE,
  LEASES_DIR,
  EVENTS_FILE,
  STATE_FILE,
  SETTINGS_FILE,
  DEFAULT_PORT,
  DEFAULT_SETTINGS,
  MAGE_ACTIONS,
  BUILTIN_ACTIONS,
  ensureDataDirs,
  readJsonSafe,
  writeJsonAtomic,
  loadSettings,
  saveSettings,
  getWindowMetrics,
  summarizeToolCute,
  extractProjectInfo,
  clipText
};
