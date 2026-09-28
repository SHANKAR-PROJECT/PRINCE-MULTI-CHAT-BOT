/**
 * Ludo Game State Library
 *
 * Token position system:
 *   -1        = base (ghar / start pe)
 *   0 – 51    = main track (relative to player's starting square)
 *   52 – 57   = home column (6 squares before final home)
 *   58        = HOME — token finished
 *
 * Absolute starting squares on main track:
 *   Red   (idx 0) : abs 0
 *   Blue  (idx 1) : abs 13
 *   Green (idx 2) : abs 26
 *   Yellow(idx 3) : abs 39
 *
 * Safe absolute squares: 0, 8, 13, 21, 26, 34, 39, 47
 */

// ── Colour definitions ────────────────────────────────────────────────────────

export const LUDO_COLORS = [
  { name: 'Laal',  emoji: '🔴', absStart: 0  },
  { name: 'Neela', emoji: '🔵', absStart: 13 },
  { name: 'Hara',  emoji: '🟢', absStart: 26 },
  { name: 'Peela', emoji: '🟡', absStart: 39 },
] as const;

export type LudoColorIdx = 0 | 1 | 2 | 3;

const SAFE_ABS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// ── Types ─────────────────────────────────────────────────────────────────────

export interface LudoToken {
  pos: number;
}

export interface LudoPlayer {
  id: string;
  name: string;
  colorIdx: LudoColorIdx;
  tokens: LudoToken[];
  done: boolean;
  isCpu: boolean;
}

export interface LudoGame {
  threadID: string;
  creatorID: string;
  players: LudoPlayer[];
  curIdx: number;
  lastRoll: number;
  consecutiveSixes: number;
  pendingTokens: number[];
  rolled: boolean;
  state: 'waiting' | 'playing' | 'ended';
  winner: LudoPlayer | null;
  createdAt: number;
}

// ── In-memory store ────────────────────────────────────────────────────────────

const games = new Map<string, LudoGame>();

export function getGame(threadID: string): LudoGame | undefined {
  return games.get(threadID);
}

export function deleteGame(threadID: string): void {
  games.delete(threadID);
}

// ── Game creation ─────────────────────────────────────────────────────────────

export function createGame(
  threadID: string,
  creatorID: string,
  creatorName: string,
): LudoGame {
  const game: LudoGame = {
    threadID,
    creatorID,
    players: [makePlayer(creatorID, creatorName, 0)],
    curIdx: 0,
    lastRoll: 0,
    consecutiveSixes: 0,
    pendingTokens: [],
    rolled: false,
    state: 'waiting',
    winner: null,
    createdAt: Date.now(),
  };
  games.set(threadID, game);
  return game;
}

export function addPlayer(
  game: LudoGame,
  userID: string,
  userName: string,
): LudoPlayer | null {
  if (game.players.length >= 4) return null;
  if (game.players.some((p) => p.id === userID)) return null;
  const colorIdx = game.players.length as LudoColorIdx;
  const player = makePlayer(userID, userName, colorIdx);
  game.players.push(player);
  return player;
}

function makePlayer(id: string, name: string, colorIdx: LudoColorIdx, isCpu = false): LudoPlayer {
  return {
    id,
    name,
    colorIdx,
    tokens: [{ pos: -1 }, { pos: -1 }, { pos: -1 }, { pos: -1 }],
    done: false,
    isCpu,
  };
}

const CPU_NAMES = ['🤖 CPU-1', '🤖 CPU-2', '🤖 CPU-3'];
const CPU_ID_PREFIX = '__cpu__';

export function addCpuPlayers(game: LudoGame, count: number): void {
  for (let i = 0; i < count && game.players.length < 4; i++) {
    const colorIdx = game.players.length as LudoColorIdx;
    const name = CPU_NAMES[i] ?? `🤖 CPU-${i + 1}`;
    game.players.push(makePlayer(`${CPU_ID_PREFIX}${i}`, name, colorIdx, true));
  }
}

