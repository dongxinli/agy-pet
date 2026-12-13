'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agyMenu', {
  getInitial: () => ipcRenderer.invoke('menu:get-initial'),
  close: () => ipcRenderer.send('menu:close'),
  resize: (height) => ipcRenderer.send('menu:resize', height),
  dispatch: (payload) => ipcRenderer.send('menu:action', payload),
  onUpdate: (cb) => ipcRenderer.on('menu:update', (_evt, data) => cb(data))
});
