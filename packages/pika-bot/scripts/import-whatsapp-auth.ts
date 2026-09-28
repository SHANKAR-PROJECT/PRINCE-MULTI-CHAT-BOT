import 'dotenv/config';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BufferJSON } from '@whiskeysockets/baileys';
import { getMongoDb, mongoClient } from 'database';
import { encrypt } from '../src/engine/utils/crypto.util.js';
import { authFileName, authId } from '../src/engine/adapters/platform/whatsapp/mongo-auth-state.lib.js';

type AuthDocument = {
  _id: string;
  ownerId: string;
  sessionId: string;
  file: string;
  data: string;
};

async function main(): Promise<void> {
  const defaultRoot = fileURLToPath(new URL('../data/whatsapp-auth/', import.meta.url));
  const root = process.env['WHATSAPP_AUTH_DIR'] ?? defaultRoot;
  const db = getMongoDb();
  if (!db) {
    throw new Error('MongoDB adapter is not active; set DATABASE_TYPE=mongodb for this command.');
  }
  const collection = db.collection<AuthDocument>('whatsapp_auth');
  const pending: AuthDocument[] = [];
  let discovered = 0;

  const owners = await readdir(root, { withFileTypes: true });
  for (const owner of owners) {
    if (!owner.isDirectory()) continue;
    const ownerPath = join(root, owner.name);
    const sessions = await readdir(ownerPath, { withFileTypes: true });
    for (const session of sessions) {
      if (!session.isDirectory()) continue;
      const sessionPath = join(ownerPath, session.name);
      const entries = await readdir(sessionPath, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
        discovered += 1;
        const file = authFileName(entry.name);
        const raw = await readFile(join(sessionPath, entry.name), 'utf8');
        // Validate before writing anything. Never log or skip an invalid auth file.
        JSON.parse(raw, BufferJSON.reviver);
        const id = authId(owner.name, session.name, file);
        pending.push({
          _id: id,
          ownerId: owner.name,
          sessionId: session.name,
          file,
          data: encrypt(raw),
        });
      }
    }
  }

  for (let offset = 0; offset < pending.length; offset += 250) {
    const batch = pending.slice(offset, offset + 250);
    await collection.bulkWrite(
      batch.map((doc) => ({
        updateOne: {
          filter: { _id: doc._id },
          update: { $set: doc },
          upsert: true,
        },
      })),
      { ordered: true },
    );
  }
  console.info(`WhatsApp auth import complete: discovered=${discovered} imported=${pending.length}`);
}

try {
  await main();
} catch {
  console.error('WhatsApp auth import failed. Source auth files were not intentionally modified.');
  process.exitCode = 1;
} finally {
  await mongoClient.close();
}