/**
 * Centralized logging utility for FME.
 *
 * Controlled by process.env.DEBUG.
 *
 * When an emitter is registered via setEmitter(), all log output is routed
 * through EventEmitter events instead of console — identical to the pattern
 * used in fca-unofficial/func/logger.js so consumers can share a single unified
 * log sink across both libraries without patching any internal module.
 */
import { EventEmitter } from "node:events";
export declare const logger: {
    info: (...args: unknown[]) => void;
    debug: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;
    /**
     * Wire an EventEmitter as the log sink — called by fmeInstance() in index.ts.
     * After this call, every logger.*() invocation anywhere in the library emits
     * events on this emitter instead of writing to console.
     */
    setEmitter: (emitter: EventEmitter) => void;
    /**
     * Restore default console behavior — useful for cleanup or testing teardown.
     */
    clearEmitter: () => void;
};
//# sourceMappingURL=logger.d.ts.map