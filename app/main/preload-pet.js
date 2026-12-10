'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agyPet', {
  ready: () => ipcRenderer.send('pet:ready'),
  setBounds: (rect) => ipcRenderer.send('pet:set-bounds', rect),
  setInteractive: (interactive) => ipcRenderer.send('pet:set-interactive', Boolean(interactive)),
  setInputBusy: (busy) => ipcRenderer.send('pet:input-busy', Boolean(busy)),
  clickPet: () => ipcRenderer.send('pet:click'),
  togglePanel: () => ipcRenderer.send('pet:toggle-panel'),
  openContextMenu: () => ipcRenderer.send('pet:context-menu'),
  notifyClipEnded: () => ipcRenderer.send('pet:clip-ended'),
  acknowledgeBadge: () => ipcRenderer.send('pet:ack-badge'),
  onInit: (cb) => ipcRenderer.on('pet:init', (_evt, data) => cb(data)),
  onDisplays: (cb) => ipcRenderer.on('pet:displays', (_evt, data) => cb(data)),
  onState: (cb) => ipcRenderer.on('pet:state', (_evt, data) => cb(data)),
  onPack: (cb) => ipcRenderer.on('pet:pack', (_evt, data) => cb(data)),
  onSettings: (cb) => ipcRenderer.on('pet:settings', (_evt, data) => cb(data)),
  onBubble: (cb) => ipcRenderer.on('pet:bubble', (_evt, data) => cb(data)),
  onSound: (cb) => ipcRenderer.on('pet:sound', (_evt, data) => cb(data)),
  onCommand: (cb) => ipcRenderer.on('pet:command', (_evt, data) => cb(data)),
  onSnapshot: (cb) => ipcRenderer.on('pet:snapshot', (_evt, data) => cb(data)),
  onCursorGaze: (cb) => ipcRenderer.on('pet:cursor-gaze', (_evt, data) => cb(data))
});
