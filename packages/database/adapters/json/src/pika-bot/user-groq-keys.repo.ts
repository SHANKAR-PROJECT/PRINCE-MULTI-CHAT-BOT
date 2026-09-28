import { getDb, saveDb } from '../store.js';

export async function getUserGroqKeys(userId: string): Promise<string[]> {
  const db = await getDb();
  const rows: any[] = db.userGroqKey ?? [];
  return rows
    .filter((r: any) => r.userId === userId)
    .sort((a: any, b: any) => (a.idx as number) - (b.idx as number))
    .map((r: any) => r.encryptedKey as string);
}

export async function setUserGroqKeys(
  userId: string,
  encryptedKeys: string[],
): Promise<void> {
  const db = await getDb();
  if (!db.userGroqKey) db.userGroqKey = [];
  db.userGroqKey = (db.userGroqKey as any[]).filter(
    (r: any) => r.userId !== userId,
  );
  for (let i = 0; i < encryptedKeys.length; i++) {
    (db.userGroqKey as any[]).push({
      userId,
      idx: i,
      encryptedKey: encryptedKeys[i],
    });
  }
  await saveDb();
}

export async function deleteUserGroqKeys(userId: string): Promise<void> {
  const db = await getDb();
  if (!db.userGroqKey) return;
  db.userGroqKey = (db.userGroqKey as any[]).filter(
    (r: any) => r.userId !== userId,
  );
  await saveDb();
}
