import { EventEmitter } from "node:events";
/**
 * A type-safe version of Node.js EventEmitter.
 * T is a record where keys are event names and values are payload types.
 */
export declare class TypedEventEmitter<T extends Record<string, any>> extends EventEmitter {
    on<K extends keyof T>(event: K | (string & symbol) | string | symbol, listener: (data: T[K]) => void): this;
    once<K extends keyof T>(event: K | (string & symbol) | string | symbol, listener: (data: T[K]) => void): this;
    off<K extends keyof T>(event: K | (string & symbol) | string | symbol, listener: (data: T[K]) => void): this;
    emit<K extends keyof T>(event: K | (string & symbol) | string | symbol, data: T[K]): boolean;
    removeAllListeners<K extends keyof T>(event?: K | (string & symbol) | string | symbol): this;
}
/**
 * Recursively makes all properties in T readonly.
 */
export type DeepReadonly<T> = {
    readonly [P in keyof T]: T[P] extends (infer U)[] ? readonly DeepReadonly<U>[] : T[P] extends object ? DeepReadonly<T[P]> : T[P];
};
/**
 * Recursively makes all properties in T optional.
 */
export type DeepPartial<T> = {
    [P in keyof T]?: T[P] extends (infer U)[] ? DeepPartial<U>[] : T[P] extends object ? DeepPartial<T[P]> : T[P];
};
/**
 * Asserts that two types are equal at the type level.
 * Useful for type-level testing.
 */
export type AssertEqual<T, U> = [
    T
] extends [U] ? [U] extends [T] ? true : false : false;
//# sourceMappingURL=advanced-types.d.ts.map