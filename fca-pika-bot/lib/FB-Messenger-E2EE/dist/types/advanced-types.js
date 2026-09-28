import { EventEmitter } from "node:events";
/**
 * A type-safe version of Node.js EventEmitter.
 * T is a record where keys are event names and values are payload types.
 */
export class TypedEventEmitter extends EventEmitter {
    on(event, listener) {
        return super.on(event, listener);
    }
    once(event, listener) {
        return super.once(event, listener);
    }
    off(event, listener) {
        return super.off(event, listener);
    }
    emit(event, data) {
        return super.emit(event, data);
    }
    removeAllListeners(event) {
        return super.removeAllListeners(event);
    }
}
//# sourceMappingURL=advanced-types.js.map