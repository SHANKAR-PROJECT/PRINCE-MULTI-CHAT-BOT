/**
 * cookiesToAppstate — Facebook Messenger
 *
 * Converts a raw Facebook cookie string (semicolon-separated key=value pairs)
 * into the appstate array format expected by fca-cat-bot / fca-unofficial.
 *
 * Cookie string example:
 *   datr=abc;c_user=123;xs=39:abc:2:...;sb=xyz;
 *
 * Appstate entry shape:
 *   { key, value, domain, path, hostOnly, creation, lastAccessed }
 *
 * Author: Prince Malhotra
 */

export interface AppstateCookie {
  key: string;
  value: string;
  domain: string;
  path: string;
  hostOnly: boolean;
  creation: string;
  lastAccessed: string;
}

/** Cookies that live on messenger.com rather than facebook.com */
const MESSENGER_COOKIES = new Set(['m_sess', 'msgr_region']);

/**
 * Returns true when the input looks like a raw cookie string
 * (does NOT start with '[' so it's not a JSON appstate array).
 */
export function isCookieString(input: string): boolean {
  const trimmed = input.trim();
  return trimmed.length > 0 && !trimmed.startsWith('[');
}

/**
 * Converts a raw cookie string → fca appstate array.
 * Throws if no valid key=value pairs are found.
 */
export function cookiesToAppstate(cookieString: string): AppstateCookie[] {
  const now = new Date().toISOString();
  const result: AppstateCookie[] = [];

  // Split on semicolons, ignore empty segments
  const segments = cookieString.split(';').map((s) => s.trim()).filter(Boolean);

  for (const segment of segments) {
    const eqIdx = segment.indexOf('=');
    if (eqIdx === -1) continue; // skip malformed segments

    const key = segment.slice(0, eqIdx).trim();
    // URL-decode the value; fall back to raw on failure
    let value = segment.slice(eqIdx + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      // keep raw value if decoding fails
    }

    if (!key) continue;

    const domain = MESSENGER_COOKIES.has(key)
      ? '.messenger.com'
      : '.facebook.com';

    result.push({
      key,
      value,
      domain,
      path: '/',
      hostOnly: false,
      creation: now,
      lastAccessed: now,
    });
  }

  if (result.length === 0) {
    throw new Error('cookiesToAppstate: no valid key=value pairs found in cookie string');
  }

  return result;
}

/**
 * Validates that the converted appstate contains the required Facebook session cookies.
 * Returns missing keys (empty array = valid).
 */
export function getMissingRequiredCookies(appstate: AppstateCookie[]): string[] {
  const keys = new Set(appstate.map((c) => c.key));
  return ['c_user', 'xs'].filter((k) => !keys.has(k));
}