// ── CPU AI ─────────────────────────────────────────────────────────────────────

/**
 * CPU picks the best token to move from a list of movable token indices.
 *
 * Priority:
 *  1. Token that captures an opponent
 *  2. Token that reaches home (pos 58)
 *  3. Token coming out of base (pos -1 → 0) when roll is 6
 *  4. Token farthest along the track (highest pos)
 */
export function cpuChooseToken(game: LudoGame, movable: number[]): number {
  const player = game.players[game.curIdx]!;
  const roll = game.lastRoll;
  const colorInfo = LUDO_COLORS[player.colorIdx];

  // Build list of opponent tokens on the main track for capture check
  const opponentAbs = new Set<number>();
  for (const other of game.players) {
    if (other.id === player.id) continue;
    const oc = LUDO_COLORS[other.colorIdx];
    for (const ot of other.tokens) {
      if (ot.pos >= 0 && ot.pos <= 51) {
        opponentAbs.add((oc.absStart + ot.pos) % 52);
      }
    }
  }

  // 1. Can capture?
  for (const idx of movable) {
    const token = player.tokens[idx]!;
    if (token.pos === -1) continue;
    const newPos = token.pos + roll;
    if (newPos >= 0 && newPos <= 51) {
      const absPos = (colorInfo.absStart + newPos) % 52;
      if (opponentAbs.has(absPos) && !SAFE_ABS.has(absPos)) return idx;
    }
  }

  // 2. Can reach home exactly?
  for (const idx of movable) {
    const token = player.tokens[idx]!;
    if (token.pos !== -1 && token.pos + roll === 58) return idx;
  }

  // 3. Bring out from base when roll is 6?
  for (const idx of movable) {
    if (player.tokens[idx]!.pos === -1) return idx;
  }

  // 4. Move farthest token (highest pos)
  return movable.reduce((best, idx) => {
    const bPos = player.tokens[best]!.pos;
    const cPos = player.tokens[idx]!.pos;
    return cPos > bPos ? idx : best;
  }, movable[0]!);
}

// ── Core game logic ────────────────────────────────────────────────────────────

export function rollDice(): number {
  return Math.floor(Math.random() * 6) + 1;
}

/**
 * Returns indices (0-3) of tokens that can legally move with this roll.
 */
export function getMovableTokens(player: LudoPlayer, roll: number): number[] {
  const movable: number[] = [];
  for (let i = 0; i < 4; i++) {
    const pos = player.tokens[i]!.pos;
    if (pos === 58) continue;
    if (pos === -1) {
      if (roll === 6) movable.push(i);
    } else {
      if (pos + roll <= 58) movable.push(i);
    }
  }
  return movable;
}

export interface MoveResult {
  captured: string | null;
  won: boolean;
  safe: boolean;
}

/**
 * Moves the specified token using game.lastRoll.
 * Returns null if the move is invalid.
 */
export function moveToken(game: LudoGame, tokenIdx: number): MoveResult | null {
  const player = game.players[game.curIdx]!;
  const token = player.tokens[tokenIdx];
  if (!token) return null;

  const roll = game.lastRoll;
  const colorInfo = LUDO_COLORS[player.colorIdx];

  if (token.pos === -1) {
    if (roll !== 6) return null;
    token.pos = 0;
  } else {
    const newPos = token.pos + roll;
    if (newPos > 58) return null;
    token.pos = newPos;
  }

  // Check capture — only on main track (0-51)
  let capturedName: string | null = null;
  let landedSafe = false;

  if (token.pos >= 0 && token.pos <= 51) {
    const absPos = (colorInfo.absStart + token.pos) % 52;
    landedSafe = SAFE_ABS.has(absPos);

    if (!landedSafe) {
      for (const other of game.players) {
        if (other.id === player.id) continue;
        const otherColor = LUDO_COLORS[other.colorIdx];
        for (const ot of other.tokens) {
          if (ot.pos >= 0 && ot.pos <= 51) {
            const otherAbs = (otherColor.absStart + ot.pos) % 52;
            if (otherAbs === absPos) {
              ot.pos = -1;
              capturedName = other.name;
            }
          }
        }
      }
    }
  }

  // Check win
  const won = player.tokens.every((t) => t.pos === 58);
  if (won) {
    player.done = true;
    game.state = 'ended';
    game.winner = player;
  }

  return { captured: capturedName, won, safe: landedSafe };
}

