# Perfecting pass — Arcade Blitz Checkers (Ember)

Fresh-eyes pass over the whole tree. Smallest correct fixes only.
No redesign, no new features, no layout or content changes.
No git operations were done. This workspace copy has no `.git`.

## What was read

- `index.html` (single-file game, inline CSS/JS, PWA)
- `manifest.json`, `privacy.html`
- `icon-192.png`, `icon-512.png` (verified: exactly 192x192 and 512x512 RGBA)
- No test harness, build file, or package manifest existed.

## Fixes applied

### F1. Stale selection after a capture combo (real exploit)

`executeMove` cleared `selected`/`validMoves` only on the normal-move
path. After a capture the extra-turn path kept the old selection and
old destination highlights. Clicking a stale highlight executed a move
from an empty square and could decrement the opponent count again.
Fix: clear `selected` and `validMoves` in the combo branch too.
Pinned by test `F1`.

### F2. Floating score text never showed; position ignored padding/gaps

`showFloatingText` ran before `renderBoard()`, and `renderBoard()` sets
`innerHTML=''`, so the `+N`/`-N` element was deleted in the same tick.
Spacing also used `offsetWidth/BOARD_SIZE`, ignoring board padding
(`p-2`) and `gap-0.5`, so text drifted off the destination cell.
Fix: call `showFloatingText` after the final render in `executeMove`
(so the game-ending move shows the end screen instead of a floater),
and position from the destination cell `offsetLeft`/`offsetTop`.
Pinned by test `F2`.

### F3. AI moved while paused; timer intervals could stack

`triggerAITurn` awaited 800 ms, then checked only `isPlaying`, not
`isPaused`. Pausing during the AI think let the AI move behind the
pause menu. That move called `startTimer()`, and resuming called
`startTimer()` again without stopping the first interval, so the
timer ran at double speed. The early return on exit-to-menu also
left the thinking overlay shown for the next match.
Fix: `startTimer()` stops any existing interval first;
`triggerAITurn()` waits (100 ms polls) while paused, re-checks
`isPlaying`, and re-hides the overlay on the exit path.
Pinned by tests `F3a`, `F3b`.

### F4. Blockade soft-lock: pieces but no legal move looped forever

Only elimination ended the game. A player with pieces but zero legal
moves (see `getValidMoves`) waited out the 15 s timer, skipped turn,
and looped forever. The AI evaluator already treats no-moves as a
loss (`±10000` in `minimax`), so this aligns the human path.
Fix: `startTurn()` ends the game when the player to move has no
moves; `triggerAITurn()` ends the game for that case instead of
skipping; `endGame(winnerOverride)` keeps the elimination path
unchanged when no override is passed.
Note: a capture always leaves the jumped-over cell empty and adjacent
to the landing cell, so a combo turn always has a continuation move.
No combo-cancel case is reachable and none was added.
Pinned by tests `F4`, `F4b`.

### F5. Service worker file missing

`index.html` registered `./sw.js`, but no such file existed. Chrome
install criteria need a registered worker, so the install button
could never appear; registration only logged a warning.
Fix: added minimal `sw.js` (network-first same-origin with app-shell
cache fallback; cross-origin CDN requests pass through). The game
still needs network for Tailwind/FontAwesome/fonts (see N3).
Pinned by test `statics: sw.js`, plus `node --check sw.js`.

### F6. AudioContext created eagerly at page load

Creating `AudioContext` before any user gesture leaves it suspended
and warns; on engines without Web Audio the constructor expression
throws and kills the whole game script. First tones could be lost
because `resume()` is async.
Fix: create lazily inside `playTone`, once, and return silently if
Web Audio is unavailable (sound is cosmetic; play must not break).
Pinned by test `F6`.

### F7. Turn timer drifted (151 ticks); overtime fired at wrong seconds

Floating-point `timer -= 0.1` from 15.0 hits about `3.6e-14`, not 0,
at tick 150. The turn therefore lasted 151 ticks (15.1 s). The
`Math.floor(timer*10) % 10` overtime check fired at 4, 3, 2, 1, ~0
instead of the documented 5, 4, 3, 2, 1 (total `-25` only by luck
of drift direction).
Fix: compute integer `tenths = Math.round(timer*10)` once per tick;
overtime `-5` when `tenths` is 50, 40, 30, 20, or 10; timeout at
`tenths <= 0` (exactly tick 150).
Pinned by test `F7`.

### F8. Dead simulation branch in `executeMove` mutated the live board

`executeMove(move, isSimulation)` maintained a simulation mode that
no caller used. If ever called with `true`, it would mutate the real
`gameState.board` (the real simulator is `simulateMove` on a clone).
Fix: removed the parameter and its branches. Callers already passed
one argument, so behavior is unchanged.
Pinned by test `statics: dead isSimulation` and the scoring regression.

### F9. Rules modal backdrop used off-scale opacity `/98`

Tailwind default opacity scale has no 98 step, so
`bg-slate-900/98` generates no background and the modal backdrop
would be transparent. Fix: `/95` (used by the other overlays).
Pinned by test `statics: theme-color`.

### F10. Head fixes: theme-color mismatch, missing favicon

Meta `theme-color` was `#0f172a` while `manifest.json` says
`#3b82f6`. Fix: meta now `#3b82f6` (manifest is the source of truth).
No `<link rel="icon">` existed, so browsers 404 on `/favicon.ico`.
Fix: link `icon-192.png` as favicon.
Pinned by test `statics: theme-color`.

### F11. Red HUD icon always showed a robot, even in PvP

Default mode is PvP, but `#p2-icon` was `fa-robot` and never updated.
Fix: HTML default is now `fa-user`; `selectMode` sets `fa-user` for
PvP and `fa-robot` for Vs CPU.
Pinned by tests `F11` and `statics: P2 icon`.

