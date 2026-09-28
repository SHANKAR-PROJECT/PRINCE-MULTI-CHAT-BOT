/**
 * ludo-image.lib.ts
 * Generates a real Ludo board PNG image using SVG + sharp.
 *
 * Board: 15×15 grid, each cell = 40px → 600×600px canvas.
 */

import sharp from 'sharp';
import type { LudoGame } from './ludo-state.lib.js';
import { LUDO_COLORS } from './ludo-state.lib.js';

// ── Constants ─────────────────────────────────────────────────────────────────

const CELL = 40;          // px per grid cell
const COLS = 15;
const ROWS = 15;
const W    = CELL * COLS; // 600
const H    = CELL * ROWS; // 600

const COLOR_HEX = ['#E53935', '#1E88E5', '#43A047', '#F9A825'] as const;
const COLOR_DARK = ['#B71C1C', '#0D47A1', '#1B5E20', '#F57F17'] as const;
const COLOR_LIGHT = ['#FFCDD2', '#BBDEFB', '#C8E6C9', '#FFF9C4'] as const;
const TOKEN_STROKE = ['#7B0000', '#0A237F', '#1A3F00', '#7F6000'] as const;

// ── Main track cell coordinates [col, row] for positions 0–51 ─────────────────
// Clockwise from Red start (position 0)

const TRACK: [number, number][] = [
  [1,6],[2,6],[3,6],[4,6],[5,6],     // 0-4   Red straight (right)
  [6,5],[6,4],[6,3],[6,2],[6,1],     // 5-9   turn up
  [6,0],[7,0],[8,0],                 // 10-12 top edge
  [8,1],[8,2],[8,3],[8,4],[8,5],     // 13-17 Blue straight (down)
  [9,6],[10,6],[11,6],[12,6],[13,6], // 18-22 turn right
  [14,6],[14,7],[14,8],              // 23-25 right edge
  [13,8],[12,8],[11,8],[10,8],[9,8], // 26-30 Green straight (left)
  [8,9],[8,10],[8,11],[8,12],[8,13], // 31-35 turn down
  [8,14],[7,14],[6,14],              // 36-38 bottom edge
  [6,13],[6,12],[6,11],[6,10],[6,9], // 39-43 Yellow straight (up)
  [5,8],[4,8],[3,8],[2,8],[1,8],     // 44-48 turn left
  [0,8],[0,7],[0,6],                 // 49-51 left edge
];

// Home column [col, row] for relative positions 52–57 (each color's path to center)
const HOME_COLS: [number, number][][] = [
  [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],   // Red   (idx 0) — moves right on row 7
  [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],   // Blue  (idx 1) — moves down col 7
  [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]],// Green (idx 2) — moves left on row 7
  [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]],// Yellow(idx 3) — moves up col 7
];

// Absolute safe squares (star ⭐) on main track
const SAFE_ABS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// Home yard token slot positions (2×2 inside each yard's inner area) [col, row]
const YARD_SLOTS: [number, number][][] = [
  [[2,2],[3,2],[2,3],[3,3]],      // Red   yard (top-left)
  [[11,2],[12,2],[11,3],[12,3]],  // Blue  yard (top-right)
  [[11,11],[12,11],[11,12],[12,12]], // Green yard (bottom-right)
  [[2,11],[3,11],[2,12],[3,12]],  // Yellow yard (bottom-left)
];

// ── Helper: pixel center of a cell ───────────────────────────────────────────

function cx(col: number) { return col * CELL + CELL / 2; }
function cy(row: number) { return row * CELL + CELL / 2; }

// ── SVG primitives ────────────────────────────────────────────────────────────

function rect(x: number, y: number, w: number, h: number, fill: string, rx = 0, stroke = 'none', sw = 0) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${rx}" stroke="${stroke}" stroke-width="${sw}"/>`;
}

function circle(cx: number, cy: number, r: number, fill: string, stroke: string, sw: number) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
}

function text(x: number, y: number, content: string, size: number, fill = '#333', weight = 'normal', anchor = 'middle') {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" dominant-baseline="central" font-size="${size}" font-family="Arial,sans-serif" font-weight="${weight}" fill="${fill}">${content}</text>`;
}

// ── Board SVG builder ─────────────────────────────────────────────────────────

