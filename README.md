# Stack Tycoon

An IT-themed idle tycoon game. No ads, no purchases, no premium currency.

The game is two files: `core.js` holds the rules and numbers (no page code), and `index.html` is the interface. The web version and the desktop app both use them, so edit once and both get the change.

## Progression

Systems unlock one at a time, and each one boosts the ones before it. Times are from the balance simulator (an always-on bot playing well), so real players will take longer.

| System | Unlocks | Bot reaches it |
| --- | --- | --- |
| Businesses, sysadmins, upgrades | Start | |
| Patents (sell the company) | Earn $2.00 B in one era | first sale at ~2h 40m |
| R&D lab (research tree, automation) | First sale | ~2h |
| Contracts (reputation) | 5 sales | ~5h |
| IPO (shares, shareholder perks) | 1e19 patents in one era | ~1 day |
| Cluster (racks and cores) | First IPO | ~1 day |
| AI training (permanent model levels) | 3 IPOs | ~1.3 days |
| Singularity (third prestige) | Visible after 5 IPOs; triggers at $1e115 in one run | ~2 weeks |

## Balance simulator

```bash
node tools/sim.js 30          # play 30 days and print the key moments
node tools/sim.js 3 new verbose   # every sale
node tools/sim.js 2 old       # the 1.0.0 patent rules, for comparison
LEAD=1 node tools/sim.js 30   # which business leads, and how close the others are, per market phase
CON=1 node tools/sim.js 30    # how often contracts are delivered, and how much of their time they take
SEED=777 node tools/sim.js 30 # another random seed, to tell balance changes from luck
CAL=/tmp/nat.json node tools/sim.js 70 && python3 tools/market-cal.py /tmp/nat.json
                              # re-measure the market balancing table after changing businesses or upgrades
```

Tuning knobs are in the `T` object near the top of `core.js`.

## Desktop app (Electron)

```bash
npm install                      # first time only
node node_modules/electron/install.js   # first time only, if `npm start` says Electron failed to install
npm start                        # play the desktop version from source
npm run dist:linux               # build dist/Stack-Tycoon-<version>-x86_64.AppImage
npm run dist:win                 # Windows installer (on Windows; releases build it on GitHub instead)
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
| `core.js` | Game rules, numbers and state |
| `index.html` | The interface |
| `tools/sim.js` | Balance simulator |
| `desktop/main.js` | Electron window, menu, offline fonts, launcher and updates |
| `desktop/splash.html` | Launcher window: checks for, downloads and installs updates before the game opens (open it in a browser with `?demo=downloading-42` to preview a state) |
| `desktop/fonts.css`, `desktop/fonts/` | Bundled fonts and their licenses |
| `package.json` | Scripts and electron-builder settings |

## Releasing a new version (with auto-update)

1. Raise `"version"` in `package.json` (for example 1.2.0 → 1.2.1), and `VERSION` at the top of `core.js` to the same number (the game shows it; the release build stops if they differ).
2. Optionally write `release-notes/v1.2.1.md`; without it, GitHub writes notes from the commits.
3. Commit, then tag and push: `git tag v1.2.1 && git push origin main v1.2.1`.
4. GitHub Actions (`.github/workflows/release.yml`) builds the Windows installer, the Mac apps (Apple Silicon and Intel) and the Linux AppImage and publishes the release. To test a build without releasing, run the Release workflow from the Actions tab. Installed copies find it in the launcher on their next start, install it silently and open the game, with no clicks. While playing they check every 4 hours and offer a restart.

## Later: Steam

Not set up yet. When you're ready, Steam achievements and cloud saves hook in where `desktop/main.js` says "Steam integration".

Before a release, check that every page opens without errors:

    npx electron tools/check-pages.js
