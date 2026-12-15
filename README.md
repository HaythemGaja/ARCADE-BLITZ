# Arcade Blitz Checkers

Fast-paced arcade checkers for the browser: local PvP or Vs CPU
(Easy / Medium / Hard), 6x6, 8x8, or 10x10 grids, 15-second turns
with timer bonuses and penalties. Full rules are in the in-game
HOW TO PLAY screen.

## Play

No build step. Open `index.html` in a browser, or serve the folder
with any static file server:

```
python3 -m http.server 8000
```

Then visit http://localhost:8000/ .

Notes:

- An internet connection is needed for the CDN assets (Tailwind,
  FontAwesome, Google Fonts). Styling will not load offline.
- PWA install and the service worker (`sw.js`) need http(s)
  serving; opening the file directly still plays, but cannot
  install or work offline.
- Match state is kept in memory only. Reloading the page loses
  the current match.

## Tests

Requires Node.js with the built-in test runner (Node 18 or newer).
No dependencies to install — there is no `package.json`.

```
node --test tests/arcade.test.mjs
node --check sw.js
```

## Files

- `index.html` — the whole game (markup, styles, inline script)
- `sw.js` — service worker (network-first app-shell cache)
- `manifest.json` — PWA manifest
- `privacy.html` — privacy policy
- `icon-192.png`, `icon-512.png` — PWA icons
- `tests/arcade.test.mjs` — logic tests (Node built-in runner)
