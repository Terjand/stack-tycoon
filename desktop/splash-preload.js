// Lets the launcher window receive update status and ask to start the game early.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('splash', {
  on: cb => ipcRenderer.on('splash', (_e, s) => cb(s)),
  play: () => ipcRenderer.send('splash-play'),
});
