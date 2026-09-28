import { prisma } from '../index.js';

// Auto-create the table on first load so no manual migration step is required.
// Uses IF NOT EXISTS, so it is safe to call on every startup.
const tableReady: Promise<unknown> = prisma
  .$executeRaw`
    CREATE TABLE IF NOT EXISTS user_groq_key (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      TEXT    NOT NULL,
      idx          INTEGER NOT NULL DEFAULT 0,
      encrypted_key TEXT   NOT NULL
    )
  `.catch((err: unknown) => {
  console.error('[prisma-sqlite] Failed to create user_groq_key table:', err);
});

export async function getUserGroqKeys(userId: string): Promise<string[]> {
  await tableReady;
  const rows = await prisma.$queryRaw<{ encrypted_key: string }[]>`
    SELECT encrypted_key FROM user_groq_key
    WHERE user_id = ${userId}
    ORDER BY idx ASC
  `;
  return rows.map((r) => r.encrypted_key);
}

export async function setUserGroqKeys(
  userId: string,
  encryptedKeys: string[],
): Promise<void> {
  await tableReady;
  await prisma.$executeRaw`DELETE FROM user_groq_key WHERE user_id = ${userId}`;
  for (let i = 0; i < encryptedKeys.length; i++) {
    const key = encryptedKeys[i]!;
    await prisma.$executeRaw`
      INSERT INTO user_groq_key (user_id, idx, encrypted_key) VALUES (${userId}, ${i}, ${key})
    `;
  }
}

export async function deleteUserGroqKeys(userId: string): Promise<void> {
  await tableReady;
  await prisma.$executeRaw`DELETE FROM user_groq_key WHERE user_id = ${userId}`;
}
