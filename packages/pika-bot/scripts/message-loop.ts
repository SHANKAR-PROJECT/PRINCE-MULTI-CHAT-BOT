/**
 * message-loop.ts — Facebook Messenger Loop Message Sender
 *
 * Sends messages from a .txt file to a specific Facebook UID
 * in a continuous loop. Supports both E2EE and plain MQTT mode.
 *
 * Usage:
 *   tsx scripts/message-loop.ts <config-file.json>
 *
 * Example:
 *   tsx scripts/message-loop.ts scripts/my-config.json
 */

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

// ── WebSocket polyfill for Node.js 20 ────────────────────────────────────────
if (typeof globalThis.WebSocket === 'undefined') {
  const { default: WS } = await import('ws');
  (globalThis as any).WebSocket = WS;
}

// ── Config type ───────────────────────────────────────────────────────────────

interface Config {
  /** Facebook UID of the recipient */
  uid: string;
  /** Name to personalise each message — replaces {name} placeholder */
  name: string;
  /** Path to .txt file — one message per line */
  messages_file: string;
  /**
   * Facebook appstate — either:
   *   - A JSON string (the raw cookie array)
   *   - A path to a .json file containing the cookie array
   */
  appstate: string;
  /** Use E2EE (true) or plain MQTT (false). Default: true */
  use_e2ee?: boolean;
  /** Milliseconds to wait between messages. Default: 3000 */
  delay_ms?: number;
  /** Loop messages from start after reaching the end. Default: true */
  loop?: boolean;
  /** Stop after sending this many messages total. 0 = unlimited. Default: 0 */
  max_messages?: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function log(msg: string) {
  const time = new Date().toLocaleTimeString();
  console.log(`[${time}] ${msg}`);
}

function loadConfig(configPath: string): Config {
  const abs = path.resolve(configPath);
  if (!fs.existsSync(abs)) {
    console.error(`❌ Config file not found: ${abs}`);
    process.exit(1);
  }
  try {
    return JSON.parse(fs.readFileSync(abs, 'utf-8')) as Config;
  } catch {
    console.error(`❌ Config file is not valid JSON: ${abs}`);
    process.exit(1);
  }
}

function loadAppstate(appstateValue: string): string {
  // Check if it looks like a file path
  const trimmed = appstateValue.trim();
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) {
    // Treat as file path
    const abs = path.resolve(trimmed);
    if (!fs.existsSync(abs)) {
      console.error(`❌ Appstate file not found: ${abs}`);
      process.exit(1);
    }
    return fs.readFileSync(abs, 'utf-8').trim();
  }
  return trimmed;
}

function loadMessages(messagesFile: string, name: string): string[] {
  const abs = path.resolve(messagesFile);
  if (!fs.existsSync(abs)) {
    console.error(`❌ Messages file not found: ${abs}`);
    process.exit(1);
  }
  const raw = fs.readFileSync(abs, 'utf-8');
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((l) => l.replace(/\{name\}/gi, name));

  if (lines.length === 0) {
    console.error(`❌ Messages file is empty: ${abs}`);
    process.exit(1);
  }
  return lines;
}

// ── Interactive config builder (if no file passed) ────────────────────────────

