export function getWhatsAppBackoffDelay(
  attempt: number,
  initialDelayMs: number,
  maxDelayMs: number,
): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  const safeInitialDelay = Math.max(1, Math.floor(initialDelayMs));
  const safeMaxDelay = Math.max(safeInitialDelay, Math.floor(maxDelayMs));
  return Math.min(safeInitialDelay * 2 ** (safeAttempt - 1), safeMaxDelay);
}

export function shouldRecycleTimedOutWhatsAppSocket(
  isTransportConnecting: boolean,
  isTransportOpen: boolean,
): boolean {
  return isTransportConnecting || isTransportOpen;
}
