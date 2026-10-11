export type WhatsAppOwnerCommand = 'start' | 'stop';

export const WHATSAPP_CONVO_OWNER_PHONE = '+917295938602';

export function getWhatsAppPhoneDigits(value: string): string {
  const address = value.split('@', 1)[0]?.split(':', 1)[0] ?? value;
  return address.replace(/\D/g, '');
}

export function parseWhatsAppOwnerCommand(text: string): WhatsAppOwnerCommand | null {
  const normalized = text.trim().toLowerCase();
  if (normalized === 'start') return 'start';
  if (normalized === 'stop') return 'stop';
  return null;
}

export function isAuthorizedWhatsAppOwnerMessage(
  ownerPhone: string,
  senderId: string,
  threadId: string,
  isGroup: boolean,
): boolean {
  if (isGroup) return false;
  const ownerDigits = getWhatsAppPhoneDigits(ownerPhone);
  return ownerDigits.length >= 7 &&
    getWhatsAppPhoneDigits(senderId) === ownerDigits &&
    getWhatsAppPhoneDigits(threadId) === ownerDigits;
}

export function maskWhatsAppPhone(phone: string): string {
  const digits = getWhatsAppPhoneDigits(phone);
  if (digits.length < 5) return 'Configured owner';
  return `+${digits.slice(0, 2)}••••••${digits.slice(-4)}`;
}
