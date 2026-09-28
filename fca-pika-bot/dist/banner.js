/**
 * FCA-PIKA-BOT — Stylish Console Banner
 * Developer: Prince Malhotra
 *
 * Prints once on first import. Uses ANSI escape codes for maximum compatibility
 * (no external chalk dependency needed at banner runtime).
 */
let _printed = false;
const R = '\x1b[0m'; // reset
const B = '\x1b[1m'; // bold
const D = '\x1b[2m'; // dim
// 256-colour foreground
const PINK = '\x1b[38;5;213m';
const MAG = '\x1b[38;5;201m';
const CYAN = '\x1b[38;5;51m';
const GOLD = '\x1b[38;5;220m';
const WHT = '\x1b[38;5;255m';
const PRP = '\x1b[38;5;135m';
const LBLU = '\x1b[38;5;117m';
const ORG = '\x1b[38;5;214m';
// Background
const BG = '\x1b[48;5;17m'; // deep navy
const BGR = '\x1b[49m';
/** Strip ANSI escape sequences to measure real printable width. */
function visLen(s) {
    // eslint-disable-next-line no-control-regex
    return s.replace(/\x1b\[[0-9;]*m/g, '').length;
}
const W = 60; // inner content width (between the ║ walls)
function centre(content) {
    const len = visLen(content);
    const pad = Math.max(0, W - len);
    const l = Math.floor(pad / 2);
    const r = pad - l;
    return `${BG}${PRP}║${BGR}${' '.repeat(l)}${content}${' '.repeat(r)}${BG}${PRP}║${R}`;
}
function bar(l, f, r) {
    return `${BG}${PRP}${l}${f.repeat(W + 2)}${r}${R}`;
}
export function printBanner() {
    if (_printed)
        return;
    _printed = true;
    const lines = [
        '',
        bar('╔', '═', '╗'),
        centre(''),
        centre(`${B}${PINK}  ███████╗ ██████╗ █████╗       ${MAG}██████╗  ██████╗ ████████╗  ${R}`),
        centre(`${B}${PINK}  ██╔════╝██╔════╝██╔══██╗      ${MAG}██╔══██╗██╔═══██╗╚══██╔══╝  ${R}`),
        centre(`${B}${PINK}  █████╗  ██║     ███████║      ${MAG}██████╔╝██║   ██║   ██║     ${R}`),
        centre(`${B}${PINK}  ██╔══╝  ██║     ██╔══██║      ${MAG}██╔══██╗██║   ██║   ██║     ${R}`),
        centre(`${B}${PINK}  ██║     ╚██████╗██║  ██║      ${MAG}██████╔╝╚██████╔╝   ██║     ${R}`),
        centre(`${B}${PINK}  ╚═╝      ╚═════╝╚═╝  ╚═╝      ${MAG}╚═════╝  ╚═════╝    ╚═╝     ${R}`),
        centre(''),
        centre(`${B}${LBLU}    ██████╗ ██╗██╗  ██╗ █████╗      ██████╗  ██████╗ ████████╗   ${R}`),
        centre(`${B}${LBLU}    ██╔══██╗██║██║ ██╔╝██╔══██╗     ██╔══██╗██╔═══██╗╚══██╔══╝   ${R}`),
        centre(`${B}${LBLU}    ██████╔╝██║█████╔╝ ███████║     ██████╔╝██║   ██║   ██║      ${R}`),
        centre(`${B}${LBLU}    ██╔═══╝ ██║██╔═██╗ ██╔══██║     ██╔══██╗██║   ██║   ██║      ${R}`),
        centre(`${B}${LBLU}    ██║     ██║██║  ██╗██║  ██║     ██████╔╝╚██████╔╝   ██║      ${R}`),
        centre(`${B}${LBLU}    ╚═╝     ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝     ╚═════╝  ╚═════╝    ╚═╝      ${R}`),
        centre(''),
        bar('╠', '═', '╣'),
        centre(''),
        centre(`${B}${ORG}DEVELOPER${R}`),
        centre(''),
        centre(`${B}${WHT}Prince Malhotra${R}`),
        centre(`${D}${CYAN}github.com/DEVLOPER-PRINCE${R}`),
        centre(''),
        bar('╠', '═', '╣'),
        centre(''),
        centre(`${D}${PINK}Multi-platform  ${WHT}|${CYAN}  E2EE Support  ${WHT}|${GOLD}  Advanced API${R}`),
        centre(`${D}${LBLU}FB Messenger  |  MQTT  |  Webhooks  |  Polling${R}`),
        centre(''),
        bar('╠', '═', '╣'),
        centre(''),
        centre(`${B}${PRP}[ FCA-PIKA-BOT ]  ${GOLD}DEVELOPER  ${PINK}PRINCE MALHOTRA${R}`),
        centre(''),
        bar('╚', '═', '╝'),
        '',
    ];
    process.stdout.write(lines.join('\n') + '\n');
}
// Auto-run on import — idempotent
printBanner();
//# sourceMappingURL=banner.js.map