/**
 * Patches node_modules/better-call/dist/openapi.mjs to remove its
 * `import { ZodObject, ZodOptional } from "zod"` statement, which fails
 * at runtime under zod v4 (named exports were removed in the ESM build).
 *
 * Also fixes the empty error.mjs file (known packaging bug in some versions)
 * by populating it with the correct ESM exports converted from error.cjs.
 *
 * Also fixes the empty better-auth/dist/api/state/oauth.mjs (packaging bug
 * in better-auth 1.6.x) by populating it with the correct defineRequestState export.
 *
 * Run automatically via `postinstall` in the root package.json.
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Patch 1: openapi.mjs zod v4 compatibility ────────────────────────────────
const openapiTarget = resolve(__dirname, '../node_modules/better-call/dist/openapi.mjs');

let src;
try {
  src = readFileSync(openapiTarget, 'utf8');
} catch {
  console.log('[patch-better-call] better-call not found, skipping.');
  process.exit(0);
}

if (src.includes('_isZodType')) {
  console.log('[patch-better-call] openapi.mjs already patched, skipping.');
} else {
  src = src.replace(/^import \{ ZodObject, ZodOptional \} from "zod";\n?\n?/m, '');

  const helperFn = `function _isZodType(val, typeName) {
\treturn val != null && val.constructor && val.constructor.name === typeName;
}\n`;
  src = src.replace(
    /(\/\/#region src\/openapi\.ts\nconst paths = \{\};\n)/,
    `$1${helperFn}`,
  );

  src = src
    .replace(/options\.query instanceof ZodObject/g, '_isZodType(options.query, "ZodObject")')
    .replace(/value instanceof ZodObject/g, '_isZodType(value, "ZodObject")')
    .replace(/options\.body instanceof ZodObject/g, '_isZodType(options.body, "ZodObject")')
    .replace(/options\.body instanceof ZodOptional/g, '_isZodType(options.body, "ZodOptional")')
    .replace(/value instanceof ZodOptional/g, '_isZodType(value, "ZodOptional")')
    .replace(/!\(value instanceof ZodOptional\)/g, '!_isZodType(value, "ZodOptional")');

  writeFileSync(openapiTarget, src, 'utf8');
  console.log('[patch-better-call] openapi.mjs patched successfully.');
}

// ── Patch 2: fix empty error.mjs (packaging bug in some versions) ─────────────
const errorMjsTarget = resolve(__dirname, '../node_modules/better-call/dist/error.mjs');
const errorCjsTarget = resolve(__dirname, '../node_modules/better-call/dist/error.cjs');

if (existsSync(errorMjsTarget) && existsSync(errorCjsTarget)) {
  const errorMjs = readFileSync(errorMjsTarget, 'utf8');
  if (errorMjs.trim().length === 0) {
    const errorMjsContent = `//#region src/error.ts
function isErrorStackTraceLimitWritable() {
const desc = Object.getOwnPropertyDescriptor(Error, "stackTraceLimit");
if (desc === void 0) return Object.isExtensible(Error);
return Object.prototype.hasOwnProperty.call(desc, "writable") ? desc.writable : desc.set !== void 0;
}
function hideInternalStackFrames(stack) {
const lines = stack.split("\\n    at ");
if (lines.length <= 1) return stack;
lines.splice(1, 1);
return lines.join("\\n    at ");
}
function makeErrorForHideStackFrame(Base, clazz) {
class HideStackFramesError extends Base {
#hiddenStack;
constructor(...args) {
if (isErrorStackTraceLimitWritable()) {
const limit = Error.stackTraceLimit;
Error.stackTraceLimit = 0;
super(...args);
Error.stackTraceLimit = limit;
} else super(...args);
const stack = (new Error()).stack;
if (stack) this.#hiddenStack = hideInternalStackFrames(stack.replace(/^Error/, this.name));
}
get errorStack() { return this.#hiddenStack; }
}
Object.defineProperty(HideStackFramesError.prototype, "constructor", {
get() { return clazz; }, enumerable: false, configurable: true
});
return HideStackFramesError;
}
const statusCodes = {
OK: 200, CREATED: 201, ACCEPTED: 202, NO_CONTENT: 204,
MULTIPLE_CHOICES: 300, MOVED_PERMANENTLY: 301, FOUND: 302, SEE_OTHER: 303,
NOT_MODIFIED: 304, TEMPORARY_REDIRECT: 307, BAD_REQUEST: 400, UNAUTHORIZED: 401,
PAYMENT_REQUIRED: 402, FORBIDDEN: 403, NOT_FOUND: 404, METHOD_NOT_ALLOWED: 405,
NOT_ACCEPTABLE: 406, PROXY_AUTHENTICATION_REQUIRED: 407, REQUEST_TIMEOUT: 408,
CONFLICT: 409, GONE: 410, LENGTH_REQUIRED: 411, PRECONDITION_FAILED: 412,
PAYLOAD_TOO_LARGE: 413, URI_TOO_LONG: 414, UNSUPPORTED_MEDIA_TYPE: 415,
RANGE_NOT_SATISFIABLE: 416, EXPECTATION_FAILED: 417, "I'M_A_TEAPOT": 418,
MISDIRECTED_REQUEST: 421, UNPROCESSABLE_ENTITY: 422, LOCKED: 423,
FAILED_DEPENDENCY: 424, TOO_EARLY: 425, UPGRADE_REQUIRED: 426,
PRECONDITION_REQUIRED: 428, TOO_MANY_REQUESTS: 429,
REQUEST_HEADER_FIELDS_TOO_LARGE: 431, UNAVAILABLE_FOR_LEGAL_REASONS: 451,
INTERNAL_SERVER_ERROR: 500, NOT_IMPLEMENTED: 501, BAD_GATEWAY: 502,
SERVICE_UNAVAILABLE: 503, GATEWAY_TIMEOUT: 504, HTTP_VERSION_NOT_SUPPORTED: 505,
VARIANT_ALSO_NEGOTIATES: 506, INSUFFICIENT_STORAGE: 507, LOOP_DETECTED: 508,
NOT_EXTENDED: 510, NETWORK_AUTHENTICATION_REQUIRED: 511
};
var InternalAPIError = class extends Error {
constructor(status = "INTERNAL_SERVER_ERROR", body = void 0, headers = {}, statusCode = typeof status === "number" ? status : statusCodes[status]) {
super(body?.message, body?.cause ? { cause: body.cause } : void 0);
this.status = status; this.body = body; this.headers = headers;
this.statusCode = statusCode; this.name = "APIError";
}
};
var ValidationError = class extends InternalAPIError {
constructor(message, issues) {
super(400, { message, code: "VALIDATION_ERROR" });
this.message = message; this.issues = issues;
}
};
var BetterCallError = class extends Error {
constructor(message) { super(message); this.name = "BetterCallError"; }
};
const kAPIErrorHeaderSymbol = Symbol.for("better-call:api-error-headers");
const APIError = makeErrorForHideStackFrame(InternalAPIError, Error);
//#endregion
export { APIError, BetterCallError, ValidationError, hideInternalStackFrames, kAPIErrorHeaderSymbol, makeErrorForHideStackFrame, statusCodes };
`;
    writeFileSync(errorMjsTarget, errorMjsContent, 'utf8');
    console.log('[patch-better-call] error.mjs populated successfully.');
  } else {
    console.log('[patch-better-call] error.mjs already has content, skipping.');
  }
}

// ── Patch 3: fix empty better-auth/dist/api/state/oauth.mjs ──────────────────
// In better-auth 1.6.x the file is shipped empty (packaging bug) but
// better-auth/dist/oauth2/state.mjs imports `setOAuthState` from it, causing
// a hard ESM SyntaxError at startup. Populate it with the correct exports.
const oauthStatePath = resolve(
  __dirname,
  '../node_modules/better-auth/dist/api/state/oauth.mjs',
);
if (existsSync(oauthStatePath)) {
  const oauthContent = readFileSync(oauthStatePath, 'utf8');
  if (oauthContent.trim().length === 0) {
    const fixedOauthContent = `import { defineRequestState } from "@better-auth/core/context";
//#region src/api/state/oauth.ts
const { get: getOAuthState, set: setOAuthState } = defineRequestState(() => null);
//#endregion
export { getOAuthState, setOAuthState };
`;
    writeFileSync(oauthStatePath, fixedOauthContent, 'utf8');
    console.log('[patch-better-call] better-auth oauth.mjs patched successfully.');
  } else {
    console.log('[patch-better-call] better-auth oauth.mjs already has content, skipping.');
  }
}
