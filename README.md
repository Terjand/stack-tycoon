# Stack Tycoon

An IT-themed idle tycoon game. No ads, no purchases, no premium currency.

`index.html` is the whole game. The web version and the desktop app both use this one file, so edit it once and both get the change.

## Desktop app (Electron)

```bash
npm install                      # first time only
node node_modules/electron/install.js   # first time only, if `npm start` says Electron failed to install
npm start                        # play the desktop version from source
npm run dist:linux               # build dist/Stack-Tycoon-<version>-x86_64.AppImage
npm run dist:win                 # Windows installer + zip (run on Windows, or on Linux with Wine installed)
npm run dist:mac                 # macOS .dmg (must run on a Mac)
```

- Runs fully offline: the Inter and Inter Tight fonts are bundled in `desktop/fonts` (SIL Open Font License, files included).
- Saves live in the app's own data folder (Linux: `~/.config/Stack Tycoon`). Use Stats → Copy save / Load pasted save to move progress between the web and desktop versions.
- The window remembers its size, position and fullscreen state. F11 toggles fullscreen.
- Only one copy runs at a time, so saves can't clash.
- `desktop/icon.svg` is the icon source; `desktop/icon.png` (1024 px) is what the builds use.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The game |
| `desktop/main.js` | Electron window, menu, offline fonts |
| `desktop/fonts.css`, `desktop/fonts/` | Bundled fonts and their licenses |
| `package.json` | Scripts and electron-builder settings |

## Later: Steam

Not set up yet. When you're ready, Steam achievements and cloud saves hook in where `desktop/main.js` says "Steam integration".
