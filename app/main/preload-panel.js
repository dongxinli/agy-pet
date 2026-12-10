'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agyPanel', {
  getInitial: () => ipcRenderer.invoke('panel:get-initial'),
  close: () => ipcRenderer.send('panel:close'),
  markAllRead: () => ipcRenderer.send('panel:mark-all-read'),
  markRead: (conversationId) => ipcRenderer.send('panel:mark-read', conversationId),
  removeSession: (conversationId) => ipcRenderer.send('panel:remove-session', conversationId),
  clearFinished: () => ipcRenderer.send('panel:clear-finished'),
  openWorkspace: (workspacePath) => ipcRenderer.send('panel:open-workspace', workspacePath),
  openPacksDir: () => ipcRenderer.send('panel:open-packs-dir'),
  simulate: (kind) => ipcRenderer.send('panel:simulate', kind),
  playAction: (actionId) => ipcRenderer.send('panel:play-action', actionId),
  onUpdate: (cb) => ipcRenderer.on('panel:update', (_evt, data) => cb(data))
});
