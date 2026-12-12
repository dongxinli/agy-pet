'use strict';

const fs = require('node:fs');
const {
  EVENTS_FILE,
  STATE_FILE,
  ensureDataDirs,
  readJsonSafe,
  writeJsonAtomic,
  summarizeToolCute,
  extractProjectInfo,
  clipText
} = require('./config');

const MAX_SESSIONS = 40;
const WORKING_GRACE_MS = 10000;
const FLASH_DURATIONS = {
  done: 9000,
  error: 9500,
  waiting_bg: 5600,
  canceled: 3800,
  tool_error: 4800,
  session_start: 3000
};

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec} 秒`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min < 60) return sec > 0 ? `${min} 分 ${sec} 秒` : `${min} 分钟`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  return remMin > 0 ? `${hr} 小时 ${remMin} 分` : `${hr} 小时`;
}

function getReasonLabel(reason) {
  switch (reason) {
    case 'NO_TOOL_CALL':
    case 'INJECTED_RESPONSE':
    case 'TERMINAL_STEP_TYPE':
      return '已完成';
    case 'ERROR':
      return '执行出错';
    case 'USER_CANCELED':
      return '已手动取消';
    case 'MAX_INVOCATIONS':
    case 'MAX_FORCED_INVOCATIONS':
      return '达到调用轮次上限';
    case 'MAX_TOKEN_BUDGET_EXCEEDED':
      return '达到 Token 预算上限';
    case 'TERMINAL_CUSTOM_HOOK':
      return '被自定义 Hook 终止';
    default:
      return reason ? `已结束（${reason}）` : '已完成';
  }
}

function parseSlashCommand(input) {
  const text = String(input || '').trim();
  const match = text.match(/^\/([a-z][a-z0-9:_-]*)(?:\s|$)/i);
  if (!match) {
    return { isSlash: false, isCompact: false, command: '' };
  }
  const command = `/${match[1].toLowerCase()}`;
  return {
    isSlash: true,
    isCompact: command === '/compact',
    command
  };
}

class StateStore {
  constructor(options = {}) {
    this.stateFile = options.stateFile || STATE_FILE;
    this.eventsFile = options.eventsFile || EVENTS_FILE;
    this.persist = options.persist !== false;
    this.staleMs = (options.staleMinutes || 25) * 60 * 1000;
    this.sleepAfterMs = (options.sleepAfterSeconds || 95) * 1000;
    this.sessions = new Map();
    this.recentEventIds = new Set();
    this.flash = null;
    this.lastActivityAt = Date.now();
    this.eventsOffset = 0;

    if (this.persist) {
      ensureDataDirs();
      this.loadFromDisk();
    }
  }

  touchActivity(now = Date.now()) {
    this.lastActivityAt = now;
  }

  loadFromDisk() {
    let migrated = false;
    const saved = readJsonSafe(this.stateFile, null);
    if (saved && Array.isArray(saved.sessions)) {
      for (const item of saved.sessions) {
        if (item && item.conversationId) {
          const slash = parseSlashCommand(item.lastUserInput);
          if (
            item.status === 'error' &&
            item.terminationReason === 'TERMINAL_CUSTOM_HOOK' &&
            (!item.lastError || item.lastError === getReasonLabel('TERMINAL_CUSTOM_HOOK')) &&
            slash.isSlash
          ) {
            item.status = 'done';
            item.phase = 'completed';
            item.lastError = '';
            item.unread = false;
            item.lastToolSummary = slash.isCompact
              ? '上下文已压缩'
              : `${slash.command} 指令已完成`;
            migrated = true;
          }
          this.sessions.set(item.conversationId, item);
        }
      }
    }
    this.consumeEventsFile({ notify: false });
    if (migrated) this.saveToDisk();
  }

  saveToDisk() {
    if (!this.persist) return;
    writeJsonAtomic(this.stateFile, {
      version: 2,
      savedAt: Date.now(),
      sessions: this.getSortedSessions()
    });
  }

  consumeEventsFile(options = {}) {
    const { notify = true } = options;
    if (!this.persist || !fs.existsSync(this.eventsFile)) return [];
    let stat;
    try {
      stat = fs.statSync(this.eventsFile);
    } catch {
      return [];
    }
    if (stat.size < this.eventsOffset) this.eventsOffset = 0;
    if (stat.size === this.eventsOffset) return [];

    const length = stat.size - this.eventsOffset;
    const buffer = Buffer.alloc(length);
    let fd;
    try {
      fd = fs.openSync(this.eventsFile, 'r');
      fs.readSync(fd, buffer, 0, length, this.eventsOffset);
    } catch {
      return [];
    } finally {
      if (fd !== undefined) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignore
        }
      }
    }

    this.eventsOffset = stat.size;
    const lines = buffer.toString('utf8').split(/\r?\n/);
    const effects = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const evt = JSON.parse(trimmed);
        const eff = this.applyEvent(evt, { notify, skipSave: true });
        if (eff) effects.push(eff);
      } catch {
        // ignore partial line
      }
    }

    if (stat.size > 512 * 1024) {
      try {
        fs.truncateSync(this.eventsFile, 0);
        this.eventsOffset = 0;
      } catch {
        // ignore
      }
    }

    if (effects.length > 0) this.saveToDisk();
    return effects;
  }

  applyEvent(rawEvent, options = {}) {
    if (!rawEvent || typeof rawEvent !== 'object') return null;
    const { notify = true, skipSave = false } = options;
    const eventId = rawEvent.eventId ? String(rawEvent.eventId) : '';
    if (eventId) {
      if (this.recentEventIds.has(eventId)) return null;
      this.recentEventIds.add(eventId);
      if (this.recentEventIds.size > 400) {
        this.recentEventIds.delete(this.recentEventIds.values().next().value);
      }
    }

    const now = Number(rawEvent.receivedAt) || Date.now();
    const hookEvent = String(rawEvent.hookEventName || rawEvent.event || '').trim();
    if (!hookEvent) return null;

    const conversationId = String(rawEvent.conversationId || `anon-${now}`).trim();
    const project = extractProjectInfo(rawEvent);
    const existing = this.sessions.get(conversationId);
    const session = existing
      ? { ...existing }
      : {
          conversationId,
          projectName: project.projectName,
          workspacePath: project.workspacePath,
          modelName: '',
          lastUserInput: '',
          status: 'idle',
          phase: 'session',
          lastToolName: '',
          lastToolSummary: '',
          lastError: '',
          terminationReason: '',
          fullyIdle: true,
          startedAt: now,
          updatedAt: now,
          finishedAt: null,
          lastDurationMs: null,
          invocationCount: 0,
          toolCount: 0,
          unread: false,
          simulated: Boolean(rawEvent.simulated)
        };

    if (project.workspacePath) {
      session.workspacePath = project.workspacePath;
      session.projectName = project.projectName;
    } else if (!session.projectName) {
      session.projectName = project.projectName;
    }
    if (typeof rawEvent.modelName === 'string' && rawEvent.modelName.trim()) {
      session.modelName = rawEvent.modelName.trim();
    }
    if (typeof rawEvent.lastUserInput === 'string' && rawEvent.lastUserInput.trim()) {
      session.lastUserInput = clipText(rawEvent.lastUserInput, 76);
    }
    if (rawEvent.simulated) session.simulated = true;

    session.updatedAt = now;
    this.lastActivityAt = now;

    const effect = {
      hookEvent,
      session,
      bubble: null,
      notification: null,
      sound: null
    };

    const projLabel = clipText(session.projectName, 22);
    if (hookEvent === 'SessionStart') {
      session.status = 'idle';
      session.phase = 'session';
      session.lastError = '';
      session.terminationReason = '';
      session.fullyIdle = true;
      session.startedAt = now;
      this.flash = { mode: 'idle', until: now + FLASH_DURATIONS.session_start, conversationId };
      effect.bubble = {
        tone: 'info',
        text: `${projLabel}：新会话已就绪`,
        ttlMs: 3200
      };
    } else if (hookEvent === 'PreInvocation') {
      const invocationNum = Number(rawEvent.invocationNum);
      const isNewTurn = !existing || session.status !== 'running' || invocationNum === 0;
      const preSlash = parseSlashCommand(rawEvent.lastUserInput || session.lastUserInput);
      if (isNewTurn) {
        session.startedAt = now;
        session.finishedAt = null;
        session.lastError = '';
        session.terminationReason = '';
        session.lastToolSummary = '';
        session.toolCount = 0;
        session.unread = false;
      }
      if (preSlash.isCompact) {
        session.lastToolSummary = '正在压缩上下文';
      }
      session.status = 'running';
      session.phase = 'thinking';
      session.fullyIdle = false;
      session.invocationCount = Number.isFinite(invocationNum)
        ? invocationNum + 1
        : (session.invocationCount || 0) + 1;

      effect.bubble = {
        tone: 'running',
        text: preSlash.isCompact
          ? `${projLabel}：正在压缩上下文`
          : isNewTurn
            ? `${projLabel}：开始分析任务`
            : `${projLabel}：继续规划下一步`,
        ttlMs: 12000
      };
    } else if (hookEvent === 'PostToolUse') {
      const summary = summarizeToolCute(rawEvent.toolCall);
      const toolError = clipText(rawEvent.error || '', 60);
      if (session.status !== 'running') session.startedAt = session.startedAt || now;
      session.status = 'running';
      session.fullyIdle = false;
      session.toolCount = (session.toolCount || 0) + 1;
      session.lastToolName = String(rawEvent.toolCall?.name || '');
      session.lastToolAt = now;
      session.unread = false;

      if (toolError) {
        session.phase = 'tool_error';
        session.lastError = toolError;
        session.lastToolSummary = `${summary || '工具调用'}（报错）`;
        this.flash = { mode: 'error', until: now + FLASH_DURATIONS.tool_error, conversationId };
        effect.bubble = {
          tone: 'error',
          text: `${projLabel}：工具报错 — ${toolError}`,
          ttlMs: 5600
        };
      } else {
        session.phase = 'tool_done';
        session.lastError = '';
        session.lastToolSummary = summary || '已完成当前步骤';
        effect.bubble = {
          tone: 'running',
          text: `${projLabel}：${session.lastToolSummary}`,
          ttlMs: 10000
        };
      }
    } else if (hookEvent === 'PostInvocation') {
      if (session.status === 'running') session.phase = 'thinking';
    } else if (hookEvent === 'Stop') {
      const reason = String(rawEvent.terminationReason || 'NO_TOOL_CALL').trim();
      const errText = clipText(rawEvent.error || '', 88);
      const fullyIdle = rawEvent.fullyIdle !== false;
      const durationMs = session.startedAt ? Math.max(0, now - session.startedAt) : null;
      const durationText = formatDuration(durationMs);

      session.terminationReason = reason;
      session.fullyIdle = fullyIdle;
      session.finishedAt = now;
      session.lastDurationMs = durationMs;

      const userInput = String(rawEvent.lastUserInput || session.lastUserInput || '').trim();
      const slashCmd = parseSlashCommand(userInput);
      const isBenignSlashHookStop =
        reason === 'TERMINAL_CUSTOM_HOOK' &&
        !errText &&
        slashCmd.isSlash;

      const isError =
        Boolean(errText) ||
        reason === 'ERROR' ||
        reason === 'MAX_INVOCATIONS' ||
        reason === 'MAX_FORCED_INVOCATIONS' ||
        reason === 'MAX_TOKEN_BUDGET_EXCEEDED' ||
        (reason === 'TERMINAL_CUSTOM_HOOK' && !isBenignSlashHookStop);
      const isCanceled = reason === 'USER_CANCELED';

      if (isError) {
        session.status = 'error';
        session.phase = 'failed';
        session.lastError = errText || getReasonLabel(reason);
        session.unread = true;
        this.flash = { mode: 'error', until: now + FLASH_DURATIONS.error, conversationId };
        const msg = errText || getReasonLabel(reason);
        effect.bubble = {
          tone: 'error',
          text: `${projLabel}：任务异常 — ${msg}`,
          ttlMs: 9500
        };
        if (notify) {
          effect.sound = 'error';
          effect.notification = {
            title: `任务异常：${session.projectName}`,
            body: msg
          };
        }
      } else if (isCanceled) {
        session.status = 'canceled';
        session.phase = 'canceled';
        session.unread = false;
        this.flash = { mode: 'canceled', until: now + FLASH_DURATIONS.canceled, conversationId };
        effect.bubble = {
          tone: 'muted',
          text: `${projLabel}：任务已取消`,
          ttlMs: 4200
        };
      } else if (!fullyIdle) {
        session.status = 'waiting_bg';
        session.phase = 'bg_running';
        session.unread = false;
        this.flash = { mode: 'waiting_bg', until: now + FLASH_DURATIONS.waiting_bg, conversationId };
        effect.bubble = {
          tone: 'waiting',
          text: `${projLabel}：主回合已结束，后台任务运行中`,
          ttlMs: 7500
        };
        if (notify) effect.sound = 'waiting';
      } else if (isBenignSlashHookStop) {
        session.status = 'done';
        session.phase = 'completed';
        session.lastError = '';
        session.unread = false;
        session.lastToolSummary = slashCmd.isCompact
          ? '上下文已压缩'
          : `${slashCmd.command} 指令已完成`;
        this.flash = {
          mode: 'done',
          until: now + (slashCmd.isCompact ? 4500 : 3500),
          conversationId
        };
        const timeSuffix = durationText ? `（耗时 ${durationText}）` : '';
        effect.bubble = {
          tone: 'done',
          text: slashCmd.isCompact
            ? `${projLabel}：上下文已压缩${timeSuffix}`
            : `${projLabel}：${slashCmd.command} 指令已完成${timeSuffix}`,
          ttlMs: 5200
        };
      } else {
        session.status = 'done';
        session.phase = 'completed';
        session.lastError = '';
        session.unread = true;
        this.flash = { mode: 'done', until: now + FLASH_DURATIONS.done, conversationId };
        const timeSuffix = durationText ? `（耗时 ${durationText}）` : '';
        effect.bubble = {
          tone: 'done',
          text: `${projLabel}：任务已完成${timeSuffix}`,
          ttlMs: 10000
        };
        if (notify) {
          effect.sound = 'done';
          effect.notification = {
            title: `任务已完成：${session.projectName}`,
            body: session.lastUserInput
              ? `「${clipText(session.lastUserInput, 34)}」已完成${timeSuffix}。`
              : `本轮任务已全部完成${timeSuffix}。`
          };
        }
      }
    } else {
      return null;
    }

    this.sessions.set(conversationId, session);
    if (this.sessions.size > MAX_SESSIONS) {
      const keep = new Set(this.getSortedSessions().slice(0, MAX_SESSIONS).map((s) => s.conversationId));
      for (const id of this.sessions.keys()) {
        if (!keep.has(id)) this.sessions.delete(id);
      }
    }
    if (!skipSave) this.saveToDisk();
    return effect;
  }

  sweepStale(now = Date.now()) {
    let changed = false;
    for (const s of this.sessions.values()) {
      if (s.status === 'running' && now - (s.updatedAt || 0) > this.staleMs) {
        s.status = 'stale';
        s.phase = 'stale';
        s.updatedAt = now;
        changed = true;
      }
    }
    if (changed) this.saveToDisk();
    return changed;
  }

  markAllRead() {
    let changed = false;
    for (const s of this.sessions.values()) {
      if (s.unread) {
        s.unread = false;
        changed = true;
      }
    }
    if (changed) this.saveToDisk();
    return changed;
  }

  markRead(conversationId) {
    const s = this.sessions.get(conversationId);
    if (!s || !s.unread) return false;
    s.unread = false;
    this.saveToDisk();
    return true;
  }

  removeSession(conversationId) {
    const ok = this.sessions.delete(conversationId);
    if (ok) this.saveToDisk();
    return ok;
  }

  clearFinished() {
    let changed = false;
    for (const [id, s] of this.sessions.entries()) {
      if (s.status !== 'running' && s.status !== 'waiting_bg') {
        this.sessions.delete(id);
        changed = true;
      }
    }
    if (changed) this.saveToDisk();
    return changed;
  }

  getSortedSessions() {
    const weight = { running: 5, waiting_bg: 4, error: 3, done: 2, stale: 1, canceled: 0, idle: 0 };
    return Array.from(this.sessions.values()).sort((a, b) => {
      const aActive = a.status === 'running' || a.status === 'waiting_bg' ? 1 : 0;
      const bActive = b.status === 'running' || b.status === 'waiting_bg' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      const unreadDiff = (b.unread ? 1 : 0) - (a.unread ? 1 : 0);
      if (unreadDiff !== 0) return unreadDiff;
      const timeDiff = (b.updatedAt || 0) - (a.updatedAt || 0);
      if (timeDiff !== 0) return timeDiff;
      return (weight[b.status] || 0) - (weight[a.status] || 0);
    });
  }

  getSnapshot(now = Date.now()) {
    const sessions = this.getSortedSessions();
    let runningCount = 0;
    let waitingBgCount = 0;
    let unreadDoneCount = 0;
    let unreadErrorCount = 0;
    let staleCount = 0;
    let latestRunning = null;
    let latestWaitingBg = null;

    for (const s of sessions) {
      if (s.status === 'running') {
        runningCount += 1;
        if (!latestRunning || s.updatedAt > latestRunning.updatedAt) latestRunning = s;
      } else if (s.status === 'waiting_bg') {
        waitingBgCount += 1;
        if (!latestWaitingBg || s.updatedAt > latestWaitingBg.updatedAt) latestWaitingBg = s;
      } else if (s.status === 'done' && s.unread) {
        unreadDoneCount += 1;
      } else if (s.status === 'error' && s.unread) {
        unreadErrorCount += 1;
      } else if (s.status === 'stale') {
        staleCount += 1;
      }
    }

    const activeFlash = this.flash && this.flash.until > now ? this.flash : null;
    if (!activeFlash && this.flash) this.flash = null;

    let petMode = 'idle';
    let isSleepy = false;
    if (activeFlash) {
      petMode = activeFlash.mode;
    } else if (latestRunning) {
      const recentTool = latestRunning.lastToolAt && now - latestRunning.lastToolAt < WORKING_GRACE_MS;
      petMode = recentTool ? 'working' : 'thinking';
    } else if (latestWaitingBg) {
      petMode = 'thinking';
    } else if (
      unreadDoneCount === 0 &&
      unreadErrorCount === 0 &&
      now - this.lastActivityAt >= this.sleepAfterMs
    ) {
      isSleepy = true;
      petMode = 'sleep';
    }

    let statusText = '空闲待命';
    if (runningCount > 0) {
      statusText =
        runningCount === 1
          ? `${latestRunning.projectName} · ${latestRunning.lastToolSummary || '思考中'}`
          : `${runningCount} 个项目运行中`;
    } else if (waitingBgCount > 0) {
      statusText =
        waitingBgCount === 1
          ? `${latestWaitingBg.projectName} · 后台运行中`
          : `${waitingBgCount} 个后台任务运行中`;
    } else if (unreadErrorCount > 0) {
      statusText = `${unreadErrorCount} 个项目报错待查看`;
    } else if (unreadDoneCount > 0) {
      statusText = `${unreadDoneCount} 个项目已完成`;
    }

    return {
      now,
      petMode,
      isSleepy,
      isFlashActive: Boolean(activeFlash),
      statusText,
      counts: {
        total: sessions.length,
        running: runningCount,
        waitingBg: waitingBgCount,
        unreadDone: unreadDoneCount,
        unreadError: unreadErrorCount,
        stale: staleCount
      },
      sessions
    };
  }
}

module.exports = {
  StateStore,
  formatDuration,
  getReasonLabel,
  parseSlashCommand
};
