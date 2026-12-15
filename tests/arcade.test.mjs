// Arcade Blitz Checkers - logic tests.
// No test harness existed in the repo; this file loads the inline game
// script from index.html into a vm sandbox with minimal DOM stubs and
// exercises the real functions. Run: node --test tests/arcade.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const indexHtml = readFileSync(join(root, 'index.html'), 'utf8');
const inlineScripts = [...indexHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const gameCode = inlineScripts[inlineScripts.length - 1];

// ---------- minimal DOM stub ----------
class El {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parent = null;
    this.style = {};
    this.dataset = {};
    this._cls = new Set();
    this._text = '';
    this._html = '';
    this.offsetWidth = 800;
    this.offsetLeft = 0;
    this.offsetTop = 0;
    this.onclick = null;
    this.disabled = false;
    const self = this;
    this.classList = {
      add: (...cs) => cs.forEach(c => self._cls.add(c)),
      remove: (...cs) => cs.forEach(c => self._cls.delete(c)),
      contains: c => self._cls.has(c),
      toggle: c => (self._cls.has(c) ? self._cls.delete(c) : self._cls.add(c)),
    };
  }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get innerText() { return this._text; }
  set innerText(v) { this._text = String(v); }
  get textContent() {
    let t = this._text;
    for (const ch of this.children) t += ch.textContent ?? '';
    return t;
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get innerHTML() { return this._html; }
  set innerHTML(v) {
    this._html = String(v);
    if (v === '') { this.children = []; this._text = ''; }
  }
  appendChild(ch) {
    ch.parent = this;
    this.children.push(ch);
    if (this._isBoard) {
      const size = globalThis.__testBoardSize ? globalThis.__testBoardSize() : 8;
      const idx = this.children.length - 1;
      ch.offsetLeft = (idx % size) * 100;
      ch.offsetTop = Math.floor(idx / size) * 100;
      ch.offsetWidth = 100;
    }
    return ch;
  }
  prepend(ch) { ch.parent = this; this.children.unshift(ch); }
  remove() {
    if (this.parent) {
      const i = this.parent.children.indexOf(this);
      if (i >= 0) this.parent.children.splice(i, 1);
      this.parent = null;
    }
  }
}

function loadGame() {
  const byId = new Map();
  const seed = {
    'ready-overlay': ['hidden'], 'pause-menu': ['hidden'],
    'game-over-screen': ['hidden'], 'rules-modal': ['hidden'],
    'ai-thinking': ['hidden'], 'main-menu': [],
    'game-container': ['opacity-0'], 'pwa-install-btn': ['hidden'],
    'hint-loader': ['hidden'], 'difficulty-select': ['hidden'],
  };
  const documentStub = {
    getElementById(id) {
      if (!byId.has(id)) {
        const el = new El('div');
        el.id = id;
        (seed[id] || []).forEach(c => el._cls.add(c));
        if (id === 'board') el._isBoard = true;
        byId.set(id, el);
      }
      return byId.get(id);
    },
    createElement: tag => new El(tag),
    createTextNode: t => ({ nodeType: 3, textContent: String(t), children: [], parent: null }),
    querySelectorAll(sel) {
      if (sel === '.diff-btn') return ['easy', 'medium', 'hard'].map(v => { const e = new El('button'); e.dataset.val = v; return e; });
      if (sel === '.size-btn') return [6, 8, 10].map(v => { const e = new El('button'); e.dataset.val = String(v); return e; });
      return [];
    },
    addEventListener() {},
  };
  const intervals = new Map();
  let nextIntervalId = 1;
  const timeouts = [];
  let timeoutSeq = 0;
  let audioConstructions = 0;
  class AudioContextStub {
    constructor() { audioConstructions++; this.state = 'running'; this.currentTime = 0; }
    createOscillator() { return { type: '', frequency: { setValueAtTime() {} }, connect() {}, start() {}, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
    resume() { return Promise.resolve(); }
  }
  const sandbox = {
    console, Date, Math, JSON, Promise,
    document: documentStub,
    navigator: {},
    setInterval: (cb) => { const id = nextIntervalId++; intervals.set(id, cb); return id; },
    clearInterval: (id) => { intervals.delete(id); },
    setTimeout: (fn) => { const id = ++timeoutSeq; timeouts.push({ id, fn }); return id; },
    clearTimeout: () => {},
  };
  sandbox.window = sandbox;
  sandbox.window.AudioContext = AudioContextStub;
  sandbox.window.addEventListener = () => {};
  sandbox.window.location = { protocol: 'http:' };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  const hook = '\n;globalThis.__api = {'
    + ' get state(){ return gameState; },'
    + ' setSize(v){ BOARD_SIZE = v; },'
    + ' getSize(){ return BOARD_SIZE; },'
    + ' playToneFn: playTone, sfxFn: sfx };';
  vm.runInContext(gameCode + hook, ctx, { filename: 'index.html.inline.js' });
  globalThis.__testBoardSize = () => sandbox.__api.getSize();
  const helpers = {
    sandbox, api: sandbox.__api, byId, intervals, timeouts,
    get audioConstructions() { return audioConstructions; },
    flushOneTimeout() { const t = timeouts.shift(); if (t) t.fn(); },
    flushAllTimeouts(limit = 50) { let n = 0; while (timeouts.length && n++ < limit) timeouts.shift().fn(); },
    resetState() {
      const s = sandbox.__api.state;
      s.board = []; s.turn = 1; s.mode = 'pvp'; s.difficulty = 'medium';
      s.scores = { 1: 0, 2: 0 }; s.pieces = { 1: 12, 2: 12 };
      s.selected = null; s.validMoves = []; s.timer = 15.0;
      s.timerInterval = null; s.isPlaying = true; s.isPaused = false;
      s.extraTurn = false; s.lastMove = null;
      intervals.clear(); timeouts.length = 0;
    },
    emptyBoard(size = 8) { return Array(size).fill(null).map(() => Array(size).fill(0)); },
  };
  return helpers;
}

// ---------- regression pins (pass before and after) ----------
test('initBoard piece counts for 6x6, 8x8, 10x10', () => {
  const g = loadGame();
  for (const [size, expected] of [[6, 6], [8, 12], [10, 20]]) {
    g.api.setSize(size);
    g.api.state.isPlaying = true;
    g.sandbox.__api.state.pieces = { 1: 0, 2: 0 };
    vm.runInContext('initBoard()', g.sandbox);
    assert.equal(g.api.state.pieces[1], expected, `${size}x${size} P1`);
    assert.equal(g.api.state.pieces[2], expected, `${size}x${size} P2`);
    assert.equal(g.api.state.scores[1], 0, `${size}x${size} score P1 reset`);
    assert.equal(g.api.state.scores[2], 0, `${size}x${size} score P2 reset`);
  }
});

test('getValidMoves: steps, captures, bounds', () => {
  const g = loadGame();
  g.api.setSize(8);
  const board = g.emptyBoard(8);
  board[4][3] = 1; board[3][3] = 2; // capture over (3,3) lands (2,3)
  g.api.state.board = board;
  const moves = vm.runInContext('getValidMoves(gameState.board, 1)', g.sandbox);
  const caps = moves.filter(m => m.type === 'capture');
  assert.equal(caps.length, 1);
  assert.deepEqual([caps[0].to.r, caps[0].to.c], [2, 3]);
  assert.deepEqual([caps[0].mid.r, caps[0].mid.c], [3, 3]);
  assert.ok(moves.some(m => m.type === 'move' && m.to.r === 5 && m.to.c === 3), 'backward step exists (variant)');
  const corner = g.emptyBoard(8); corner[0][0] = 1;
  g.api.state.board = corner;
  const cm = vm.runInContext('getValidMoves(gameState.board, 1)', g.sandbox);
  assert.equal(cm.length, 3, 'corner piece has 3 in-bounds steps');
});

test('simulateMove does not mutate source; capture removes mid', () => {
  const g = loadGame();
  g.api.setSize(8);
  const board = g.emptyBoard(8);
  board[4][3] = 1; board[3][3] = 2;
  const move = { from: { r: 4, c: 3 }, to: { r: 2, c: 3 }, type: 'capture', mid: { r: 3, c: 3 } };
  g.sandbox.__move = move; g.api.state.board = board;
  const nb = vm.runInContext('simulateMove(gameState.board, __move)', g.sandbox);
  assert.equal(board[4][3], 1, 'source unchanged');
  assert.equal(nb[2][3], 1); assert.equal(nb[4][3], 0); assert.equal(nb[3][3], 0);
});

test('evaluateBoardState is material-based and symmetric', () => {
  const g = loadGame();
  g.api.setSize(8);
  const empty = vm.runInContext('evaluateBoardState(' + JSON.stringify(g.emptyBoard(8)) + ', 1)', g.sandbox);
  assert.equal(empty, 0);
  const b = g.emptyBoard(8); b[4][4] = 1;
  g.api.state.board = b;
  const v1 = vm.runInContext('evaluateBoardState(gameState.board, 1)', g.sandbox);
  const v2 = vm.runInContext('evaluateBoardState(gameState.board, 2)', g.sandbox);
  assert.ok(v1 > 100); assert.ok(v2 < -100);
});

test('getBestMove prefers a capture (hard AI)', () => {
  const g = loadGame();
  g.api.setSize(8);
  const board = g.emptyBoard(8);
  board[2][3] = 2; board[3][3] = 1; // P2 jumps (3,3) -> (4,3)
  g.api.state.board = board;
  const best = vm.runInContext('getBestMove(gameState.board, 2, 2)', g.sandbox);
  assert.equal(best.type, 'capture');
  assert.deepEqual([best.to.r, best.to.c], [4, 3]);
});

test('executeMove forward scoring regression (advance + speed bonus as-is)', () => {
  const g = loadGame(); g.resetState();
  g.api.setSize(8);
  const board = g.emptyBoard(8); board[5][4] = 1; board[0][1] = 2;
  g.api.state.board = board; g.api.state.turn = 1; g.api.state.timer = 15.0;
  g.api.state.pieces = { 1: 1, 2: 1 };
  vm.runInContext('executeMove({from:{r:5,c:4}, to:{r:4,c:4}, type:"move"})', g.sandbox);
  // +10 advance, +floor(15) speed bonus = 25; turn passes to P2
  assert.equal(g.api.state.scores[1], 25);
  assert.equal(g.api.state.turn, 2);
});

// ---------- F1: stale selection after capture-combo ----------
test('F1: capture-combo clears stale selection and valid moves', () => {
  const g = loadGame(); g.resetState();
  g.api.setSize(8);
  const board = g.emptyBoard(8);
  board[5][4] = 1; board[4][4] = 2; board[1][1] = 2;
  g.api.state.board = board; g.api.state.turn = 1; g.api.state.timer = 15.0;
  g.api.state.pieces = { 1: 1, 2: 2 };
  g.api.state.selected = { r: 5, c: 4 };
  g.api.state.validMoves = vm.runInContext(
    'getValidMoves(gameState.board, 1).filter(m => m.from.r===5 && m.from.c===4)', g.sandbox);
  const cap = g.api.state.validMoves.find(m => m.type === 'capture');
  assert.ok(cap, 'capture available');
  vm.runInContext('executeMove(__cap)', Object.assign(g.sandbox, { __cap: cap }));
  assert.equal(g.api.state.board[3][4], 1, 'piece landed');
  assert.equal(g.api.state.board[4][4], 0, 'mid removed');
  assert.equal(g.api.state.extraTurn, true);
  assert.equal(g.api.state.selected, null, 'selection cleared during combo');
  assert.equal(g.api.state.validMoves.length, 0, 'stale highlights cleared during combo');
});

// ---------- F2: floating score survives render + positioned on cell ----------
test('F2: floating score text is not wiped by renderBoard', () => {
  const g = loadGame(); g.resetState();
  g.api.setSize(8);
  const board = g.emptyBoard(8); board[5][4] = 1; board[0][1] = 2;
  g.api.state.board = board; g.api.state.turn = 1; g.api.state.timer = 15.0;
  g.api.state.pieces = { 1: 1, 2: 1 };
  vm.runInContext('executeMove({from:{r:5,c:4}, to:{r:4,c:4}, type:"move"})', g.sandbox);
  const boardEl = g.byId.get('board');
  const floaters = boardEl.children.filter(ch => (ch.className || '').includes('floating-score'));
  assert.equal(floaters.length, 1, 'floating score remains after move renders');
  assert.match(floaters[0].innerText, /^\+\d+$/);
  // destination (4,4): stub assigns offsets by index row*8+col
  const cell = boardEl.children[4 * 8 + 4];
  assert.equal(parseFloat(floaters[0].style.left), cell.offsetLeft + cell.offsetWidth / 2 - 20);
  assert.equal(parseFloat(floaters[0].style.top), cell.offsetTop);
});

// ---------- F3: paused AI + idempotent timer ----------
test('F3a: startTimer never stacks intervals', () => {
  const g = loadGame(); g.resetState();
  vm.runInContext('startTimer(); startTimer(); startTimer();', g.sandbox);
  assert.equal(g.intervals.size, 1);
});

test('F3b: AI move waits while paused', async () => {
  const g = loadGame(); g.resetState();
  g.api.setSize(8);
  const board = g.emptyBoard(8); board[2][2] = 2; board[6][6] = 1;
  g.api.state.board = board; g.api.state.mode = 'ai'; g.api.state.turn = 2;
  g.api.state.isPlaying = true; g.api.state.isPaused = true;
  g.api.state.pieces = { 1: 1, 2: 1 };
  const before = JSON.stringify(g.api.state.board);
  const p = vm.runInContext('triggerAITurn()', g.sandbox);
  g.flushOneTimeout(); // resolve the 800ms think wait
  await new Promise(r => setImmediate(r));
  assert.equal(JSON.stringify(g.api.state.board), before, 'no move executed while paused');
  g.api.state.isPaused = false;
  g.flushAllTimeouts();
  await p;
  assert.notEqual(JSON.stringify(g.api.state.board), before, 'AI moves after resume');
});

// ---------- F4: blockade = loss (no soft-lock) ----------
function trappedBoard() {
  const b = Array(8).fill(null).map(() => Array(8).fill(0));
  b[0][0] = 1; // P1 fully trapped
  b[0][1] = 2; b[1][0] = 2; b[1][1] = 2;
  b[0][2] = 2; b[2][0] = 2; b[2][2] = 2;
  return b;
}
test('F4: player to move with pieces but no legal moves loses (startTurn)', () => {
  const g = loadGame(); g.resetState();
  g.api.setSize(8);
  g.api.state.board = trappedBoard();
  g.api.state.turn = 1; g.api.state.mode = 'pvp';
  g.api.state.pieces = { 1: 1, 2: 6 };
  vm.runInContext('startTurn()', g.sandbox);
  const over = g.byId.get('game-over-screen');
  assert.equal(over.classList.contains('hidden'), false, 'game over shown');
  assert.match(g.byId.get('go-message').innerText, /RED/, 'RED wins on blockade');
  assert.equal(g.api.state.isPlaying, false);
});

test('F4b: AI with no legal moves loses instead of skipping forever', async () => {
  const g = loadGame(); g.resetState();
  g.api.setSize(8);
  const b = trappedBoard().map(row => row.map(v => v === 1 ? 2 : v === 2 ? 1 : 0));
  // mirrored: P2 trapped at (0,0), P1 surrounding
  g.api.state.board = b; g.api.state.mode = 'ai'; g.api.state.turn = 2;
  g.api.state.isPlaying = true; g.api.state.isPaused = false;
  g.api.state.pieces = { 1: 6, 2: 1 };
  const p = vm.runInContext('triggerAITurn()', g.sandbox);
  g.flushAllTimeouts();
  await p;
  assert.equal(g.byId.get('game-over-screen').classList.contains('hidden'), false, 'game over shown');
  assert.match(g.byId.get('go-message').innerText, /BLUE/, 'BLUE wins on AI blockade');
});

// ---------- F7: deterministic 150-tick turn, overtime at 5..1 ----------
test('F7: turn is exactly 150 ticks; overtime -5 at timer 5,4,3,2,1 only', () => {
  const g = loadGame(); g.resetState();
  g.api.setSize(8);
  g.api.state.board = g.emptyBoard(8);
  g.api.state.board[5][4] = 1; g.api.state.board[2][3] = 2;
  g.api.state.turn = 1; g.api.state.mode = 'pvp'; g.api.state.pieces = { 1: 1, 2: 1 };
  vm.runInContext('resetTimer()', g.sandbox);
  const deductions = [];
  let ticks = 0; let prevScore = g.api.state.scores[1];
  while (g.api.state.turn === 1 && ticks < 300) {
    const cb = [...g.intervals.values()][0];
    assert.ok(cb, 'interval registered');
    cb();
    ticks++;
    if (g.api.state.scores[1] < prevScore) {
      deductions.push(Math.round(g.api.state.timer * 10));
      prevScore = g.api.state.scores[1];
    }
  }
  assert.equal(ticks, 150, 'timeout at exactly tick 150');
  assert.deepEqual(deductions, [50, 40, 30, 20, 10]);
  assert.equal(g.api.state.scores[1], -25);
});

// ---------- F6: lazy AudioContext ----------
test('F6: AudioContext created lazily on first sound, not at load', () => {
  const g = loadGame();
  assert.equal(g.audioConstructions, 0, 'no AudioContext at script load');
  vm.runInContext('sfx.move()', g.sandbox);
  assert.equal(g.audioConstructions, 1, 'created on first tone');
  vm.runInContext('sfx.move()', g.sandbox);
  assert.equal(g.audioConstructions, 1, 'reused thereafter');
});

// ---------- F11/F12/F13/F14: HUD + log ----------
test('F11: P2 HUD icon matches mode (user in PvP, robot vs CPU)', () => {
  const g = loadGame();
  vm.runInContext("selectMode('pvp')", g.sandbox);
  let icon = g.byId.get('p2-icon').className;
  assert.ok(icon.includes('fa-user') && !icon.includes('fa-robot'), `PvP icon user, got: ${icon}`);
  vm.runInContext("selectMode('ai')", g.sandbox);
  icon = g.byId.get('p2-icon').className;
  assert.ok(icon.includes('fa-robot'), `AI icon robot, got: ${icon}`);
});

test('F12: inactive HUD panel does not keep active shadow tint', () => {
  const g = loadGame(); g.resetState();
  g.api.state.turn = 1;
  vm.runInContext('updateHUD()', g.sandbox);
  assert.ok(g.byId.get('hud-p1').className.includes('shadow-blue'));
  g.api.state.turn = 2;
  vm.runInContext('updateHUD()', g.sandbox);
  assert.ok(!g.byId.get('hud-p1').className.includes('shadow-blue'), 'P1 shadow cleared when inactive');
  assert.ok(g.byId.get('hud-p2').className.includes('shadow-red'));
});

test('F13: initBoard clears previous match battle log', () => {
  const g = loadGame(); g.resetState();
  const logEl = g.sandbox.document.getElementById('battle-log');
  const junk = new El('div'); junk.innerText = 'old match entry';
  logEl.appendChild(junk);
  g.api.setSize(8);
  vm.runInContext('initBoard()', g.sandbox);
  assert.equal(logEl.children.length, 1, 'only the init entry remains');
  assert.match(logEl.children[0].textContent, /Match Initialized/);
});

test('F14: battle log renders message as text, not HTML', () => {
  const g = loadGame(); g.resetState();
  vm.runInContext("log('<img src=x onerror=alert(1)>')", g.sandbox);
  const entry = g.byId.get('battle-log').children[0];
  assert.equal(entry.innerHTML, '', 'innerHTML must not carry the message');
  assert.ok(entry.textContent.includes('<img'), 'message shown literally as text');
});

// ---------- statics: PWA shell + head fixes + dead code ----------
test('statics: sw.js exists, parses, and index registers it', async () => {
  const swPath = join(root, 'sw.js');
  assert.ok(existsSync(swPath), 'sw.js present (registration target)');
  const swCode = readFileSync(swPath, 'utf8');
  assert.doesNotThrow(() => new vm.Script(swCode), 'sw.js parses');
  assert.match(indexHtml, /serviceWorker\.register\('\.\/sw\.js'\)/);
});

test('statics: theme-color matches manifest; favicon linked; no off-scale /98', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
  const meta = indexHtml.match(/<meta name="theme-color" content="([^"]+)"/);
  assert.ok(meta, 'theme-color meta present');
  assert.equal(meta[1], manifest.theme_color, 'meta theme-color equals manifest theme_color');
  assert.match(indexHtml, /<link rel="icon"[^>]*icon-192\.png/, 'favicon link present');
  assert.ok(!indexHtml.includes('/98'), 'no /98 opacity modifier (off Tailwind scale)');
  assert.match(indexHtml, /bg-slate-900\/95/, 'rules modal backdrop uses in-scale opacity');
});

test('statics: dead isSimulation simulation branch removed', () => {
  assert.ok(!indexHtml.includes('isSimulation'), 'no isSimulation remnants');
});

test('statics: P2 icon default in HTML is fa-user (PvP default mode)', () => {
  const tag = indexHtml.match(/<i[^>]*id="p2-icon"[^>]*>/)?.[0] || '';
  assert.ok(tag.includes('fa-user'), `default p2 icon fa-user, got: ${tag}`);
});

// ---------- second pass (G1-G6) ----------

// G1: initBoard forgot to clear selection/validMoves; stale highlights from
// the previous match survived into the next one (same exploit class as F1,
// different path: select -> pause -> exit -> new match -> click stale cell).
test('G1: initBoard clears stale selection and valid moves from previous match', () => {
  const g = loadGame(); g.resetState();
  g.api.setSize(8);
  g.api.state.selected = { r: 5, c: 4 };
  g.api.state.validMoves = [
    { from: { r: 5, c: 4 }, to: { r: 3, c: 4 }, type: 'capture', mid: { r: 4, c: 4 } },
    { from: { r: 5, c: 4 }, to: { r: 5, c: 3 }, type: 'move' },
  ];
  vm.runInContext('initBoard()', g.sandbox);
  assert.equal(g.api.state.selected, null, 'stale selection cleared');
  assert.equal(g.api.state.validMoves.length, 0, 'stale valid moves cleared');
  vm.runInContext('renderBoard()', g.sandbox);
  const boardEl = g.byId.get('board');
  assert.ok(boardEl.children.every(ch => !ch.className.includes('highlight-move') && !ch.className.includes('highlight-capture')), 'no stale highlights rendered');
  assert.ok(boardEl.children.every(ch => ch.children.every(p => !p.className.includes('is-selected'))), 'no stale selected ring rendered');
});

// G2: togglePause resume called startTimer() unconditionally, including on
// the AI turn (timer is stopped while the AI thinks). Resuming from a pause
// during the AI think restarted the clock against the AI: overtime -5s at
// <=5s remaining, and at 0 a timeout could flip the turn out from under the
// pending AI move.
test('G2: resuming during AI turn does not start the turn timer', () => {
  let g = loadGame(); g.resetState();
  g.api.state.mode = 'ai'; g.api.state.turn = 2; g.api.state.isPlaying = true;
  vm.runInContext('togglePause()', g.sandbox);
  vm.runInContext('togglePause()', g.sandbox);
  assert.equal(g.intervals.size, 0, 'no timer running during AI turn after resume');

  g = loadGame(); g.resetState();
  g.api.state.mode = 'pvp'; g.api.state.turn = 2; g.api.state.isPlaying = true;
  vm.runInContext('togglePause()', g.sandbox);
  vm.runInContext('togglePause()', g.sandbox);
  assert.equal(g.intervals.size, 1, 'timer restarts on PvP resume');

  g = loadGame(); g.resetState();
  g.api.state.mode = 'ai'; g.api.state.turn = 1; g.api.state.isPlaying = true;
  vm.runInContext('togglePause()', g.sandbox);
  vm.runInContext('togglePause()', g.sandbox);
  assert.equal(g.intervals.size, 1, 'timer restarts on human-turn resume vs CPU');
});

// G3: requestHint had no isPlaying guard (unlike handleCellClick/togglePause)
// and restored the button/loader only on the success path. With no board
// initialized getBestMove throws, leaving the button disabled and the
// loader spinning forever (reachable by keyboard focus under the menu
// overlay, which mouse users cannot click through).
test('G3a: requestHint is a no-op before any match (no board, not playing)', async () => {
  const g = loadGame(); g.resetState();
  g.api.state.isPlaying = false;
  g.api.state.board = [];
  const p = vm.runInContext('requestHint()', g.sandbox);
  g.flushAllTimeouts();
  await p;
  assert.equal(g.sandbox.document.getElementById('btn-hint').disabled, false, 'hint button untouched');
  assert.ok(g.sandbox.document.getElementById('hint-loader').classList.contains('hidden'), 'loader stays hidden');
});

test('G3b: requestHint restores button/loader even when hint computation fails', async () => {
  const g = loadGame(); g.resetState();
  g.api.state.isPlaying = true;
  g.api.state.board = []; // pathological: playing but no board rows
  g.api.state.mode = 'pvp'; g.api.state.turn = 1; g.api.state.isPaused = false;
  const p = vm.runInContext('requestHint()', g.sandbox);
  g.flushAllTimeouts();
  await p;
  assert.equal(g.byId.get('btn-hint').disabled, false, 'button re-enabled');
  assert.ok(g.byId.get('hint-loader').classList.contains('hidden'), 'loader hidden again');
});

// G4: installPWA let a throwing prompt() reject unhandled and left the
// consumed deferred prompt and visible button behind (first pass N7).
test('G4a: installPWA cleans up when prompt() throws (already consumed)', async () => {
  const g = loadGame();
  const btn = g.sandbox.document.getElementById('pwa-install-btn');
  btn.classList.remove('hidden');
  g.sandbox.__dp = { prompt() { throw new Error('already shown'); }, userChoice: Promise.resolve({ outcome: 'accepted' }) };
  vm.runInContext('deferredPrompt = __dp', g.sandbox);
  await vm.runInContext('installPWA()', g.sandbox);
  assert.ok(btn.classList.contains('hidden'), 'install button hidden after failure');
  assert.equal(vm.runInContext('deferredPrompt === null', g.sandbox), true, 'deferred prompt cleared');
});

test('G4b: installPWA happy path clears prompt and hides button', async () => {
  const g = loadGame();
  const btn = g.sandbox.document.getElementById('pwa-install-btn');
  btn.classList.remove('hidden');
  let prompted = false;
  g.sandbox.__dp = { prompt() { prompted = true; }, userChoice: Promise.resolve({ outcome: 'accepted' }) };
  vm.runInContext('deferredPrompt = __dp', g.sandbox);
  await vm.runInContext('installPWA()', g.sandbox);
  assert.equal(prompted, true, 'prompt shown');
  assert.ok(btn.classList.contains('hidden'), 'install button hidden');
  assert.equal(vm.runInContext('deferredPrompt === null', g.sandbox), true, 'deferred prompt cleared');
});

// G5: battle log prepended without bound for the whole session (F13 bounded
// it only across matches). Cap retained entries; newest stays first.
test('G5: battle log keeps at most 100 entries', () => {
  const g = loadGame(); g.resetState();
  for (let i = 0; i < 150; i++) vm.runInContext(`log('entry ${i}')`, g.sandbox);
  const logEl = g.byId.get('battle-log');
  assert.equal(logEl.children.length, 100, 'oldest entries dropped');
  assert.match(logEl.children[0].textContent, /entry 149/, 'newest entry kept first');
});

// G6: playTone handled a missing AudioContext (F6) but not a throwing
// constructor. The throw propagated into executeMove after the board was
// mutated but before scoring/turn passed, aborting the move.
test('G6: throwing AudioContext constructor cannot break sound or moves', () => {
  const g = loadGame(); g.resetState();
  g.sandbox.AudioContext = class { constructor() { throw new Error('audio unavailable'); } };
  assert.doesNotThrow(() => vm.runInContext('sfx.move()', g.sandbox));
  g.api.setSize(8);
  const board = g.emptyBoard(8); board[5][4] = 1; board[0][1] = 2;
  g.api.state.board = board; g.api.state.turn = 1; g.api.state.timer = 15.0;
  g.api.state.pieces = { 1: 1, 2: 1 };
  vm.runInContext('executeMove({from:{r:5,c:4}, to:{r:4,c:4}, type:"move"})', g.sandbox);
  assert.equal(g.api.state.turn, 2, 'move completed despite audio failure');
});

// ---------- third pass (H-series: themes clean-checkout / README / hittable logic) ----------

// H1a: triggerAITurn only re-checked isPlaying after its think wait. Exiting
// to the menu and starting a new match inside that window (pause -> exit ->
// START MATCH -> GO! during the 800 ms AI think, or the scheduled combo-gap
// call) left a stale continuation that executed a P2 move object on the fresh
// board with player = gameState.turn (P1), corrupting pieces/scores.
test('H1a: stale AI turn cannot move on a restarted match', async () => {
  const g = loadGame(); g.resetState();
  g.api.setSize(8);
  const old = g.emptyBoard(8); old[2][3] = 2; old[6][6] = 1;
  g.api.state.board = old; g.api.state.mode = 'ai'; g.api.state.turn = 2;
  g.api.state.isPlaying = true; g.api.state.isPaused = false;
  g.api.state.difficulty = 'hard'; g.api.state.pieces = { 1: 1, 2: 1 };
  const p = vm.runInContext('triggerAITurn()', g.sandbox);
  // Restart a new match inside the think window: human (P1) to move again.
  const fresh = g.emptyBoard(8); fresh[2][3] = 2; fresh[3][3] = 1;
  g.api.state.board = fresh; g.api.state.turn = 1;
  g.api.state.isPlaying = true; g.api.state.pieces = { 1: 1, 2: 1 };
  const freshCopy = JSON.stringify(fresh);
  g.flushAllTimeouts();
  await p;
  assert.equal(JSON.stringify(g.api.state.board), freshCopy, 'stale AI move must not execute on the new board');
  assert.equal(g.api.state.pieces[1], 1);
  assert.equal(g.api.state.pieces[2], 1);
});

test('H1b: triggerAITurn invoked on the human turn is a no-op', async () => {
  const g = loadGame(); g.resetState();
  g.api.setSize(8);
  const board = g.emptyBoard(8); board[2][3] = 2; board[3][3] = 1;
  g.api.state.board = board; g.api.state.mode = 'ai'; g.api.state.turn = 1;
  g.api.state.isPlaying = true; g.api.state.isPaused = false;
  g.api.state.difficulty = 'hard'; g.api.state.pieces = { 1: 1, 2: 1 };
  const before = JSON.stringify(board);
  const p = vm.runInContext('triggerAITurn()', g.sandbox);
  g.flushAllTimeouts();
  await p;
  assert.equal(JSON.stringify(g.api.state.board), before, 'no move executed on the human turn');
  assert.ok(g.sandbox.document.getElementById('ai-thinking').classList.contains('hidden'), 'thinking overlay never shown');
});

// H2a: a clean checkout had no README, so nothing documents how to run the
// game (static file / local server for PWA) or how to run the tests.
test('H2a: README documents how to run the game and the tests', () => {
  const readmePath = join(root, 'README.md');
  assert.ok(existsSync(readmePath), 'README.md present for a clean checkout');
  const readme = readFileSync(readmePath, 'utf8');
  assert.match(readme, /index\.html/, 'README names the entry point');
  assert.match(readme, /node --test tests\/arcade\.test\.mjs/, 'README gives the exact test command');
});

// H2b: meta + manifest descriptions advertised "power-ups"; no power-up
// mechanic exists in the rules or code (only timer bonuses, captures, hint).
test('H2b: meta and manifest descriptions claim no power-ups', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
  assert.ok(!/power-?ups?/i.test(manifest.description), `manifest description accurate, got: ${manifest.description}`);
  const meta = indexHtml.match(/<meta name="description" content="([^"]+)"/);
  assert.ok(meta, 'meta description present');
  assert.ok(!/power-?ups?/i.test(meta[1]), `meta description accurate, got: ${meta[1]}`);
});
