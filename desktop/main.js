// Stack Tycoon desktop wrapper (Electron).
// Loads the same index.html as the web version, fully offline.
const T0 = Date.now(), UP0 = process.uptime(); // for the startup log below
const { app, BrowserWindow, Menu, session, shell, ipcMain, net } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const FONT_CSS = fs.readFileSync(path.join(__dirname, 'fonts.css'), 'utf8')
  .replaceAll('url(fonts/', 'url(' + new URL('fonts/', 'file://' + __dirname + '/').href);

// Startup log: how long each step of a launch takes, in startup-log.txt next to the
// save data (Windows: %APPDATA%\\Stack Tycoon). Only timings; the last 50 lines are kept.
const marks = [];
function mark(what) {
  marks.push(what + ' +' + (Date.now() - T0) + 'ms');
  if (what !== 'game shown') return;
  try {
    const f = path.join(app.getPath('userData'), 'startup-log.txt');
    const old = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).slice(-49) : [];
    old.push(new Date(T0).toISOString() + ' v' + app.getVersion() + ' ' + process.platform + ': process ' + Math.round(UP0 * 1000) + 'ms before main.js, ' + marks.join(', '));
    fs.writeFileSync(f, old.join('\n') + '\n');
  } catch {}
}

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
  win.once('ready-to-show', () => { mark('game shown'); win.show(); });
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

// Updates come from the GitHub releases page. At launch a small launcher window
// checks for one first: if there is, it downloads, installs silently and restarts
// the game, with no clicks. Offline or on error, the game just starts.
// While playing, new versions download in the background and the game offers a
// restart (they also install silently when the game is closed).
// macOS only lets apps signed with an Apple Developer certificate replace
// themselves, so the unsigned Mac build only checks: the game then offers a
// Download button that opens the release page.
const MANUAL = process.platform === 'darwin';
const RELEASES = 'https://github.com/Terjand/stack-tycoon/releases/latest';
let pendingUpdate = null, splash = null, gameStarted = false;
const updatesSupported = () => app.isPackaged && !(process.platform === 'linux' && !process.env.APPIMAGE);
const offerManual = version => { pendingUpdate = { version, manual: true }; if (win) win.webContents.send('update', pendingUpdate); };

function showSplash() {
  splash = new BrowserWindow({
    width: 380, height: 440, frame: false, resizable: false, maximizable: false, fullscreenable: false,
    center: true, show: false, backgroundColor: '#0b0d0f', title: 'Stack Tycoon',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'splash-preload.js') },
  });
  splash.once('ready-to-show', () => { mark('launcher shown'); if (splash) splash.show(); });
  splash.on('closed', () => { splash = null; if (!gameStarted) app.quit(); });
  splash.loadFile(path.join(__dirname, 'splash.html'), { query: { v: app.getVersion() } });
}
const splashState = s => { if (splash) splash.webContents.send('splash', s); };

// Opens the game; the launcher closes once the game window is on screen.
function startGame() {
  if (gameStarted) return;
  gameStarted = true;
  splashState({ state: 'starting' });
  createWindow();
  win.once('ready-to-show', () => { if (splash) splash.destroy(); });
}

function launch() {
  if (!updatesSupported()) { createWindow(); gameStarted = true; return; }
  const t0 = Date.now();
  autoUpdater.autoDownload = !MANUAL;
  autoUpdater.autoInstallOnAppQuit = !MANUAL;
  autoUpdater.on('error', e => {
    console.error('Update check failed:', e && e.message);
    if (!gameStarted) { splashState({ state: 'offline' }); setTimeout(startGame, 1200); }
  });
  autoUpdater.on('update-not-available', () => { mark('update check done'); if (!gameStarted) setTimeout(startGame, Math.max(0, 1200 - (Date.now() - t0))); });
  let skipAt = 0, version = '';
  autoUpdater.on('update-available', info => {
    version = info.version;
    if (MANUAL) { if (!gameStarted) startGame(); offerManual(version); return; }
    skipAt = Date.now() + 4000;                     // offer "Play now" if it takes a while
    if (!gameStarted) splashState({ state: 'downloading', version, percent: 0 });
  });
  autoUpdater.on('download-progress', p => {
    if (!gameStarted) splashState({ state: 'downloading', version, percent: p.percent, canSkip: Date.now() > skipAt });
  });
  autoUpdater.on('update-downloaded', info => {
    pendingUpdate = { version: info.version };
    if (!gameStarted) {                             // still at the launcher: install right away
      splashState({ state: 'installing' });
      setTimeout(() => autoUpdater.quitAndInstall(true, true), 600);
    } else if (win) win.webContents.send('update', pendingUpdate);
  });
  ipcMain.on('splash-play', startGame);

  showSplash();
  splashState({ state: 'checking' });
  setTimeout(() => { if (!gameStarted && !version) startGame(); }, 10000); // a slow check never blocks play
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 4 * 3600e3);
}
// Silent install, then the game starts again by itself.
ipcMain.on('update-restart', () => {
  if (!pendingUpdate) return;
  if (pendingUpdate.manual) shell.openExternal(RELEASES);
  else autoUpdater.quitAndInstall(true, true);
});

// The real time, read from GitHub's server clock, so changing the computer's
// clock or time zone gives no free time away. 0 when offline.
ipcMain.handle('net-time', async () => {
  try {
    const t0 = Date.now();
    const r = await net.fetch('https://api.github.com/', { method: 'HEAD', cache: 'no-store' });
    const d = Date.parse(r.headers.get('date'));
    return d > 0 ? d + 500 + (Date.now() - t0) / 2 : 0;
  } catch { return 0; }
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  mark('electron ready');
  // Fonts ship with the app; skip the web font request so the game works offline.
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['https://fonts.googleapis.com/*', 'https://fonts.gstatic.com/*'] },
    (_d, cb) => cb({ cancel: true })
  );
  buildMenu();
  launch();
  // Steam integration (steamworks.js: achievements, cloud saves) goes here when you're ready.
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin' && (gameStarted || !splash)) app.quit(); });