async function promptConfig(): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q: string): Promise<string> =>
    new Promise((r) => rl.question(q, r));

  console.log('\n╔══════════════════════════════════════════╗');
  console.log('║      Facebook Message Loop — Setup       ║');
  console.log('╚══════════════════════════════════════════╝\n');

  const uid           = (await ask('🔵 Recipient UID         : ')).trim();
  const name          = (await ask('🔵 Recipient Name        : ')).trim();
  const messages_file = (await ask('🔵 Messages .txt file    : ')).trim();
  const appstate      = (await ask('🔵 Appstate file/JSON    : ')).trim();
  const use_e2ee_str  = (await ask('🔵 Use E2EE? (yes/no)   : ')).trim().toLowerCase();
  const delay_str     = (await ask('🔵 Delay between msgs ms : ')).trim();
  const loop_str      = (await ask('🔵 Loop messages? (yes/no): ')).trim().toLowerCase();
  const max_str       = (await ask('🔵 Max messages (0=∞)    : ')).trim();
  const save_str      = (await ask('💾 Save config to file?  : ')).trim();

  rl.close();

  const config: Config = {
    uid,
    name,
    messages_file,
    appstate,
    use_e2ee: use_e2ee_str !== 'no' && use_e2ee_str !== 'n',
    delay_ms: delay_str ? parseInt(delay_str) : 3000,
    loop: loop_str !== 'no' && loop_str !== 'n',
    max_messages: max_str ? parseInt(max_str) : 0,
  };

  const configJson = JSON.stringify(config, null, 2);

  if (save_str && save_str !== 'no' && save_str !== 'n') {
    const savePath = save_str.endsWith('.json') ? save_str : save_str + '.json';
    fs.writeFileSync(path.resolve(savePath), configJson, 'utf-8');
    console.log(`\n✅ Config saved to: ${savePath}`);
    return savePath;
  }

  // Write temp file
  const tmpPath = path.resolve('scripts/.message-loop-tmp.json');
  fs.writeFileSync(tmpPath, configJson, 'utf-8');
  return tmpPath;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  let configPath = process.argv[2];

  if (!configPath) {
    configPath = await promptConfig();
  }

  const cfg = loadConfig(configPath);
  const appstateStr = loadAppstate(cfg.appstate);
  const messages    = loadMessages(cfg.messages_file, cfg.name);

  const useE2EE   = cfg.use_e2ee !== false;
  const delayMs   = cfg.delay_ms ?? 3000;
  const doLoop    = cfg.loop !== false;
  const maxMsgs   = cfg.max_messages ?? 0;

  console.log('\n╔══════════════════════════════════════════╗');
  console.log('║        Facebook Message Loop             ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log(`  Target UID   : ${cfg.uid}`);
  console.log(`  Name         : ${cfg.name}`);
  console.log(`  Messages     : ${messages.length} loaded`);
  console.log(`  Mode         : ${useE2EE ? '🔒 E2EE' : '📨 Plain MQTT'}`);
  console.log(`  Delay        : ${delayMs}ms`);
  console.log(`  Loop         : ${doLoop ? 'yes' : 'no'}`);
  console.log(`  Max messages : ${maxMsgs === 0 ? 'unlimited' : maxMsgs}`);
  console.log('');

  // ── Login ─────────────────────────────────────────────────────────────────
  log('🔑 Logging in to Facebook...');

  const pkg = 'fca-pika-bot';
  const { fcaInstance, FBClient } = (await import(pkg)) as any;

  const { login, fcaLogger } = fcaInstance({ emitLogger: true });
  fcaLogger.on('info', (l: { message: string }) => log(`[fca] ${l.message}`));
  fcaLogger.on('warn', (l: { message: string }) => log(`[fca] ⚠️ ${l.message}`));
  fcaLogger.on('error', (l: { message: string }) => log(`[fca] ❌ ${l.message}`));

  let parsedAppstate: unknown;
  try {
    parsedAppstate = JSON.parse(appstateStr);
  } catch {
    console.error('❌ Appstate is not valid JSON. Paste the full cookie array from your browser.');
    process.exit(1);
  }

  const api: any = await new Promise((resolve, reject) => {
    login({ appState: parsedAppstate }, (err: any, api: any) => {
      if (err) return reject(err);
      api.setOptions({ listenEvents: false, selfListen: false, logLevel: 'silent' });
      resolve(api);
    });
  });

  log('✅ Logged in!');

  // ── E2EE Setup ─────────────────────────────────────────────────────────────
  let fbClient: any = null;

  if (useE2EE) {
    log('🔒 Setting up E2EE connection...');
    try {
      fbClient = new FBClient({ platform: 'messenger', api });

      const { fmeInstance } = (await import(pkg)) as any;
      const { fmeLogger } = fmeInstance({ emitLogger: true });
      fmeLogger.on('info', (l: { message: string }) => log(`[fme] ${l.message}`));
      fmeLogger.on('warn', (l: { message: string }) => log(`[fme] ⚠️ ${l.message}`));
      fmeLogger.on('error', (l: { message: string }) => log(`[fme] ❌ ${l.message}`));

      const { userId } = await fbClient.connect();
      await fbClient.connectE2EE({ userId, onUpdateDevice: () => {} });
      log('✅ E2EE connection established!');
    } catch (err: any) {
      log(`⚠️ E2EE setup failed: ${err?.message ?? String(err)}`);
      log('📨 Falling back to plain MQTT mode...');
      fbClient = null;
    }
  }

  // ── Send loop ──────────────────────────────────────────────────────────────
  let msgIndex = 0;
  let sentCount = 0;

  log(`\n🚀 Starting message loop to UID: ${cfg.uid}\n`);

  // Graceful CTRL+C
  process.on('SIGINT', async () => {
    console.log(`\n\n🛑 Stopped. Total messages sent: ${sentCount}`);
    if (fbClient) {
      try { await fbClient.disconnect(); } catch { /* ignore */ }
    }
    process.exit(0);
  });

  while (true) {
    const message = messages[msgIndex]!;

    try {
      if (fbClient) {
        // E2EE send
        await fbClient.sendMessage({ threadId: cfg.uid, text: message });
        log(`[E2EE] [${sentCount + 1}] → "${message}"`);
      } else {
        // Plain MQTT send
        await new Promise<void>((resolve, reject) => {
          api.sendMessage(message, cfg.uid, (err: any) => {
            if (err) return reject(err);
            resolve();
          });
        });
        log(`[MQTT] [${sentCount + 1}] → "${message}"`);
      }
      sentCount++;
    } catch (err: any) {
      log(`❌ Send failed: ${err?.message ?? String(err)}`);
    }

    // Advance index
    msgIndex++;
    if (msgIndex >= messages.length) {
      if (!doLoop) {
        log('\n✅ All messages sent. Done!');
        break;
      }
      msgIndex = 0;
      log('🔄 Looping back to first message...');
    }

    // Check max
    if (maxMsgs > 0 && sentCount >= maxMsgs) {
      log(`\n✅ Reached max messages (${maxMsgs}). Done!`);
      break;
    }

    await sleep(delayMs);
  }

  if (fbClient) {
    try { await fbClient.disconnect(); } catch { /* ignore */ }
  }

  log(`\n🏁 Finished. Total sent: ${sentCount}`);
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Fatal error:', err);
  process.exit(1);
});
