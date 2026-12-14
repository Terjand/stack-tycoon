// Gives the game page two safe hooks for updates, nothing else.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  onUpdate: cb => ipcRenderer.on('update', (_e, info) => cb(info)),
  restart: () => ipcRenderer.send('update-restart'),
});
