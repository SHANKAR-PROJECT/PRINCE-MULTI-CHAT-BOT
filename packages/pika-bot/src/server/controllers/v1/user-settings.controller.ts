import type { Request, Response } from 'express';
import { requireSession } from '@/server/validators/auth-session.validator.js';
import { encrypt, decrypt } from '@/engine/utils/crypto.util.js';
import {
  getUserGroqKeys,
  setUserGroqKeys,
  deleteUserGroqKeys,
  invalidateUserSettingsCache,
} from 'database';

export class UserSettingsController {
  async getGroqKeyStatus(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const stored = await getUserGroqKeys(userId);
    res.status(200).json({ hasKey: stored.length > 0, keyCount: stored.length });
  }

  async saveGroqKeys(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const { apiKeys } = req.body as { apiKeys?: string };
    if (!apiKeys || typeof apiKeys !== 'string' || !apiKeys.trim()) {
      res.status(400).json({ error: 'apiKeys is required' });
      return;
    }

    // Split by newline, trim, filter empty
    const lines = apiKeys
      .split('\n')
      .map((k) => k.trim())
      .filter((k) => k.length > 0);

    if (lines.length === 0) {
      res.status(400).json({ error: 'At least one API key is required' });
      return;
    }

    // Validate each key
    const invalid = lines.find((k) => !k.startsWith('gsk_'));
    if (invalid) {
      res.status(400).json({
        error: `Invalid key format: "${invalid.slice(0, 12)}..." — all keys must start with gsk_`,
      });
      return;
    }

    const encrypted = lines.map((k) => encrypt(k));
    await setUserGroqKeys(userId, encrypted);
    invalidateUserSettingsCache();

    res.status(200).json({ success: true, keyCount: lines.length });
  }

  async deleteGroqKeys(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    await deleteUserGroqKeys(userId);
    invalidateUserSettingsCache();

    res.status(200).json({ success: true });
  }

  async getUserGroqKeys(userId: string): Promise<string[]> {
    const stored = await getUserGroqKeys(userId);
    const keys: string[] = [];
    for (const enc of stored) {
      try {
        keys.push(decrypt(enc));
      } catch {
        // skip corrupted entries
      }
    }
    return keys;
  }
}

export const userSettingsController = new UserSettingsController();
