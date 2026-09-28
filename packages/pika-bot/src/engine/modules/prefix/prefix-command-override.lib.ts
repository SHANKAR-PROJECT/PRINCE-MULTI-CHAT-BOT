/**
 * PrefixCommandOverride — per-session in-memory store that controls whether
 * individual commands (or ALL commands) can be invoked without the prefix.
 *
 * Priority order (highest → lowest):
 *   1. Exempt commands  — always without prefix, no override can change this.
 *                         Currently: 'pika' (hasPrefix: false in its config, immune to all overrides).
 *   2. Per-command override — set by `.prefixcommand on/off <name>`
 *   3. Global mode      — set by `.prefixcommand on/off all`
 *   4. Command config   — the static `hasPrefix` value in the command's own config object.
 *
 * Note: this store is in-memory and resets on bot restart.
 */

type OverrideMode = 'on' | 'off';

/**
 * Commands permanently exempt from the override system.
 * These commands ALWAYS work without a prefix regardless of global mode or
 * per-command overrides — their `hasPrefix: false` config is authoritative.
 * All aliases of the pika command are included so 'piku' and 'bot' behave
 * identically to 'pika' even when a global prefix-on override is active.
 */
const EXEMPT_COMMANDS = new Set(['pika', 'piku', 'bot']);

interface SessionOverride {
  globalMode: OverrideMode | null;
  commandOverrides: Map<string, OverrideMode>;
}

class PrefixCommandOverrideManager {
  private sessions = new Map<string, SessionOverride>();

  private getOrCreate(sessionId: string): SessionOverride {
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, {
        globalMode: null,
        commandOverrides: new Map(),
      });
    }
    return this.sessions.get(sessionId)!;
  }

  /** Set global mode for the session ('on' = all need prefix, 'off' = all work without prefix, null = default). */
  setGlobalMode(sessionId: string, mode: OverrideMode | null): void {
    this.getOrCreate(sessionId).globalMode = mode;
  }

  getGlobalMode(sessionId: string): OverrideMode | null {
    return this.sessions.get(sessionId)?.globalMode ?? null;
  }

  /** Set per-command override ('on' = needs prefix, 'off' = works without prefix). */
  setCommandOverride(sessionId: string, commandName: string, mode: OverrideMode): void {
    this.getOrCreate(sessionId).commandOverrides.set(commandName.toLowerCase(), mode);
  }

  getCommandOverride(sessionId: string, commandName: string): OverrideMode | null {
    return this.sessions.get(sessionId)?.commandOverrides.get(commandName.toLowerCase()) ?? null;
  }

  clearCommandOverride(sessionId: string, commandName: string): void {
    this.sessions.get(sessionId)?.commandOverrides.delete(commandName.toLowerCase());
  }

  /** Remove all overrides for this session (global + all per-command). */
  reset(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  isExempt(commandName: string): boolean {
    return EXEMPT_COMMANDS.has(commandName.toLowerCase());
  }

  /**
   * Core resolver — returns true when `commandName` can be dispatched WITHOUT
   * a prefix in the given session.
   *
   * @param sessionId       - active bot session identifier
   * @param commandName     - lowercase command name being tested
   * @param configHasPrefix - the static `hasPrefix` value from the command's config
   */
  resolveNoPrefixAllowed(
    sessionId: string,
    commandName: string,
    configHasPrefix: boolean | undefined,
  ): boolean {
    const name = commandName.toLowerCase();

    // ── 1. Exempt: always without prefix, nothing overrides this ─────────────
    if (EXEMPT_COMMANDS.has(name)) return true;

    // ── 2. Per-command override wins over global mode ─────────────────────────
    const cmdOverride = this.getCommandOverride(sessionId, name);
    if (cmdOverride !== null) {
      return cmdOverride === 'off'; // 'off' = no prefix needed
    }

    // ── 3. Global mode ────────────────────────────────────────────────────────
    const globalMode = this.getGlobalMode(sessionId);
    if (globalMode === 'off') return true;  // all commands work without prefix
    if (globalMode === 'on') return false;  // all commands need prefix

    // ── 4. Default: use the command's own config ──────────────────────────────
    return configHasPrefix === false;
  }

  /** Returns a snapshot of the current overrides for status display. */
  getStatus(sessionId: string): {
    globalMode: OverrideMode | null;
    commandOverrides: Record<string, OverrideMode>;
  } {
    const s = this.sessions.get(sessionId);
    return {
      globalMode: s?.globalMode ?? null,
      commandOverrides: Object.fromEntries(s?.commandOverrides ?? []),
    };
  }
}

export const prefixCommandOverride = new PrefixCommandOverrideManager();