### F12. Inactive HUD panel kept the active shadow tint

`updateHUD` added `shadow-blue-500/20` / `shadow-red-500/20` to the
active panel but removed only `scale-105`/`shadow-lg` from the other.
Fix: also remove the counterpart shadow class.
Pinned by test `F12`.

### F13. Battle log kept entries from the previous match

Nothing cleared `#battle-log` between matches; it also grew without
bound during a session. Fix: `initBoard()` clears it before logging
the init entry.
Pinned by test `F13`.

### F14. Battle log built entries with `innerHTML` (latent injection)

Messages are internal strings today, so this was not exploitable.
Still, interpolating any future string into `innerHTML` is a trap.
Fix: build the entry with a `<span>` plus `document.createTextNode`.
Visual output is unchanged.
Pinned by test `F14`.

## Found, not fixed (mechanism stated)

- **N1 Speed-bonus formula vs rules wording.** Rules say
  “0s–10s Speed Bonus! +1 Pt/sec”. Code adds `floor(timer)` points
  when a move lands with `timer > 5` (so 5–15 points, larger the
  faster the move). Read literally, “+1/sec” over elapsed 0–10 s
  would reward slower moves, which contradicts “Speed Bonus”. The
  code reading (points for seconds remaining) is the playable one;
  only the magnitude range differs from the text. Changing it alters
  scoring balance, so it was left as-is and restated here. The
  overtime side now matches the text exactly (see F7). Test
  `executeMove forward scoring regression` pins current behavior:
  advance at 15.0 s left scores `+10 + 15 = 25`.
- **N2 Privacy text vs code (local storage).** `privacy.html` says
  the app uses local storage for progress/settings/scores. The code
  uses no `localStorage` at all; state is in-memory and reload loses
  the match. Adding persistence is a new feature, out of scope.
  Either wire storage later or correct the policy text.
- **N3 CDN dependence.** Styling/icons/fonts load from
  `cdn.tailwindcss.com` (Play CDN, which warns it is not for
  production), FontAwesome CDN, and Google Fonts. The game shell
  needs network for those even with the new service worker, and
  page loads disclose the device IP to those CDNs. Vendoring assets
  needs a build step; out of scope for this pass.
- **N4 Pinch zoom disabled.** Viewport sets `maximum-scale=1.0,
  user-scalable=no`. This blocks zoom (accessibility cost) but is a
  common intentional game tradeoff with `touch-action` handling.
  Left unchanged; flagging for an explicit owner decision.
- **N5 No keyboard or ARIA play.** Board cells are clickable divs
  only. Adding keyboard operation is a feature, out of scope.
- **N6 Variant rules restated (design, untouched).** Pieces move one
  square in any of 8 directions, including sideways/backwards onto
  light squares; captures jump two squares in any direction; retreat
  scores `-10`; scores can go negative. This differs from standard
  checkers but matches the in-game Rules modal. Hard AI searches
  depth 2 (shallow by design).
- **N7 `installPWA()` rejection edge.** If `deferredPrompt.prompt()`
  throws (for example already consumed), the async function rejects
  unhandled. Effect is console noise only; the button stays usable.
  Left as-is to keep the diff minimal.
- **Restated OK.** All 27 `getElementById` targets exist; all 11
  inline `onclick` handlers are defined; duplicate 512px manifest
  icon entries (any + maskable) are valid; CRLF line endings were
  preserved and are harmless; unused classes `tap-target` /
  `active-mode`, the duplicate `onclick` branch in `renderBoard`,
  and static `#go-title` text are harmless and left alone.

## Tests (exact)

No harness existed, so one was created:
`tests/arcade.test.mjs` (Node built-in test runner, no dependencies).
It loads the real inline script from `index.html` into a `vm`
sandbox with minimal DOM stubs and drives the real functions.

Run from repo root (`ARCADE-BLITZ/`):

```
node --test tests/arcade.test.mjs
node --check sw.js
```

Environment observed: Node v24.21.0.

- Before fixes: **22 tests, 6 pass, 16 fail.** The 6 passes were the
  regression pins (board setup counts 6/12/20 per side, move
  generation, simulation purity, evaluation, hard-AI capture choice,
  forward scoring). The 16 failures were the F1–F14 pins above.
- After fixes: **22 tests, 22 pass, 0 fail.**
- `node --check sw.js`: OK (no output, exit 0).

Two test-harness bugs were found and fixed during verification
(cross-realm `deepEqual` on sandbox objects; accessing the battle-log
stub before creation). They affected only the harness, not the game.

There is no other test/build command in this repo (no
`package.json`, Makefile, or CI config), so nothing else was run.

## Unverified (plainly)

- No browser run was made. Visual layout, Tailwind CDN class
  generation (including the `/95` reasoning in F9), and real-device
  rendering were not observed.
- No PWA install prompt, service-worker lifecycle, offline reload,
  or iOS Safari behavior was exercised in a real browser.
- No emulator was started (per brief). Touch behavior, AudioContext
  output on a real device, and performance were not measured.
- CDN reachability from any target network was not tested.
Verification here is headless logic tests plus static checks only.

## Files changed

- Modified: `index.html` (F1–F4, F6–F14)
- Added: `sw.js` (F5)
- Added: `tests/arcade.test.mjs` (new harness, 22 tests)
- Added: `CHANGES-EMBER.md` (this file, plus a copy at the workspace root)
- Untouched: `manifest.json`, `privacy.html`, `icon-192.png`, `icon-512.png`
- No credentials or keystores exist in the tree. Nothing was committed
  or pushed; no git remotes were touched.