export async function renderLudoImage(game: LudoGame, diceRoll?: number): Promise<Buffer> {
  const parts: string[] = [];

  // Background
  parts.push(rect(0, 0, W, H, '#1a1a2e'));

  // ── Home Yards (6×6 corners) ─────────────────────────────────────────────
  const yards = [
    { col: 0, row: 0 },   // Red   top-left
    { col: 9, row: 0 },   // Blue  top-right
    { col: 9, row: 9 },   // Green bottom-right
    { col: 0, row: 9 },   // Yellow bottom-left
  ];
  for (let i = 0; i < 4; i++) {
    const { col, row } = yards[i]!;
    // Outer frame
    parts.push(rect(col * CELL, row * CELL, 6 * CELL, 6 * CELL, COLOR_HEX[i]!, 6));
    // Inner circle area
    const ic = (col + 3) * CELL;
    const ir = (row + 3) * CELL;
    parts.push(rect(col * CELL + 8, row * CELL + 8, 6 * CELL - 16, 6 * CELL - 16, COLOR_LIGHT[i]!, 4));
    // Circle slots for 4 tokens (empty circles)
    for (const [sc, sr] of YARD_SLOTS[i]!) {
      parts.push(circle(cx(sc), cy(sr), 14, '#ffffff66', COLOR_DARK[i]!, 2));
    }
  }

  // ── Main track cells ──────────────────────────────────────────────────────
  for (let pi = 0; pi < 52; pi++) {
    const [col, row] = TRACK[pi]!;
    const px = col * CELL;
    const py = row * CELL;

    // Determine cell color (starting squares are colored)
    let cellFill = '#FFFFFF';
    // Starting squares: pos 0=Red, 13=Blue, 26=Green, 39=Yellow
    if (pi === 0) cellFill = COLOR_LIGHT[0]!;
    else if (pi === 13) cellFill = COLOR_LIGHT[1]!;
    else if (pi === 26) cellFill = COLOR_LIGHT[2]!;
    else if (pi === 39) cellFill = COLOR_LIGHT[3]!;

    parts.push(rect(px + 1, py + 1, CELL - 2, CELL - 2, cellFill, 3, '#ccc', 1));

    // Safe square star
    if (SAFE_ABS.has(pi)) {
      parts.push(text(cx(col), cy(row), '★', 14, '#f59e0b', 'bold'));
    }

    // Position number (small)
    parts.push(text(cx(col) + 12, cy(row) - 12, String(pi), 7, '#999'));
  }

  // ── Home columns (colored path to center) ────────────────────────────────
  for (let ci = 0; ci < 4; ci++) {
    const cols = HOME_COLS[ci]!;
    for (const [col, row] of cols) {
      parts.push(rect(col * CELL + 1, row * CELL + 1, CELL - 2, CELL - 2, COLOR_LIGHT[ci]!, 3, COLOR_HEX[ci]!, 1.5));
    }
  }

  // ── Center square ────────────────────────────────────────────────────────
  // Triangle star pointing to each color
  const cx7 = 7 * CELL, cy7 = 7 * CELL;
  parts.push(rect(cx7 + 1, cy7 + 1, CELL - 2, CELL - 2, '#F5F5F5', 3));
  // 4 triangles (one per color) meeting in center
  const mid = cx7 + CELL / 2;
  const midY = cy7 + CELL / 2;
  parts.push(`<polygon points="${cx7 + 1},${cy7 + 1} ${mid},${midY} ${cx7 + CELL - 1},${cy7 + 1}" fill="${COLOR_HEX[1]}" opacity="0.7"/>`);
  parts.push(`<polygon points="${cx7 + CELL - 1},${cy7 + 1} ${mid},${midY} ${cx7 + CELL - 1},${cy7 + CELL - 1}" fill="${COLOR_HEX[2]}" opacity="0.7"/>`);
  parts.push(`<polygon points="${cx7 + 1},${cy7 + CELL - 1} ${mid},${midY} ${cx7 + CELL - 1},${cy7 + CELL - 1}" fill="${COLOR_HEX[3]}" opacity="0.7"/>`);
  parts.push(`<polygon points="${cx7 + 1},${cy7 + 1} ${mid},${midY} ${cx7 + 1},${cy7 + CELL - 1}" fill="${COLOR_HEX[0]}" opacity="0.7"/>`);

  // ── Tokens ────────────────────────────────────────────────────────────────
  // Track how many tokens share a cell (for offset rendering)
  const cellMap = new Map<string, { ci: number; ti: number }[]>();

  for (let pi = 0; pi < game.players.length; pi++) {
    const player = game.players[pi]!;
    const ci = player.colorIdx;

    for (let ti = 0; ti < player.tokens.length; ti++) {
      const pos = player.tokens[ti]!.pos;
      let key: string;

      if (pos === -1) {
        // In yard
        const [sc, sr] = YARD_SLOTS[ci]![ti]!;
        key = `y_${sc}_${sr}`;
        drawToken(parts, cx(sc), cy(sr), ci, ti, 1, 0);
        continue;
      }
      if (pos === 58) {
        // Finished — draw in center
        const offsets: [number, number][] = [[-7, -7], [7, -7], [-7, 7], [7, 7]];
        const off = offsets[ti] ?? [0, 0] as [number, number];
        drawToken(parts, mid + off[0], midY + off[1], ci, ti, 1, 0);
        continue;
      }
      if (pos >= 52 && pos <= 57) {
        // Home column
        const [hc, hr] = HOME_COLS[ci]![pos - 52]!;
        key = `h_${hc}_${hr}`;
      } else {
        // Main track — convert relative pos to absolute track index
        const absIdx = (LUDO_COLORS[ci]!.absStart + pos) % 52;
        key = `t_${absIdx}`;
      }

      if (!cellMap.has(key)) cellMap.set(key, []);
      cellMap.get(key)!.push({ ci, ti });
    }
  }

  // Render grouped tokens on track / home column with offsets
  for (const [key, entries] of cellMap) {
    const n = entries.length;
    let gridCoord: [number, number];

    if (key.startsWith('h_')) {
      const [, sc, sr] = key.split('_');
      gridCoord = [Number(sc), Number(sr)];
    } else {
      const absIdx = Number(key.split('_')[1]);
      gridCoord = TRACK[absIdx]!;
    }

    const bx = cx(gridCoord[0]);
    const by = cy(gridCoord[1]);

    const offsets = getOffsets(n);
    for (let k = 0; k < entries.length; k++) {
      const { ci, ti } = entries[k]!;
      const [ox, oy] = offsets[k]!;
      drawToken(parts, bx + ox, by + oy, ci, ti, n, k);
    }
  }

  // ── Dice display ──────────────────────────────────────────────────────────
  if (diceRoll !== undefined && diceRoll >= 1 && diceRoll <= 6) {
    parts.push(...diceSvg(diceRoll, W - 70, H - 70, 56));
  }

  // ── Player legend ─────────────────────────────────────────────────────────
  // Draw a small legend bar at the bottom of the board within a semi-transparent overlay
  // (we'll skip this to keep the board clean — info is in the text message)

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

// ── Token renderer ─────────────────────────────────────────────────────────────

function drawToken(parts: string[], x: number, y: number, colorIdx: number, tokenIdx: number, groupSize: number, rank: number) {
  const r = groupSize === 1 ? 13 : 9;
  // Shadow
  parts.push(circle(x + 1, y + 2, r, '#00000033', 'none', 0));
  // Body
  parts.push(circle(x, y, r, COLOR_HEX[colorIdx]!, TOKEN_STROKE[colorIdx]!, 2));
  // Shine
  parts.push(circle(x - r * 0.3, y - r * 0.3, r * 0.3, '#ffffff55', 'none', 0));
  // Token number (T1–T4)
  parts.push(text(x, y, `T${tokenIdx + 1}`, r < 10 ? 7 : 9, '#fff', 'bold'));
}

// ── Offsets for multiple tokens on same cell ──────────────────────────────────

function getOffsets(n: number): [number, number][] {
  if (n === 1) return [[0, 0]];
  if (n === 2) return [[-8, 0], [8, 0]];
  if (n === 3) return [[-10, 5], [10, 5], [0, -8]];
  return [[-8, -8], [8, -8], [-8, 8], [8, 8]];
}

// ── Dice SVG ──────────────────────────────────────────────────────────────────

function diceSvg(value: number, x: number, y: number, size: number): string[] {
  const parts: string[] = [];
  const s = size;
  const r = s / 2;
  // Dice background
  parts.push(rect(x, y, s, s, '#1e293b', 8, '#94a3b8', 2));
  parts.push(rect(x + 3, y + 3, s - 6, s - 6, value === 6 ? '#7c3aed' : '#0f172a', 5));

  const dotPositions: [number, number][][] = [
    [[0.5, 0.5]],
    [[0.25, 0.25], [0.75, 0.75]],
    [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
    [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]],
    [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
    [[0.25, 0.2], [0.75, 0.2], [0.25, 0.5], [0.75, 0.5], [0.25, 0.8], [0.75, 0.8]],
  ];

  const dots = dotPositions[value - 1] ?? [];
  const dotColor = value === 6 ? '#c4b5fd' : '#f1f5f9';
  for (const [dx, dy] of dots) {
    parts.push(circle(x + dx * s, y + dy * s, s * 0.1, dotColor, 'none', 0));
  }
  return parts;
}
