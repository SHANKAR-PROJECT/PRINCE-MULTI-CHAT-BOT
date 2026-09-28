/**
 * getFacebookUID — Resolve a Facebook profile URL or vanity name to numeric UID(s).
 *
 * Supports these URL patterns:
 *   1. profile.php?id=<number>       → direct numeric extraction, no network call
 *   2. facebook.com/<vanity>         → fca getUserID typeahead search
 *   3. facebook.com/share/<token>/   → HTTP redirect followed to extract real profile URL
 *
 * Returns an array of matches sorted by fca's relevance index.
 */

import type { FcaApi } from '../types.js';

export interface FbUIDResult {
  userID: string;
  name: string;
  profileUrl: string;
  isVerified: boolean;
  photoUrl?: string | null;
}

/**
 * Returns true if the URL is a Facebook share short-link (facebook.com/share/...).
 * These cannot be passed to getUserID directly — must be resolved via HTTP redirect.
 */
function isShareUrl(input: string): boolean {
  try {
    const url = new URL(input.startsWith('http') ? input : `https://${input}`);
    return /^\/share\//i.test(url.pathname);
  } catch {
    return false;
  }
}

/** Facebook's own crawler UA — gives different (more open) responses than browser UAs */
const EXT_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

/**
 * Step 1: Send a non-following GET to get the Location redirect header.
 * Uses `redirect: 'manual'` so the 3xx response is returned directly.
 */
async function getRedirectLocation(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',         // do NOT follow — we want the Location header
      headers: {
        'User-Agent': EXT_UA,
        'Accept': 'text/html',
      },
      signal: AbortSignal.timeout(10_000),
    });
    return res.headers.get('location');
  } catch {
    return null;
  }
}

/**
 * Step 2: Fetch the resolved profile page HTML and extract a numeric UID
 * using multiple regex patterns (same technique as reference implementation).
 */
async function scrapeUIDFromUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': EXT_UA,
        'Accept': 'text/html',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(12_000),
    });
    const html = await res.text();

    const patterns = [
      /"userID"\s*:\s*"(\d+)"/,
      /profile\.php\?id=(\d+)/,
      /"profile_id"\s*:\s*"?(\d+)"?/,
      /entity_id=(\d+)/,
      /user_id=(\d+)/,
      /ownerID=(\d+)/,
      /content="https:\/\/www\.facebook\.com\/profile\.php\?id=(\d+)/,
    ];

    for (const pat of patterns) {
      const m = html.match(pat);
      if (m?.[1] && m[1].length >= 8) return m[1];
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Full resolver for any Facebook link — share link, vanity URL, profile.php.
 * Mirrors the logic from the reference implementation.
 */
async function resolveAnyFbLink(url: string): Promise<string | null> {
  const fullUrl = url.startsWith('http') ? url : `https://${url}`;

  // Fast path: profile.php?id= already in URL
  const directMatch = fullUrl.match(/profile\.php\?id=(\d+)/);
  if (directMatch?.[1]) return directMatch[1];

  // Follow one redirect level (share links, vanity URLs)
  const location = await getRedirectLocation(fullUrl);
  const redirected = location ?? fullUrl;

  // Check if profile.php?id= appeared after redirect
  const afterMatch = redirected.match(/profile\.php\?id=(\d+)/);
  if (afterMatch?.[1]) return afterMatch[1];

  // Scrape the final page for embedded userID
  return scrapeUIDFromUrl(redirected);
}

/**
 * Try to extract a numeric UID directly from the URL without any network call.
 * Handles: facebook.com/profile.php?id=100000123456  OR  /100000123456
 */
function extractNumericUIDFromUrl(input: string): string | null {
  try {
    const url = new URL(
      input.startsWith('http') ? input : `https://${input}`,
    );

    // profile.php?id=NUMBER
    const idParam = url.searchParams.get('id');
    if (idParam && /^\d+$/.test(idParam)) return idParam;

    // Numeric path like /100000123456 (rare but exists)
    const pathParts = url.pathname.split('/').filter(Boolean);
    if (pathParts.length === 1 && /^\d{6,}$/.test(pathParts[0] ?? '')) {
      return pathParts[0] ?? null;
    }
  } catch {
    // Not a parseable URL — treat as plain name/vanity
  }
  return null;
}

/**
 * Extract the vanity username from a Facebook profile URL.
 * e.g. https://www.facebook.com/amankukar.amankumar → "amankukar.amankumar"
 * Returns null for non-profile paths (share/, pages/, groups/, etc.)
 */
function extractVanity(input: string): string | null {
  try {
    const url = new URL(
      input.startsWith('http') ? input : `https://${input}`,
    );
    const parts = url.pathname.split('/').filter(Boolean);
    const first = parts[0] ?? '';
    // Reject known non-profile path prefixes
    if (!first || /^(share|pages|groups|events|marketplace|watch|reels|stories|photo|video)$/i.test(first)) {
      return null;
    }
    return first;
  } catch {
    return null;
  }
}

/**
 * Resolve a Facebook profile URL / vanity name / search term to a list of FB UIDs.
 *
 * Priority:
 *   1. Any facebook.com link (share, vanity, profile.php) → resolveAnyFbLink (redirect + scrape)
 *   2. Plain vanity/search term → fca getUserID typeahead
 *
 * @param api   - fca-cat-bot api instance (must be authenticated)
 * @param input - full URL, share link, vanity name, or search term
 */
export async function getFacebookUID(
  api: FcaApi,
  input: string,
): Promise<FbUIDResult[]> {
  const isFbUrl = /(?:facebook|fb)\.com\//i.test(input);

  // ── Any Facebook URL → use redirect + HTML scrape approach ────────────────
  if (isFbUrl) {
    const uid = await resolveAnyFbLink(input);
    if (!uid) {
      throw new Error(
        'Is link se UID nahi nikal paya.\n\n' +
        'Ye karo:\n' +
        '• Profile directly open karo → URL copy karo\n' +
        '• Ya user ko @mention karo / unke message ko reply karo',
      );
    }

    // Try to get real name via fca getUserInfo if available
    const profileUrl = `https://www.facebook.com/profile.php?id=${uid}`;
    try {
      const info = await new Promise<Record<string, { name?: string }>>((res, rej) =>
        (api as unknown as { getUserInfo: (id: string, cb: (e: unknown, d: Record<string, { name?: string }>) => void) => void })
          .getUserInfo(uid, (err, data) => err ? rej(err) : res(data)),
      );
      const name = info[uid]?.name ?? `User ${uid}`;
      return [{ userID: uid, name, profileUrl, isVerified: false }];
    } catch {
      // getUserInfo failed — return UID with fallback name
      return [{ userID: uid, name: `User ${uid}`, profileUrl, isVerified: false }];
    }
  }

  // ── Plain search term → fca typeahead ─────────────────────────────────────
  return new Promise((resolve, reject) => {
    api.getUserID(input, (err, data) => {
      if (err) return reject(err as Error);
      const entries = data ?? [];
      resolve(
        entries.map((entry) => ({
          userID: entry.userID,
          name: entry.name,
          profileUrl: entry.profileUrl,
          isVerified: entry.isVerified,
          ...(entry.photoUrl !== undefined ? { photoUrl: entry.photoUrl } : {}),
        })),
      );
    });
  });
}
