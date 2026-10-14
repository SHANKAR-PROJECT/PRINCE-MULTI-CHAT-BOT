export interface WhatsAppConvoConfig {
  targetId: string;
  namePrefix: string;
  messages: string[];
  delaySeconds: number;
  loop: boolean;
  maxMessages: number;
}

export function normalizeWhatsAppConvoConfig(value: unknown): WhatsAppConvoConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Convo configuration is required');
  }
  const input = value as Record<string, unknown>;
  const targetId = typeof input['targetId'] === 'string' ? input['targetId'].trim() : '';
  const namePrefix = typeof input['namePrefix'] === 'string' ? input['namePrefix'].trim() : '';
  const messages = Array.isArray(input['messages'])
    ? input['messages']
        .filter((message): message is string => typeof message === 'string')
        .map((message) => message.trim())
        .filter(Boolean)
        .slice(0, 500)
    : [];
  const delayValue = Number(input['delaySeconds'] ?? 3);
  const maxValue = Number(input['maxMessages'] ?? 0);

  if (!targetId) throw new Error('Choose a WhatsApp target');
  if (messages.length === 0) throw new Error('Add at least one Convo message');
  if (namePrefix.length > 120) throw new Error('Name prefix must be 120 characters or fewer');
  if (!Number.isFinite(delayValue) || !Number.isFinite(maxValue)) {
    throw new Error('Delay and message limit must be valid numbers');
  }

  return {
    targetId,
    namePrefix,
    messages,
    delaySeconds: Math.min(Math.max(Math.floor(delayValue), 1), 86_400),
    loop: input['loop'] !== false,
    maxMessages: Math.max(Math.floor(maxValue), 0),
  };
}
