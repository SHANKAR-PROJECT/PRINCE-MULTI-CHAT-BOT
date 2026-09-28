import { Platforms } from '@/engine/modules/platform/platform.constants.js';

/**
 * Returns the stable identity form used by permission tables.
 *
 * WhatsApp can deliver the same person as a bare phone number, a JID
 * (`number@s.whatsapp.net`), or a device-qualified JID
 * (`number:device@s.whatsapp.net`). The dashboard normally stores a bare
 * number, so comparing the raw values makes permissions fail unexpectedly.
 */
export function normalizePlatformUserId(
  platform: string,
  userId: string,
): string {
  const value = userId.trim();
  if (platform !== Platforms.WhatsApp || !value) return value;

  const lower = value.toLowerCase();
  // LIDs are opaque WhatsApp identities. They cannot safely be converted to
  // phone numbers without Baileys' alternate-ID mapping, so retain them.
  if (lower.endsWith('@lid')) return lower;

  const localPart = value.split('@', 1)[0] ?? value;
  const withoutDevice = localPart.split(':', 1)[0] ?? localPart;
  const digits = withoutDevice.replace(/\D/g, '');
  return digits || lower;
}

/**
 * Compares platform identities after normalization.
 *
 * Indian WhatsApp numbers are often entered in the dashboard as a local
 * 10-digit number while Baileys delivers the same user with country code.
 * For numeric WhatsApp identities, the last ten digits are the stable local
 * number; non-numeric identities still require an exact match.
 */
export function platformUserIdsMatch(
  platform: string,
  left: string,
  right: string,
): boolean {
  const normalizedLeft = normalizePlatformUserId(platform, left);
  const normalizedRight = normalizePlatformUserId(platform, right);
  if (normalizedLeft === normalizedRight) return true;
  if (platform !== Platforms.WhatsApp) return false;
  if (!/^\d+$/.test(normalizedLeft) || !/^\d+$/.test(normalizedRight)) {
    return false;
  }
  return (
    normalizedLeft.length >= 10 &&
    normalizedRight.length >= 10 &&
    normalizedLeft.slice(-10) === normalizedRight.slice(-10)
  );
}