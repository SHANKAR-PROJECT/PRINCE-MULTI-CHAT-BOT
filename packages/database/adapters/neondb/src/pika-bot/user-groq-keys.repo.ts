import { pool, dbReady } from '../client.js';

export async function getUserGroqKeys(userId: string): Promise<string[]> {
  await dbReady;
  const res = await pool.query<{ encrypted_key: string }>(
    `SELECT encrypted_key FROM user_groq_key WHERE user_id = $1 ORDER BY idx ASC`,
    [userId],
  );
  return res.rows.map((r) => r.encrypted_key);
}

export async function setUserGroqKeys(
  userId: string,
  encryptedKeys: string[],
): Promise<void> {
  await dbReady;
  await pool.query(`DELETE FROM user_groq_key WHERE user_id = $1`, [userId]);
  for (let i = 0; i < encryptedKeys.length; i++) {
    await pool.query(
      `INSERT INTO user_groq_key (user_id, idx, encrypted_key) VALUES ($1, $2, $3)`,
      [userId, i, encryptedKeys[i]],
    );
  }
}

export async function deleteUserGroqKeys(userId: string): Promise<void> {
  await dbReady;
  await pool.query(`DELETE FROM user_groq_key WHERE user_id = $1`, [userId]);
}