/**
 * Advance turn to the next active player.
 * Call AFTER processing a non-6 roll move (or a skipped turn).
 */
export function nextTurn(game: LudoGame): void {
  game.rolled = false;
  game.pendingTokens = [];
  game.lastRoll = 0;
  game.consecutiveSixes = 0;

  const total = game.players.length;
  let next = (game.curIdx + 1) % total;
  let attempts = 0;
  while (game.players[next]!.done && attempts < total) {
    next = (next + 1) % total;
    attempts++;
  }
  game.curIdx = next;
}

// ── Board rendering ────────────────────────────────────────────────────────────

function tokenStr(t: LudoToken, idx: number): string {
  if (t.pos === -1)  return `T${idx + 1}:🏠`;
  if (t.pos === 58)  return `T${idx + 1}:✅`;
  if (t.pos >= 52)   return `T${idx + 1}:🏁${t.pos - 51}`;
  return `T${idx + 1}:${String(t.pos).padStart(2, ' ')}`;
}

export function renderBoard(game: LudoGame): string {
  const lines: string[] = [];

  if (game.state === 'waiting') {
    lines.push(`🎮 **LUDO GAME** — Khiladi ka intezaar hai...`);
    lines.push(`👥 Joined: **${game.players.length}/4** | Min 2 chahiye`);
  } else if (game.state === 'ended') {
    const c = LUDO_COLORS[game.winner!.colorIdx];
    lines.push(`🏆 **LUDO GAME — KHATAM!**`);
    lines.push(`🥇 Winner: ${c.emoji} **${game.winner!.name}** jeet gaya! 🎉`);
  } else {
    const cur = game.players[game.curIdx]!;
    const c = LUDO_COLORS[cur.colorIdx];
    lines.push(`🎲 **LUDO GAME**`);
    lines.push(`▶️ Baari: ${c.emoji} **${cur.name}**`);
    if (game.rolled && game.lastRoll) {
      const sixNote = game.lastRoll === 6 ? '  🎉 Bonus turn!' : '';
      lines.push(`🎲 Roll: **${game.lastRoll}**${sixNote}`);
    }
  }

  lines.push('');
  lines.push('──────────────────');
  for (const p of game.players) {
    const c = LUDO_COLORS[p.colorIdx];
    const tStr = p.tokens.map((t, i) => tokenStr(t, i)).join('  ');
    lines.push(`${c.emoji} **${p.name}**`);
    lines.push(`   ${tStr}`);
  }
  lines.push('──────────────────');
  lines.push('');

  if (game.state === 'waiting') {
    lines.push('📌 Join: `ludo join`');
    lines.push('▶️ Start (creator): `ludo start`');
  } else if (game.state === 'playing') {
    const cur = game.players[game.curIdx]!;
    if (!game.rolled) {
      lines.push(`🎲 **${cur.name}**, apni baari khelo: \`ludo roll\``);
    } else if (game.pendingTokens.length > 1) {
      lines.push(`🔢 **${cur.name}**, kaunsa token? \`ludo move 1\`–\`ludo move 4\``);
    } else if (game.pendingTokens.length === 0) {
      lines.push(`😔 Koi move nahi — agli baari jaati hai`);
    }
  }

  lines.push('');
  lines.push('_Legend: 🏠=base  ✅=home  🏁N=home col  N=track pos_');

  return lines.join('\n');
}
