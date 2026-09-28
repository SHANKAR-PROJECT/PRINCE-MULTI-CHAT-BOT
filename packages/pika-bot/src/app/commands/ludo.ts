/**
 * ludo.ts — Turn-based Ludo game for 2–4 players in a group chat.
 *
 * Subcommands:
 *   ludo / ludo new      — Create a new game in this thread
 *   ludo join            — Join the waiting game
 *   ludo start           — Start the game (creator only, min 2 players)
 *   ludo roll            — Roll dice on your turn
 *   ludo move <1-4>      — Move a specific token after rolling
 *   ludo board           — Show current board
 *   ludo end             — End / cancel the game (creator only)
 *
 * Token legend:
 *   🏠 = in base  |  N = track position (0-51)  |  🏁N = home column  |  ✅ = home
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';
import {
  getGame,
  createGame,
  addPlayer,
  addCpuPlayers,
  deleteGame,
  rollDice,
  getMovableTokens,
  cpuChooseToken,
  moveToken,
  nextTurn,
  LUDO_COLORS,
  type LudoGame,
} from '@/app/lib/ludo-state.lib.js';
import { renderLudoImage } from '@/app/lib/ludo-image.lib.js';

// ── Config ────────────────────────────────────────────────────────────────────

export const config: CommandConfig = {
  name: 'ludo',
  aliases: ['ludogame'] as string[],
  version: '1.0.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description: '2–4 player turn-based Ludo game in group chat.',
  category: 'Games',
  usage: 'new | join | start | roll | move <1-4> | board | end',
  cooldown: 2,
  hasPrefix: true,
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function reply(ctx: AppCtx, message: string) {
  return ctx.chat.replyMessage({ style: MessageStyle.MARKDOWN, message });
}

async function replyWithBoard(ctx: AppCtx, message: string, game: LudoGame, diceRoll?: number) {
  try {
    const imgBuf = await renderLudoImage(game, diceRoll);
    await ctx.chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message,
      attachment: [{ name: 'ludo-board.png', stream: imgBuf }],
    });
  } catch {
    await ctx.chat.replyMessage({ style: MessageStyle.MARKDOWN, message });
  }
}

/**
 * Runs all consecutive CPU turns until a human player's turn or game ends.
 * Returns a log string of everything the CPU did.
 */
function runCpuTurns(game: LudoGame): string {
  const log: string[] = [];
  const MAX_TURNS = 40; // safety limit
  let turns = 0;

  while (turns++ < MAX_TURNS) {
    const cur = game.players[game.curIdx]!;
    if (!cur.isCpu || game.state !== 'playing') break;

    const c = LUDO_COLORS[cur.colorIdx];
    const rolled = rollDice();

    // 3 consecutive sixes guard
    if (rolled === 6) {
      game.consecutiveSixes++;
      if (game.consecutiveSixes >= 3) {
        const activeToken = cur.tokens.find((t) => t.pos !== -1 && t.pos !== 58);
        if (activeToken) activeToken.pos = -1;
        log.push(`${c.emoji} **${cur.name}**: 3 baar 6! ek token wapas base mein 😱`);
        game.consecutiveSixes = 0;
        nextTurn(game);
        continue;
      }
    } else {
      game.consecutiveSixes = 0;
    }

    game.lastRoll = rolled;
    game.rolled = true;

    const movable = getMovableTokens(cur, rolled);
    if (movable.length === 0) {
      log.push(`${c.emoji} **${cur.name}**: roll ${rolled} — koi move nahi 😔`);
      nextTurn(game);
      continue;
    }

    const chosen = cpuChooseToken(game, movable);
    const result = moveToken(game, chosen);

    let line = `${c.emoji} **${cur.name}**: roll **${rolled}** → T${chosen + 1} move kiya`;
    if (result?.captured) line += ` 💥 *${result.captured}* ka token base mein!`;
    if (result?.safe)     line += ` 🛡️`;
    if (result?.won)      line += `\n🏆 **${cur.name} JIT GAYA!** 🎉`;
    if (rolled === 6 && !result?.won) line += ` 🎉 bonus turn!`;
    log.push(line);

    if (result?.won || game.winner !== null) break;

    if (rolled === 6) {
      // bonus turn — same CPU plays again, reset rolled flag
      game.rolled = false;
      game.pendingTokens = [];
      game.lastRoll = 0;
    } else {
      nextTurn(game);
    }
  }

  return log.join('\n');
}

// ── Command handler ────────────────────────────────────────────────────────────

