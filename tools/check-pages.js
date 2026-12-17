// Opens the game in Electron, unlocks everything, visits every page and fails on any
// page error. Run before a release:  npx electron tools/check-pages.js
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'), os = require('os'), fs = require('fs');
app.disableHardwareAcceleration();
ipcMain.handle('net-time', async () => Date.now());
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'st-check-'))); // never touches a real save
  const w = new BrowserWindow({ show: false, width: 1300, height: 900, webPreferences: { offscreen: true, preload: path.join(__dirname, '..', 'desktop', 'preload.js') } });
  const errs = new Set();
  w.webContents.on('console-message', e => { const m = e.message || ''; if (/Uncaught|Error/.test(m)) errs.add(m + ' (line ' + e.lineNumber + ')'); });
  const ev = c => w.webContents.executeJavaScript(c), wait = ms => new Promise(r => setTimeout(r, ms));
  await w.loadFile(path.join(__dirname, '..', 'index.html')); await wait(1500);
  for (const setup of [
    'S.patents=1e12;S.runs=1;sync();0',                                                   // early game
    'S.runs=6;S.ipos=6;S.sing=1;S.patents=4e19;S.shares=50;S.sigma=5;S.racks=3;S.mv=1;S.tl=3;S.acq=4;S.qb=500;S.qa={shor:2,desk:1,pilot:1};S.owned.fill(30);S.mgr.fill(true);sync();0', // everything open
  ]) {
    await ev(setup); await wait(600);
    for (const v of ['biz', 'up', 'pat', 'rd', 'con', 'ipo', 'clu', 'ai', 'sing', 'acq', 'qc', 'mv', 'ms', 'ach', 'st']) {
      await ev(`document.getElementById('t-${v}').click();0`); await wait(400);
    }
  }
  console.log(errs.size ? 'PAGE ERRORS:\n' + [...errs].join('\n') : 'All pages OK');
  app.exit(errs.size ? 1 : 0);
});
