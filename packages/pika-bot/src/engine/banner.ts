/**
 * Pika-Bot — FCA-Prince Startup Banner
 * Developer: Prince Malhotra (@DEVLOPER-PRINCE)
 *
 * printBanner()      → writes to process.stdout (terminal)
 * getBannerString()  → returns raw ANSI string (for dashboard relay)
 *
 * Compact design — fits within ~42 chars so it never overflows
 * a narrow mobile console or a split-pane terminal.
 */

const R    = '\x1b[0m';
const B    = '\x1b[1m';
const D    = '\x1b[2m';

const PINK  = '\x1b[38;5;213m';
const CYAN  = '\x1b[38;5;51m';
const GOLD  = '\x1b[38;5;220m';
const WHT   = '\x1b[38;5;255m';
const PRP   = '\x1b[38;5;135m';
const LBLU  = '\x1b[38;5;117m';
const ORG   = '\x1b[38;5;214m';
const GRN   = '\x1b[38;5;118m';
const TEAL  = '\x1b[38;5;86m';
const MAG   = '\x1b[38;5;201m';

// Inner content width (chars between the ║ borders)
const W = 38;

function row(content: string): string {
  // Strip ANSI codes to measure visible length
  const visible = content.replace(/\x1b\[[0-9;]*m/g, '').length;
  const pad = Math.max(0, W - visible);
  return `${PRP}║${R}${content}${' '.repeat(pad)}${PRP}║${R}`;
}

function top():     string { return `${PRP}╔${'═'.repeat(W)}╗${R}`; }
function mid():     string { return `${PRP}╠${'═'.repeat(W)}╣${R}`; }
function bottom():  string { return `${PRP}╚${'═'.repeat(W)}╝${R}`; }
function blank():   string { return row(''); }

function buildLines(): string[] {
  return [
    '',
    top(),
    blank(),
    row(`  ${B}${PINK}⚡ FCA-PRINCE${R}  ${D}${WHT}Facebook Chat API${R}`),
    blank(),
    mid(),
    blank(),
    row(`  ${GOLD}Developer${R} ${WHT}:${R} ${B}${WHT}Prince Malhotra${R}`),
    row(`  ${GOLD}GitHub${R}    ${WHT}:${R} ${D}${CYAN}@DEVLOPER-PRINCE${R}`),
    blank(),
    mid(),
    blank(),
    row(`  ${GRN}★${R} ${WHT}FB Messenger   ${PRP}★${R} ${WHT}MQTT Real-time${R}`),
    row(`  ${TEAL}★${R} ${WHT}Multi-session  ${LBLU}★${R} ${WHT}Auto-reconnect${R}`),
    row(`  ${ORG}★${R} ${WHT}Group Support  ${MAG}★${R} ${WHT}Plaintext API${R}`),
    blank(),
    mid(),
    blank(),
    row(`  ${B}${PRP}[ FCA-PRINCE ]${R} ${GOLD}★${R} ${PINK}by Prince Malhotra${R}`),
    blank(),
    bottom(),
    '',
  ];
}

let _printed = false;

/** Prints the banner to process.stdout. Idempotent — runs only once per process. */
export function printBanner(): void {
  if (_printed) return;
  _printed = true;
  process.stdout.write(buildLines().join('\n') + '\n');
}

/** Returns the banner as a raw ANSI string (for forwarding to the dashboard console). */
export function getBannerString(): string {
  return buildLines().join('\n');
}
