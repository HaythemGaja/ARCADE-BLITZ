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


---

# Second fresh-eyes pass (Ember, appended)

Fresh re-read of the whole tree after the F1-F14 pass above. The first
pass fixes were not redone. Six new defects were found, reproduced with
failing tests first, and fixed with the smallest correct change. No
redesign, no new features, no layout or content changes. No git
operations. No emulator.

## Fixes applied (G-series)

### G1. Stale selection survived into the next match (F1 class, new path)

`initBoard()` reset scores, pieces, turn, `extraTurn`, and `lastMove`,
but not `selected`/`validMoves`. Sequence: select a piece, pause, exit
to menu, start a new match. The stale selection and destination
highlights rendered in the fresh match, and clicking a stale highlight
executed the old move object on the new board (including a phantom
capture that decrements the opponent count without removing a piece).
Fix: clear `selected` and `validMoves` in `initBoard()`.
Pinned by test `G1` (pre-fix: stale `{r:5,c:4}` survived `initBoard()`).

### G2. Resuming from pause started the turn timer on the AI turn

`togglePause()` resume called `startTimer()` unconditionally. The timer
is deliberately stopped while the AI thinks (`triggerAITurn` stops it),
so pausing during the AI think and resuming restarted the clock against
the AI with whatever time remained (the human's leftover). Overtime
would deduct -5 from the AI score at <=5s, and at 0 `handleTimeout`
could flip the turn out from under the pending AI move.
Fix: on resume, skip `startTimer()` when `mode === 'ai' && turn === P2`;
the AI move path (`startTurn`/`resetTimer`) restarts the clock for the
human turn. PvP and human-turn resumes still restart the timer.
Pinned by test `G2` (pre-fix: 1 interval after resume on the AI turn).

### G3. Hint button could crash and stay disabled forever

`requestHint()` had no `isPlaying` guard (unlike `handleCellClick` and
`togglePause`) and restored the button/loader only on the success path.
If activated before any match (empty `gameState.board = []` — reachable
by keyboard focus under the menu overlay, which mouse users cannot
click through), `getBestMove` threw inside `getValidMoves`, rejecting
the async function and leaving the button disabled with the spinner
visible permanently.
Fix: early return when `!gameState.isPlaying`; compute the hint in
`try/catch/finally` so the button and loader are always restored and a
computation failure degrades to "No moves available."
Pinned by tests `G3a`, `G3b` (pre-fix: TypeError reading row 0 of the
empty board, button stuck).

### G4. installPWA rejected unhandled when prompt() threw (was N7)

If `deferredPrompt.prompt()` throws (already consumed/shown), the async
function rejected before cleanup: the stale prompt stayed set and the
INSTALL button stayed visible. First pass left this as minimal-diff;
fixed now because the cleanup is two lines.
Fix: wrap prompt + userChoice in `try/catch`; always clear
`deferredPrompt` and hide the button afterwards.
Pinned by tests `G4a` (throwing prompt) and `G4b` (happy-path regression).

### G5. Battle log grew without bound within a session

F13 cleared the log between matches, but entries accumulated forever
inside a match/session (one per move and timeout). Fix: cap retained
entries at 100 in `log()`, dropping the oldest; newest stays first.
Pinned by test `G5` (150 logs -> exactly 100 children, newest first).

### G6. Throwing AudioContext constructor could abort a move mid-execution

F6 made creation lazy and handled a missing `AudioContext`, but a
throwing constructor (restricted webview/embedded engines) propagated
out of `playTone` into `executeMove` after the board was mutated but
before scoring and the turn pass, aborting the move. Cosmetic sound
must never break play (same rationale as F6).
Fix: wrap creation/resume in `try/catch` and return silently on failure.
Pinned by test `G6` (throwing stub: `sfx.move()` contained, move and
turn flip still complete).

## Found, not fixed (mechanism stated)

- **N1 (extended) Speed bonus applies to every move, including retreat.**
  First pass N1 restated the formula ambiguity (`floor(timer)` points
  when a move lands with `timer > 5`). Corollary worth stating plainly:
  an early retreat scores `-10 + floor(timer)`, which is net positive
  at 15s left (+5) despite the "-10 Retreat" rules line. Changing the
  formula alters scoring balance, so it stays as-is; the overtime side
  matches the text exactly (F7).
- **N2 (updated) Privacy text vs code.** `privacy.html` still says local
  storage saves progress, settings, and high scores. Verified by grep:
  the code uses no `localStorage` anywhere (`index.html`, `sw.js`);
  match state is in-memory and reload loses it. One nuance since the
  first pass: the service worker (`sw.js`, F5) now uses Cache Storage
  for the app shell, so the policy's "browser cache" clause is partly
  accurate — but no progress/scores/settings are stored. Wiring storage
  is a new feature and rewriting the policy is a content change; both
  out of scope here. Left for an owner decision (wire it or fix text).
- **N3 CDN dependence (restated).** Tailwind Play CDN, FontAwesome CDN,
  and Google Fonts still require network; page loads disclose the
  device IP to those CDNs. Vendoring needs a build step. Unchanged.
- **N4 Pinch zoom disabled (restated).** `maximum-scale=1.0,
  user-scalable=no` remains. Accessibility cost, common game tradeoff.
  Owner decision; unchanged.
- **N5 Keyboard reach under overlays (extended).** Board cells remain
  mouse/touch divs with no keyboard or ARIA play (first pass N5). New
  detail: overlays block the mouse (inset-0, higher z-index), but
  opacity/pointer-events do not remove elements from the tab order, so
  keyboard focus can still reach controls under the main menu (for
  example START MATCH after it fades out) and the floating buttons
  under the ready/game-over overlays. G3 guards the one handler that
  crashed on that path (hint). A full fix needs `inert`/`visibility`
  handling plus a real-browser check; out of smallest-change scope.
- **N6 Variant rules (restated).** 8-direction steps and jumps, retreat
  -10, negative scores allowed, Hard AI depth 2. Matches the in-game
  Rules modal. Untouched.
- **Sideways-move cosmetics (new, harmless).** A sideways non-capture
  has empty `logMsg`, so the battle log shows a bare "Blue "/"Red "
  entry; a sideways move at <=5s left scores 0 and shows a white "0"
  floater. No gameplay effect. Fixing means changing log/floater
  wording (content), so left as-is.
- **Battle-log visibility classes (new, unverified).** The log pane
  carries both `hidden xl:block` and `flex flex-col`. Below xl, display
  depends on the generated-CSS order of `hidden` vs `flex` (Tailwind
  Play CDN runtime); at xl, `xl:block` may override `flex` and break
  the flex-column sizing. Needs a real browser to verify; layout
  changes are excluded from this pass. Found, not fixed.
- **Redundant renders (new, harmless).** The non-combo path in
  `executeMove` renders/updates HUD, calls `startTurn()`, then renders
  and updates HUD again. Correctness is fine (and F2 depends on the
  final render preceding the floating score); it is only wasted work.
  Left alone.
- **Hint race residual (cosmetic).** After G3, a move or timeout inside
  the 50 ms hint wait means the hint is computed for the new
  turn/board, and pausing in that window can leave highlights under
  the pause menu. Overlays self-remove after 2 s. No state corruption.
- **AI combo-gap clock (cosmetic).** In the AI capture-combo branch,
  `resetTimer()` starts the clock for ~800 ms until `triggerAITurn`
  stops it (display ticks 15.0 down to ~14.3 with no overlay shown).
  No scoring effect (overtime starts at <=5s). Left alone.
- **First-tone delay (restated from F6 mechanism).** `resume()` is
  still not awaited, so a first tone can be silent on some engines.
  Cosmetic; unchanged.
- **No `<noscript>` (new, minor).** Without JavaScript the menu
  buttons are dead and the board never renders. Noted only.
- **Restated OK (re-verified this pass).** All 28 distinct
  `getElementById` targets exist in the HTML (0 missing); all 11
  inline `onclick` handlers are defined; the only `innerHTML`
  assignments are clears (`= ''`), no interpolation remains; icons are
  exactly 192x192 and 512x512 RGBA; `manifest.json` parses; duplicate
  512px manifest entries (any + maskable) are valid; CRLF line endings
  in `index.html` preserved through edits (1027 CRLF, 0 bare LF);
  unused classes `tap-target`/`active-mode`, the duplicate `onclick`
  branch in `renderBoard`, and static `#go-title` text remain harmless.

## Tests (exact)

The harness from the first pass (`tests/arcade.test.mjs`, Node built-in
runner, no dependencies) was extended with 8 tests: G1, G2, G3a, G3b,
G4a, G4b, G5, G6. Two G-test harness-access bugs found and fixed during
verification (`byId.get` on elements the fixed code never creates;
switched those assertions to `document.getElementById`) affected only
the new tests, not the game.

Run from repo root (`ARCADE-BLITZ/`):

```
node --test tests/arcade.test.mjs
node --check sw.js
```

Environment observed: Node v24.21.0.

- Before G-fixes (new tests against first-pass code): **30 tests,
  23 pass, 7 fail.** The 7 failures were G1, G2, G3a, G3b, G4a, G5, G6,
  each with the mechanism above (G4b happy-path regression passed).
- After G-fixes: **30 tests, 30 pass, 0 fail.**
- `node --check sw.js`: OK (no output, exit 0).
- Inline game script extracted and `node --check`-ed: OK (exit 0).

There is still no other test/build command in this repo (no
`package.json`, Makefile, or CI config), so nothing else was run.

## Unverified (plainly)

- No browser run was made. Visual layout, Tailwind CDN class
  generation (including the battle-log display-class question and
  `animate-[pulse_2s_infinite]` keyframes), and real-device rendering
  were not observed.
- FontAwesome 6.0.0 renamed-icon aliases (`fa-user-friends`,
  `fa-arrows-alt`, `fa-times`) were not verified against the served
  CSS; if an alias is absent in 6.0.0 that icon silently does not
  render. Needs a browser/network check.
- No PWA install prompt, service-worker lifecycle, offline reload, or
  iOS Safari behavior was exercised in a real browser.
- No emulator was started (per brief). Touch behavior, AudioContext
  output on a real device, keyboard tab-order behavior, and
  performance were not measured.
- CDN reachability from any target network was not tested.
Verification here is headless logic tests plus static checks only.

## Files changed (second pass)

- Modified: `index.html` (G1-G6; CRLF endings preserved)
- Modified: `tests/arcade.test.mjs` (8 new tests, 22 -> 30)
- Modified: `CHANGES-EMBER.md` (this appended section; workspace-root
  copy kept in sync)
- Untouched: `sw.js`, `manifest.json`, `privacy.html`, `icon-192.png`,
  `icon-512.png`
- No credentials or keystores exist in the tree. Nothing was committed
  or pushed; no git remotes were touched.

---

# Targeted third pass (Ember, appended)

Scope restricted to three themes: clean-checkout buildability, README
accuracy, and game-logic defects a player can hit. Pass 1+2 fixes above
were not redone. Two defects cleared the bar; both were reproduced with
failing tests first. No redesign, no new features. No git operations.
No emulator.

## Fixes applied (H-series)

### H1. Stale AI turn could move on a restarted match

`triggerAITurn()` re-checked only `isPlaying` after its 800 ms think
wait (and the pause poll). Exiting to the menu and starting a new match
inside that window — pause → EXIT TO MENU → START MATCH → GO! during
the AI think, or the combo-gap `setTimeout(triggerAITurn, 800)` firing
after a restart — left a stale continuation that computed a P2 move on
the fresh board and executed it with `player = gameState.turn` (P1):
the P2 piece was removed, a P1 piece appeared on the destination, the
jumped P1 piece was deleted, and piece counts decremented the wrong
side. Observed pre-fix on a fresh board: `1` appeared at (4,3) while
the pieces at (2,3) and (3,3) vanished without the human moving.
Fix: guard at entry (`!isPlaying || mode !== 'ai' || turn !== P2`
returns before stopping the timer or showing the overlay) and the
same check after the waits (hides the overlay and returns). Legitimate
calls from `startTurn()` and the combo branch always have turn P2 in
AI mode, so normal play is unchanged.
Pinned by tests `H1a` (restart inside the think window) and `H1b`
(invocation on the human turn is a no-op).

### H2. No README; descriptions advertised a mechanic that does not exist

A clean checkout contained no `README.md`, so nothing documented how
to run the game (open `index.html`, or serve statically for PWA) or
how to run the tests. Separately, the meta description and
`manifest.json` description both promised "power-ups"; no power-up
mechanic exists in the rules or code (only timer bonuses/penalties,
captures, combos, and the hint button).
Fix: added `README.md` (entry point, static-server command, CDN and
http(s)/PWA limits, in-memory state, exact test commands, file list)
and changed both descriptions to "timer bonuses". The word "power-ups"
now appears nowhere in `index.html` or `manifest.json`.
Pinned by tests `H2a` and `H2b`.

## Found, not fixed (mechanism stated)

- **Privacy page unlinked in-game.** `privacy.html` exists and is in
  the service-worker app shell, but `index.html` contains no link to
  it (grep: no `privacy` reference), so players cannot reach it from
  the UI. The new `README.md` links the file list entry only. Adding
  an in-game link is a layout/content change for the owner. The
  policy-text vs code gap (no `localStorage` anywhere) is pass 1/2
  item N2, unchanged.
- **Keyboard-under-overlay extensions of pass 2 N5.** `launchGame()`
  does not hide the game-over, pause, or rules overlays, so keyboard
  activation of START MATCH beneath the game-over screen would leave
  GO! covered (recoverable via the visible MAIN MENU button). The
  timer tick checks the ready overlay and pause state but not the
  rules modal; for mouse users the rules are reachable only from the
  menu or pause, where the timer is already stopped, so this needs
  the keyboard path. The general fix (`inert`/visibility handling)
  still needs a real-browser check, as stated in pass 2. No change.
- **Restated OK (re-verified this pass).** Clean copy (game files +
  tests only, copied to a fresh directory) runs the full suite green
  and serves every local asset over HTTP (see Tests). Icons are
  exactly 192x192 and 512x512 RGBA (color type 6); `manifest.json`
  parses; all 28 distinct `getElementById` targets exist; all 11
  inline `onclick` handlers are defined; every local `src`/`href`
  target exists; `index.html` CRLF endings preserved (1028 CRLF,
  0 bare LF). No build step is needed to play, and the tests need
  only Node's built-in runner.

## Tests (exact)

The harness (`tests/arcade.test.mjs`, Node built-in runner, no
dependencies) was extended with 4 tests: H1a, H1b, H2a, H2b.

Run from repo root (`ARCADE-BLITZ/`):

```
node --test tests/arcade.test.mjs
node --check sw.js
```

Environment observed: Node v24.21.0.

- Before H-fixes (new tests against pass-2 code): **34 tests,
  30 pass, 4 fail** (H1a, H1b, H2a, H2b, each with the mechanism
  above; H1a/H1b showed the corrupted board verbatim).
- After H-fixes: **34 tests, 34 pass, 0 fail.**
- `node --check sw.js`: OK (exit 0). Inline game script extracted
  and `node --check`-ed: OK (exit 0).
- Clean-copy run (fresh directory with only the game files, icons,
  README, and tests): **34 tests, 34 pass, 0 fail**; `node --check
  sw.js` OK; headless HTTP serve smoke returned 200 for `/`,
  `/index.html`, `/manifest.json`, `/sw.js`, `/privacy.html`, both
  icons, `/README.md`, and the test file.
- One test-harness bug was found and fixed during verification
  (H1b read the thinking-overlay stub via the by-id map before the
  fixed code ever created it; switched to `getElementById`). It
  affected only the new test, not the game.

There is still no other test/build command in this repo (no
`package.json`, Makefile, or CI config), so nothing else was run.

## Unverified (plainly)

- No browser run was made. Visual layout, Tailwind CDN class
  generation, service-worker lifecycle/offline reload, PWA install
  prompt, and real-device touch/audio were not observed. The HTTP
  serve smoke above is a headless fetch only, not a browser check.
- Keyboard tab-order behavior under overlays was not exercised in a
  real browser; the N5-extension mechanisms above are code traces.
- No emulator was started (per brief). CDN reachability from any
  target network was not tested.
Verification here is headless logic tests plus static checks only.

## Files changed (third pass)

- Modified: `index.html` (H1 guards; meta description; CRLF preserved)
- Modified: `manifest.json` (description wording)
- Added: `README.md`
- Modified: `tests/arcade.test.mjs` (4 new tests, 30 -> 34)
- Modified: `CHANGES-EMBER.md` (this appended section; workspace-root
  copy kept in sync)
- Untouched: `sw.js`, `privacy.html`, `icon-192.png`, `icon-512.png`
- No credentials or keystores exist in the tree. Nothing was committed
  or pushed; no git remotes were touched.

---

# Fourth pass — performance and accessibility only (Ember, appended)

Scope restricted to measurable waste and unreachable controls. Pass 1-3
fixes above were not redone; their deferred accessibility items N4 (zoom
lock) and N5 (keyboard/ARIA, tab order under overlays) were re-measured
under this theme and are settled below (J1, J2, J3). Every fix was
reproduced with a failing test first. No redesign, no new game features:
keyboard operation completes the existing cell click controls, it adds
no capability a mouse user does not already have. The only visible
changes are same-hue shade steps on four controls with computed WCAG
contrast failures (J6) — disclosed here, each a one-token change if the
owner prefers the original shades. No git operations. No emulator.

Evidence baseline: grep of `index.html` found 0 occurrences of
`tabindex`, `aria-`, `inert`, `role=`, `onkeydown`, `focus-visible`,
`prefers-reduced-motion`, and 1 each of `maximum-scale` /
`user-scalable=no`. Contrast ratios were computed (WCAG relative
luminance) from the Tailwind palette hex values, which are the exact
rendered colours for the solid-background buttons. Timings below are
from the headless harness running the real game logic (DOM-light stub),
so AI/move-generation timings are real CPU costs; render timings are
structural counts, not browser paint times.

## Fixes applied (J-series)

### J1. Pinch zoom was disabled by the viewport meta (was N4)

`maximum-scale=1.0, user-scalable=no` removed every user's ability to
pinch-zoom the page — the low-vision path to reading the board.
Fix: viewport is now `width=device-width, initial-scale=1.0` only.
`touch-action: manipulation` on `body` still prevents double-tap zoom
delays on controls, and `#board` keeps `touch-action: none` (see
Found-not-fixed for the pinch-over-board residual).
Pinned by test `J1`.

### J2. The board was mouse-only; every cell is now keyboard-operable

Cells were `<div>`s with `onclick` only (64–100 per board): a keyboard
or switch user could not select a piece or move at all.
Fix in `renderBoard()`: roving tabindex (exactly one cell is the tab
stop, `kbCell`), `role="button"`, per-cell `aria-label` naming the
square and its content (`Row 6 column 5, blue piece, selected`,
`…, capture move`, `…, valid move`), and a `keydown` handler — Enter/
Space activates exactly like a click (`handleCellClick` guards already
cover paused/AI-turn/not-playing), arrow keys move focus one square
with edge clamping and move the roving stop with it. Because every
render destroys and recreates the cell nodes, `renderBoard()` captures
the focused cell's square before wiping and restores focus to the same
square afterwards, so Enter-select and Enter-move do not drop a
keyboard user back to the top of the page. Mouse/touch paths are
byte-identical (same classes, same `onclick` wiring). The board
container is a labelled group (`role="group"`, J10 label text names
the keys). One real-browser bug was caught in review before shipping
and fixed: the first version called `.includes()` on
`boardEl.children`, which is an `HTMLCollection` in browsers (no such
method — the test stub's array hid it); it now uses
`Array.from(boardEl.children).includes(...)`.
Pinned by tests `J2a` (one tab stop, roles, labels) and `J2b` (full
keyboard flow: focus, Enter select, arrows, edge clamp, Space move,
focus restored across rebuilds).

### J3. Opacity-hidden layers stayed in the tab order (extends pass-2 N5)

The main menu and game container hide with `opacity-0` +
`pointer-events-none` only, so their controls remained tabbable while
invisible (START MATCH under the faded menu; stale board cells under
the menu after exiting a match — now 100 potential stops with J2).
Fix: `inert` tracks those states. Initial HTML: `#game-container`,
`#btn-pause`, and `#btn-hint` start inert (covered by the menu at
load). `launchGame()` sets `main-menu` inert, clears inert on the
container and both floating buttons, and hides the rules/pause/
game-over overlays (pass 3 note: a keyboard-activated START MATCH
under the rules or game-over screen previously left GO! covered).
`showMainMenu()` reverses all of it. The modal overlays themselves
already used the `hidden` class (display:none removes them from tab
order); the inert state machine is only needed where hiding was
opacity-only. Engines without `inert` support ignore the
attribute/property and fall back to the prior behaviour.
Pinned by tests `J3a` (toggle behaviour + stale overlays hidden) and
`J3b` (initial HTML states, board group label).

### J4. Icon-only buttons had no accessible name

The rules-close button (× icon) had no text, `aria-label`, or `title`
— an unnamed control. The pause and hint buttons relied on `title`
alone, which is not a reliable accessible name.
Fix: `aria-label="Close rules"`, `aria-label="Pause Game"` (plus new
`id="btn-pause"`), `aria-label="Smart Hint"`; titles kept unchanged.
Pinned by test `J4`.

### J5. Selected mode/difficulty/size was colour-only

The pressed toggle was shown only by `bg-slate-700`/`text-white`
classes. Screen-reader and keyboard users got no selected state.
Fix: `aria-pressed` on all eight toggle buttons in the initial HTML
(PvP, Medium, 8x8 — the code defaults) and kept in sync by
`selectMode`/`selectDiff`/`selectSize`. Visual output unchanged.
Pinned by tests `J5a` (initial HTML) and `J5b` (selection updates).

### J6. Four controls failed computed WCAG contrast

Computed from palette hex (required: 4.5 normal text, 3.0 large text
≥24px/18.66px-bold, 3.0 non-text): white on `green-500` GO! = 2.28
(hover `green-400` = 1.74); white on `amber-500` hint icon = 2.15
(hover `amber-400` = 1.67); white on `emerald-600` RESUME/INSTALL =
3.77 (hover `emerald-500` = 2.54); `slate-500` battle-log timestamps
on the glass panel = 3.19. All other text pairs measured pass
(e.g. slate-400 on slate-900 = 6.96, blue-400 = 7.02, red-400 = 6.45,
timer emerald-400 = 9.29, white on blue-600 = 5.17, white on red-600
badge = 4.83, slate-400 on slate-800 = 5.71).
Fix (same hue, both states pass): GO! `green-500/400` →
`green-700` (5.02) / hover `green-600` (3.30, large text); hint
`amber-500/400` → `amber-700` (5.02) / hover `amber-600` (3.19);
RESUME + INSTALL `emerald-600/500` → `emerald-700` (5.48) / hover
`emerald-600`; log stamp `text-slate-500` → `text-slate-400` (5.92 on
the glass composite). Ratios are computed, not browser-sampled;
buttons are solid backgrounds so palette hex is the rendered colour,
while the timestamp ratio composites the glass over the body gradient.
Pinned by test `J6`.

### J7. Every normal move rendered the board twice (measured waste)

The non-combo branch of `executeMove` called `renderBoard()` +
`updateHUD()`, then the unconditional tail rendered and updated again
(pass 2 noted it as harmless; pass 4 measures it). Probe of the real
code counted 2 board clears (`innerHTML=''`) per normal move — on the
10x10 board that is 200 cell/piece node creations for one move.
Fix: removed the inner pair; `startTurn()` already updates the HUD
and the unconditional single render/update/floater sequence (which
F2 depends on) is unchanged. Combo and game-ending paths untouched.
Pinned by test `J7` (exactly 1 clear, turn passes, floater survives)
plus the F2 regression.

### J8. Timer repainted an identical className every 100 ms tick

`updateTimerVisuals()` assigned the same emerald class string on
every tick while timer > 5 (≈100 byte-identical assignments per
turn, measured: 100 sets over 100 ticks pre-fix) plus 50 identical
red ones in overtime.
Fix: cache the last-applied class (`lastTimerClass`); assign only on
zone change. Countdown text still updates every tick by design.
Pinned by test `J8` (1 assignment over 101 ticks through the zone
change; float drift puts the switch at tick 101, timer reading
5.0000000000000355 at tick 100 — pre-existing float behaviour, the
F7 tenths logic is untouched).

### J9. Infinite pulse animations ran regardless of motion preference; focus had no author style

`pulse-green`/`pulse-yellow` highlight animations, the ready-panel
pulse, and the CPU-thinking pulse ran unconditionally; focus
visibility relied entirely on UA defaults.
Fix: `@media (prefers-reduced-motion: reduce)` stops the pulse/float
animations and cell/piece transitions (the highlight dot, hint tint,
and floater remain statically visible; JS still removes floaters on
its 800 ms timer), and explicit `:focus-visible` outlines (amber,
3px) for cells (inset, so the board gap does not clip them) and
buttons. Spinner animations (`animate-spin` loaders) intentionally
left running — they are brief loading indicators.
Pinned by test `J9`.

### J10. Turn changes were never announced to screen readers

Turn flips (move, combo, timeout skip) only swapped badge text
visually. Now that the board is keyboard-operable (J2), a
screen-reader player still had no signal that the turn passed.
Fix: `#turn-badge` is `aria-live="polite"` (announces BLUE/RED TURN
and COMBO changes; repeated `updateHUD()` calls with unchanged text
announce nothing), `#timer-display` is explicitly `aria-live="off"`
(0.1 s countdown must not chatter), and the board group label now
reads "Checkers board. Arrow keys move between squares. Enter or
Space selects a piece or moves."
Pinned by test `J10`.

## Found, not fixed (mechanism stated)

- **CDN boot cost is the largest load waste (pass-1 N3, restated with
  mechanism).** `cdn.tailwindcss.com` (Play CDN — a runtime compiler
  that executes JS to generate CSS on every load), FontAwesome
  `all.min.css`, and a Google Fonts `@import` inside `<style>` carry
  the visual cost of the page; the game logic itself measured
  trivial (below). Replacing them with compiled/subset assets needs
  build tooling and a real-browser visual check, neither available
  in this headless pass; a mis-scanned utility class would leave
  controls unstyled. Left for an owner/build decision, as in pass 1.
- **AI and move generation are not waste (measured).**
  `getBestMove` at Hard depth 2 averaged 4.05 ms (8x8) / 7.00 ms
  (10x10) per call over 20 runs, `getValidMoves` 0.049/0.079 ms —
  both dwarfed by the deliberate 800 ms AI think delay. No change.
- **One full board rebuild per move remains.** J7 removed the
  duplicate; a single rebuild still recreates 64–100 cell nodes per
  move/select (stub render ≈0.21/0.33 ms). Incremental DOM diffing
  would be a redesign and cannot be verified headlessly.
- **Transient overlays still leave background controls tabbable.**
  Ready/pause/game-over/AI-thinking overlays use `hidden` for
  themselves, but the layers beneath (board roving cell, floating
  buttons) remain in the tab order while covered. Every handler
  guards its state (`isPlaying`, `isPaused`, AI-turn, ready-overlay
  checks — G3/H1), so activation underneath is a safe no-op, but
  focus can still land on a covered control during those transients,
  and focus is not auto-moved into an overlay when it opens (when
  the focused node becomes inert at launch, browsers drop focus to
  `body`). A complete inert/focus state machine across all overlays
  needs real-browser tab-order verification; not attempted here.
- **Pinch zoom starting on the board still does nothing.**
  `#board { touch-action: none; }` captures pinch gestures over
  most of the screen (gameplay intent; no drag handler actually
  uses it today). Pinch over HUD/menu areas now zooms (J1). The
  global `dblclick` preventDefault at the end of the script also
  still blocks double-tap/double-click zoom paths. Both left as
  game-intent behaviour; flagged for owner decision.
- **Small touch targets pass AA minimums, not AAA.** Difficulty/size
  buttons (`py-2 text-xs`, ≈32 px tall) and the rules-close icon
  button meet the WCAG 2.5.8 AA 24 px minimum but not 44 px guidance.
  Enlarging them is a layout change, out of scope. (Rendered px not
  measured in a browser.)
- **Pieces are distinguished by colour alone** (identical circles,
  blue vs red families). Cell `aria-label`s now announce the colour
  in words for assistive tech (J2a); a shape/pattern change would
  be a redesign.
- **Scores are not live-announced.** HUD score/piece counts are
  plain text readable in browse mode but have no live region;
  announcing every score tick (including 1-per-second overtime
  deductions) was judged chatter. Restated as a residual.
- **Pass 1–3 items unchanged:** N1 scoring-formula vs rules wording
  (incl. pass-2 retreat corollary), N2 privacy text vs no
  `localStorage`, N6 variant rules, pass-2 `<noscript>` absence,
  pass-3 privacy page unlinked in-game. None are performance or
  reachability defects under this pass's theme.
- **Restated OK (re-verified this pass).** All 34 pass 1–3 tests pass
  unmodified; CRLF endings preserved in `index.html` (1087 CRLF,
  0 bare LF); `manifest.json` untouched and parses; icons unchanged
  (192²/512²); no new files in the game tree; the only widened
  surface is test-stub support (`addEventListener`/`dispatch`,
  `setAttribute`/`getAttribute`, `focus`, `document.activeElement`)
  in `tests/arcade.test.mjs`, plus the J-tests.

## Tests (exact)

The harness (`tests/arcade.test.mjs`, Node built-in runner, no
dependencies) was extended with 13 tests: J1, J2a, J2b, J3a, J3b, J4,
J5a, J5b, J6, J7, J8, J9, J10.

Run from repo root (`ARCADE-BLITZ/`):

```
node --test tests/arcade.test.mjs
node --check sw.js
```

Environment observed: Node v24.21.0.

- Before J-fixes (first J batch against pass-3 code): **46 tests,
  34 pass, 12 fail** (J1–J9 batch, each failing on the mechanism
  above). J10 was added after a late review found the unannounced
  turn flip: **47 tests, 46 pass, 1 fail** pre-fix.
- After J-fixes: **47 tests, 47 pass, 0 fail.**
- `node --check sw.js`: OK (exit 0). Inline game script extracted
  and `node --check`-ed: OK (exit 0).
- Clean-copy run (fresh directory with only the game files, icons,
  README, and tests): **47 tests, 47 pass, 0 fail**, `node --check
  sw.js` OK, and a headless HTTP serve smoke returned 200 for `/`,
  `/index.html`, `/manifest.json`, `/sw.js`, `/privacy.html`, both
  icons, `/README.md`, and the test file.
- Test bugs found and fixed during verification (affected only the
  new tests, not the game): J2a label regex was case-sensitive
  (`row` vs the emitted `Row`); J8 assumed the timer zone switch at
  tick 100, but float drift reads 5.0000000000000355 there — switch
  is tick 101 (probe-printed); J6's first emerald assertion matched
  the substring inside the `hover:` token — changed to a
  space-boundary token check. The one game-code bug in this category
  (`HTMLCollection.includes`, J2) was caught by review, fixed before
  any run against it is claimed, and is documented under J2.

There is still no other test/build command in this repo (no
`package.json`, Makefile, or CI config), so nothing else was run.

## Unverified (plainly)

- No browser run was made. Keyboard focus behaviour, `inert`
  support/effects, `aria-live` announcements, `:focus-visible`
  rendering, the reduced-motion media query, pinch zoom, Tailwind
  CDN class generation for the J6 shade tokens, and real-device
  rendering/performance were not observed. Verification is headless
  logic tests, static checks, computed contrast ratios from palette
  hex, and timing probes on the stub harness only.
- Whether Tailwind Play CDN's generated preflight interacts with
  the author `:focus-visible` rules (specificity favours the author
  rules; injection order unverified), and whether the escaped
  arbitrary-value selector in the reduced-motion block matches the
  generated class in a real browser, were not exercised.
- `inert` in engines without support degrades to the prior
  tab-order behaviour (property assignment is a harmless expando);
  which target browsers lack it was not tested.
- Contrast for the glass-composited pairs (timestamps, labels)
  approximates the backdrop-blur gradient beneath the panel; solid
  button ratios are exact palette values.
- No emulator was started (per brief). CDN reachability/timing from
  any target network was not measured (a single HEAD probe confirmed
  the Tailwind CDN redirects to its versioned path; no load timing
  is claimed).

## Files changed (fourth pass)

- Modified: `index.html` (J1–J10; CRLF preserved, 1087 CRLF lines)
- Modified: `tests/arcade.test.mjs` (13 new tests, 34 -> 47; stub
  gains event/attribute/focus support)
- Modified: `CHANGES-EMBER.md` (this appended section; workspace-root
  copy kept in sync)
- Untouched: `sw.js`, `manifest.json`, `privacy.html`, `README.md`,
  `icon-192.png`, `icon-512.png` (no new game files added)
- No credentials or keystores exist in the tree. Nothing was committed
  or pushed; no git remotes were touched.
