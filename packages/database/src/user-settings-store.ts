import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let dbRoot = path.resolve(__dirname, '../../..');
if (
  path.basename(dbRoot) === 'database' &&
  path.basename(path.dirname(dbRoot)) === 'dist'
) {
  dbRoot = path.resolve(dbRoot, '../..');
}
const SETTINGS_FILE = path.resolve(dbRoot, 'database/user-settings.json');

interface UserSettings {
  groqApiKeys?: string[];
}

type SettingsStore = Record<string, UserSettings>;

let cache: SettingsStore | null = null;

async function load(): Promise<SettingsStore> {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(SETTINGS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as SettingsStore;
    // Migrate legacy single-key format to array format
    for (const userId of Object.keys(parsed)) {
      const entry = parsed[userId] as UserSettings & { groqApiKey?: string };
      if (entry.groqApiKey && !entry.groqApiKeys) {
        entry.groqApiKeys = [entry.groqApiKey];
        delete entry.groqApiKey;
      }
    }
    cache = parsed;
  } catch {
    cache = {};
  }
  return cache;
}

async function save(store: SettingsStore): Promise<void> {
  await fs.mkdir(path.dirname(SETTINGS_FILE), { recursive: true });
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(store, null, 2));
}

export async function getUserGroqKeys(userId: string): Promise<string[]> {
  const store = await load();
  return store[userId]?.groqApiKeys ?? [];
}

export async function setUserGroqKeys(userId: string, encryptedKeys: string[]): Promise<void> {
  const store = await load();
  store[userId] = { ...store[userId], groqApiKeys: encryptedKeys };
  await save(store);
}

export async function deleteUserGroqKeys(userId: string): Promise<void> {
  const store = await load();
  if (store[userId]) {
    delete store[userId].groqApiKeys;
    if (Object.keys(store[userId]!).length === 0) delete store[userId];
  }
  await save(store);
}

export function invalidateUserSettingsCache(): void {
  cache = null;
}
