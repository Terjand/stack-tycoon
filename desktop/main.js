// Stack Tycoon desktop wrapper (Electron).
// Loads the same index.html as the web version, fully offline.
const { app, BrowserWindow, Menu, session, shell, ipcMain } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const FONT_CSS = fs.readFileSync(path.join(__dirname, 'fonts.css'), 'utf8')
  .replaceAll('url(fonts/', 'url(' + new URL('fonts/', 'file://' + __dirname + '/').href);

// One running copy only, so two windows never overwrite each other's save.
if (!app.requestSingleInstanceLock()) app.quit();

const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function loadBounds() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return {}; }
}
function saveBounds(win) {
  try {
    fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized(), full: win.isFullScreen() }));
  } catch {}
}

let win;
function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    width: b.width || 1280, height: b.height || 860, x: b.x, y: b.y,
    minWidth: 420, minHeight: 600,
    title: 'Stack Tycoon',
    backgroundColor: '#0b0d0f',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') },
  });
  if (b.max) win.maximize();
  if (b.full) win.setFullScreen(true);
  win.once('ready-to-show', () => win.show());
  win.webContents.on('dom-ready', () => win.webContents.insertCSS(FONT_CSS));
  win.webContents.on('did-finish-load', () => { if (pendingUpdate) win.webContents.send('update', pendingUpdate); });
  // Links to other sites open in the normal browser, never inside the game.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  win.on('close', () => saveBounds(win));
  win.loadFile(path.join(ROOT, 'index.html'));
}

function buildMenu() {
  const dev = !app.isPackaged;
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'Game', submenu: [{ role: 'reload', label: 'Restart game view' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'View', submenu: [
      { role: 'togglefullscreen' }, { type: 'separator' },
      { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
      ...(dev ? [{ type: 'separator' }, { role: 'toggleDevTools' }] : []),
    ] },
  ]));
}

// Updates come from the GitHub releases page. The new version downloads in the
// background; the game shows a restart button, and it also installs on quit.
let pendingUpdate = null;
function setupUpdates() {
  if (!app.isPackaged) return;                                // running from source
  if (process.platform === 'linux' && !process.env.APPIMAGE) return; // only the AppImage can replace itself
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', info => {
    pendingUpdate = { version: info.version };
    if (win) win.webContents.send('update', pendingUpdate);
  });
  autoUpdater.on('error', e => console.error('Update check failed:', e && e.message));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 4 * 3600e3);
}
ipcMain.on('update-restart', () => { if (pendingUpdate) autoUpdater.quitAndInstall(); });

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  // Fonts ship with the app; skip the web font request so the game works offline.
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['https://fonts.googleapis.com/*', 'https://fonts.gstatic.com/*'] },
    (_d, cb) => cb({ cancel: true })
  );
  buildMenu();
  createWindow();
  setupUpdates();
  // Steam integration (steamworks.js: achievements, cloud saves) goes here when you're ready.
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