export const onCommand = async (ctx: AppCtx): Promise<void> => {
  const { event, user, args } = ctx;

  const threadID = event['threadID'] as string | undefined;
  const senderID = event['senderID'] as string | undefined;

  if (!threadID || !senderID) {
    await reply(ctx, '❌ Thread ya sender ID nahi mili.');
    return;
  }

  // Resolve sender name
  let senderName = 'Player';
  try {
    const info = await user.getInfo(senderID);
    senderName = info.name || senderName;
  } catch {
    try { senderName = await user.getName(senderID); } catch { /* keep default */ }
  }

  const sub = (args[0] ?? '').toLowerCase();

  // ── CREATE ──────────────────────────────────────────────────────────────────
  if (!sub || sub === 'new' || sub === 'create') {
    const existing = getGame(threadID);
    if (existing) {
      await replyWithBoard(ctx, '⚠️ Is group mein pehle se ek game chal raha hai!', existing);
      return;
    }
    const game = createGame(threadID, senderID, senderName);
    const c = LUDO_COLORS[0];
    await replyWithBoard(
      ctx,
      `🎮 **LUDO GAME** shuru ho raha hai!\n\n` +
      `${c.emoji} **${senderName}** ne game create kiya!\n\n` +
      `Join karne ke liye: \`ludo join\`\n` +
      `Game start karne ke liye (2-4 players): \`ludo start\``,
      game,
    );
    return;
  }

  // ── SOLO (vs CPU) ────────────────────────────────────────────────────────────
  if (sub === 'solo' || sub === 'cpu' || sub === 'vs') {
    const existing = getGame(threadID);
    if (existing) {
      await replyWithBoard(ctx, '⚠️ Is group mein pehle se ek game chal raha hai!', existing);
      return;
    }
    const cpuCount = Math.min(Math.max(parseInt(args[1] ?? '1', 10) || 1, 1), 3);
    const game = createGame(threadID, senderID, senderName);
    addCpuPlayers(game, cpuCount);
    game.state = 'playing';
    game.curIdx = 0;

    const cpuLabel = cpuCount === 1 ? '1 CPU' : `${cpuCount} CPUs`;
    const playerList = game.players
      .map((p) => `${LUDO_COLORS[p.colorIdx].emoji} ${p.name}`)
      .join('  |  ');

    await replyWithBoard(
      ctx,
      `🤖 **LUDO — SOLO MODE** (${cpuLabel} ke against)!\n\n` +
      `👥 ${playerList}\n\n` +
      `🔴 **${senderName}** pehle khelega — \`ludo roll\` karo!`,
      game,
    );
    return;
  }

  const game = getGame(threadID);

  // ── JOIN ────────────────────────────────────────────────────────────────────
  if (sub === 'join') {
    if (!game) {
      await reply(ctx, '❌ Koi game nahi chal raha! Pehle `ludo new` karo.');
      return;
    }
    if (game.state !== 'waiting') {
      await reply(ctx, '❌ Game already shuru ho gaya hai! Agli baar join karna.');
      return;
    }
    if (game.players.some((p) => p.id === senderID)) {
      await reply(ctx, '⚠️ Tum pehle se join kar chuke ho!');
      return;
    }
    const player = addPlayer(game, senderID, senderName);
    if (!player) {
      await reply(ctx, '❌ Game bhar gaya! Max 4 players allowed hain.');
      return;
    }
    const c = LUDO_COLORS[player.colorIdx];
    await replyWithBoard(ctx, `✅ ${c.emoji} **${senderName}** game mein join ho gaya!`, game);
    return;
  }

  // ── BOARD ───────────────────────────────────────────────────────────────────
  if (sub === 'board' || sub === 'status') {
    if (!game) {
      await reply(ctx, '❌ Koi game nahi chal raha! `ludo new` karo.');
      return;
    }
    await replyWithBoard(ctx, '📋 **Current Ludo Board**', game);
    return;
  }

  // ── END ─────────────────────────────────────────────────────────────────────
  if (sub === 'end' || sub === 'cancel' || sub === 'stop') {
    if (!game) {
      await reply(ctx, '❌ Koi game nahi chal raha.');
      return;
    }
    if (game.creatorID !== senderID) {
      await reply(ctx, '❌ Sirf game creator hi game band kar sakta hai.');
      return;
    }
    deleteGame(threadID);
    await reply(ctx, `🛑 **LUDO GAME** band kar diya gaya. Dobara khelna ho to \`ludo new\` karo!`);
    return;
  }

  // ── START ───────────────────────────────────────────────────────────────────
  if (sub === 'start') {
    if (!game) {
      await reply(ctx, '❌ Koi game nahi hai! Pehle `ludo new` karo.');
      return;
    }
    if (game.state !== 'waiting') {
      await reply(ctx, '⚠️ Game pehle se shuru hai!');
      return;
    }
    if (game.creatorID !== senderID) {
      await reply(ctx, '❌ Sirf game creator hi start kar sakta hai.');
      return;
    }
    if (game.players.length < 2) {
      await reply(ctx, '❌ Kam se kam **2 players** chahiye! Abhi sirf 1 hai.\nDusra bande ko `ludo join` karne bolo.');
      return;
    }
    game.state = 'playing';
    game.curIdx = 0;
    const first = game.players[0]!;
    const c = LUDO_COLORS[first.colorIdx];
    await replyWithBoard(
      ctx,
      `🚀 **LUDO GAME SHURU!** ${game.players.length} players ready!\n\n` +
      `${c.emoji} **${first.name}** pehle khelega — \`ludo roll\` karo!`,
      game,
    );
    return;
  }

  // ── Remaining commands require an active game ─────────────────────────────
  if (!game) {
    await reply(ctx, '❌ Koi game nahi chal raha! `ludo new` karo.');
    return;
  }
  if (game.state === 'ended') {
    const c = LUDO_COLORS[game.winner!.colorIdx];
    await reply(
      ctx,
      `🏆 Game already khatam ho gaya! **${c.emoji} ${game.winner!.name}** jeeta!\n` +
      `Naya game: \`ludo new\``,
    );
    return;
  }
  if (game.state !== 'playing') {
    await reply(ctx, '⚠️ Game abhi start nahi hua. Creator `ludo start` kare.');
    return;
  }

  const curPlayer = game.players[game.curIdx]!;

  // ── ROLL ────────────────────────────────────────────────────────────────────
  if (sub === 'roll') {
    if (curPlayer.id !== senderID) {
      const c = LUDO_COLORS[curPlayer.colorIdx];
      await reply(ctx, `⏳ Abhi **${c.emoji} ${curPlayer.name}** ki baari hai!`);
      return;
    }
    if (game.rolled) {
      await reply(ctx, '⚠️ Tum roll kar chuke ho! Pehle `ludo move` karo.');
      return;
    }

    // Roll dice
    const rolled = rollDice();

    // 3 consecutive sixes = first token back to base (cheat prevention)
    if (rolled === 6) {
      game.consecutiveSixes++;
      if (game.consecutiveSixes >= 3) {
        // Send first active token back to base
        const activeToken = curPlayer.tokens.find((t) => t.pos !== -1 && t.pos !== 58);
        if (activeToken) activeToken.pos = -1;
        game.consecutiveSixes = 0;
        nextTurn(game);
        await replyWithBoard(
          ctx,
          `😱 **${curPlayer.name}** ne **3 baar 6** nikala! Ek token wapas base mein gaya!\nAgli baari: **${LUDO_COLORS[game.players[game.curIdx]!.colorIdx].emoji} ${game.players[game.curIdx]!.name}**`,
          game,
          6,
        );
        return;
      }
    } else {
      game.consecutiveSixes = 0;
    }

    game.lastRoll = rolled;
    game.rolled = true;

    const movable = getMovableTokens(curPlayer, rolled);
    game.pendingTokens = movable;

    // No moves possible
    if (movable.length === 0) {
      nextTurn(game);
      const cpuLog = runCpuTurns(game);
      const next = game.players[game.curIdx]!;
      const nc = LUDO_COLORS[next.colorIdx];
      let msg = `🎲 **${curPlayer.name}** ka roll: **${rolled}**\n😔 Koi token move nahi — baari gayi!`;
      if (cpuLog) msg += `\n\n🤖 **CPU turns:**\n${cpuLog}`;
      if (game.winner === null) msg += `\n\n${nc.emoji} **${next.name}** ki baari — \`ludo roll\` karo!`;
      await replyWithBoard(ctx, msg, game, rolled);
      return;
    }

    // Exactly one move — auto-move
    if (movable.length === 1) {
      const result = moveToken(game, movable[0]!);
      if (!result) {
        nextTurn(game);
        runCpuTurns(game);
        await replyWithBoard(ctx, `🎲 Roll: **${rolled}** — move failed, agli baari.`, game, rolled);
        return;
      }

      let msg = `🎲 **${curPlayer.name}** ka roll: **${rolled}**\n`;
      msg += `➡️ Token T${movable[0]! + 1} move ho gaya!\n`;
      if (result.captured) msg += `💥 **${result.captured}** ka token base mein bhej diya! 😈\n`;
      if (result.safe) msg += `🛡️ Safe square pe land kiya!\n`;

      if (result.won) {
        const c = LUDO_COLORS[curPlayer.colorIdx];
        msg += `\n🏆 **${c.emoji} ${curPlayer.name} JIT GAYA!** 🎉🎉🎉\nNaya game: \`ludo new\``;
        await replyWithBoard(ctx, msg, game, rolled);
        return;
      }

      if (rolled === 6) {
        msg += `\n🎉 **6 aaya! Bonus turn** — \`ludo roll\` karo!`;
        game.rolled = false;
        game.pendingTokens = [];
      } else {
        nextTurn(game);
        const cpuLog = runCpuTurns(game);
        if (cpuLog) msg += `\n\n🤖 **CPU turns:**\n${cpuLog}`;
        if (game.winner === null) {
          const next = game.players[game.curIdx]!;
          const nc = LUDO_COLORS[next.colorIdx];
          msg += `\n\n${nc.emoji} **${next.name}** ki baari — \`ludo roll\` karo!`;
        }
      }

      await replyWithBoard(ctx, msg, game, rolled);
      return;
    }

    // Multiple moves possible — ask player to choose
    const tokenList = movable
      .map((i) => {
        const pos = curPlayer.tokens[i]!.pos;
        const posStr = pos === -1 ? 'base' : `pos ${pos}`;
        return `  \`ludo move ${i + 1}\` → T${i + 1} (${posStr})`;
      })
      .join('\n');

    await replyWithBoard(
      ctx,
      `🎲 **${curPlayer.name}** ka roll: **${rolled}**\n\nKaunsa token move karna hai?\n${tokenList}`,
      game,
      rolled,
    );
    return;
  }

  // ── MOVE ────────────────────────────────────────────────────────────────────
  if (sub === 'move') {
    if (curPlayer.id !== senderID) {
      const c = LUDO_COLORS[curPlayer.colorIdx];
      await reply(ctx, `⏳ Abhi **${c.emoji} ${curPlayer.name}** ki baari hai!`);
      return;
    }
    if (!game.rolled) {
      await reply(ctx, '⚠️ Pehle `ludo roll` karo!');
      return;
    }
    if (game.pendingTokens.length === 0) {
      await reply(ctx, '⚠️ Koi token choose karne wala nahi — already auto-moved ya koi option nahi.');
      return;
    }

    const tokenNum = parseInt(args[1] ?? '', 10);
    if (isNaN(tokenNum) || tokenNum < 1 || tokenNum > 4) {
      await reply(ctx, '❌ Token number 1 se 4 ke beech hona chahiye. Example: `ludo move 2`');
      return;
    }
    const tokenIdx = tokenNum - 1;

    if (!game.pendingTokens.includes(tokenIdx)) {
      const valid = game.pendingTokens.map((i) => i + 1).join(', ');
      await reply(ctx, `❌ T${tokenNum} move nahi ho sakta! Valid options: T${valid}`);
      return;
    }

    const result = moveToken(game, tokenIdx);
    if (!result) {
      await reply(ctx, '❌ Move invalid hai. Dobara try karo.');
      return;
    }

    let msg = `➡️ **${curPlayer.name}** ne T${tokenNum} move kiya (roll: **${game.lastRoll}**)!\n`;
    if (result.captured) msg += `💥 **${result.captured}** ka token base mein bhej diya! 😈\n`;
    if (result.safe) msg += `🛡️ Safe square pe land kiya!\n`;

    if (result.won) {
      const c = LUDO_COLORS[curPlayer.colorIdx];
      msg += `\n🏆 **${c.emoji} ${curPlayer.name} JIT GAYA!** 🎉🎉🎉\nNaya game: \`ludo new\``;
      await replyWithBoard(ctx, msg, game, game.lastRoll);
      return;
    }

    if (game.lastRoll === 6) {
      msg += `\n🎉 **6 tha! Bonus turn** — \`ludo roll\` karo!`;
      game.rolled = false;
      game.pendingTokens = [];
    } else {
      nextTurn(game);
      const cpuLog = runCpuTurns(game);
      if (cpuLog) msg += `\n\n🤖 **CPU turns:**\n${cpuLog}`;
      if (game.winner === null) {
        const next = game.players[game.curIdx]!;
        const nc = LUDO_COLORS[next.colorIdx];
        msg += `\n\n${nc.emoji} **${next.name}** ki baari — \`ludo roll\` karo!`;
      }
    }

    await replyWithBoard(ctx, msg, game, game.lastRoll);
    return;
  }

  // ── Unknown subcommand ─────────────────────────────────────────────────────
  await reply(
    ctx,
    `❓ **LUDO commands:**\n` +
    `  \`ludo new\`        — Naya multiplayer game banao\n` +
    `  \`ludo solo\`       — Akele CPU ke against khelo\n` +
    `  \`ludo solo 2\`     — 2 CPUs ke against khelo\n` +
    `  \`ludo solo 3\`     — 3 CPUs ke against khelo\n` +
    `  \`ludo join\`       — Game join karo\n` +
    `  \`ludo start\`      — Game shuru karo (creator)\n` +
    `  \`ludo roll\`       — Dice phenko\n` +
    `  \`ludo move 1-4\`   — Token move karo\n` +
    `  \`ludo board\`      — Board dekho\n` +
    `  \`ludo end\`        — Game band karo (creator)`,
  );
};
