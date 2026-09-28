import { getMongoDb } from '../client.js';

export async function getUserGroqKeys(userId: string): Promise<string[]> {
  const db = getMongoDb();
  const rows = await db
    .collection('userGroqKey')
    .find({ userId }, { projection: { _id: 0, encryptedKey: 1, idx: 1 } })
    .sort({ idx: 1 })
    .toArray();
  return rows.map((r: any) => r.encryptedKey as string);
}

export async function setUserGroqKeys(
  userId: string,
  encryptedKeys: string[],
): Promise<void> {
  const db = getMongoDb();
  await db.collection('userGroqKey').deleteMany({ userId });
  if (encryptedKeys.length > 0) {
    await db.collection('userGroqKey').insertMany(
      encryptedKeys.map((key, idx) => ({ userId, idx, encryptedKey: key })),
    );
  }
}

export async function deleteUserGroqKeys(userId: string): Promise<void> {
  const db = getMongoDb();
  await db.collection('userGroqKey').deleteMany({ userId });
}
