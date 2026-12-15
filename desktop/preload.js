// Gives the game page safe hooks for updates and the real time, nothing else.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  onUpdate: cb => ipcRenderer.on('update', (_e, info) => cb(info)),
  restart: () => ipcRenderer.send('update-restart'),
  time: () => ipcRenderer.invoke('net-time'),
});
