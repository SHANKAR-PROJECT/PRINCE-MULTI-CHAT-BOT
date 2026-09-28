import { createHash } from 'node:crypto';
import { getMongoDb } from 'database';
import { proto, BufferJSON, initAuthCreds } from '@whiskeysockets/baileys';
import { decrypt, encrypt } from '@/engine/utils/crypto.util.js';

const COLLECTION = 'whatsapp_auth';
type AuthDocument = {
  _id: string;
  ownerId: string;
  sessionId: string;
  file: string;
  data: string;
};
type AuthCollection = {
  find: (query: { _id: { $in: string[] } }) => {
    toArray: () => Promise<AuthDocument[]>;
  };
  findOne: (query: { _id: string }) => Promise<AuthDocument | null>;
  updateOne: (
    query: { _id: string },
    update: { $set: AuthDocument },
    options: { upsert: boolean },
  ) => Promise<unknown>;
  bulkWrite: (
    operations: Array<
      | {
          updateOne: {
            filter: { _id: string };
            update: { $set: AuthDocument };
            upsert: true;
          };
        }
      | { deleteOne: { filter: { _id: string } } }
    >,
    options?: { ordered?: boolean },
  ) => Promise<unknown>;
  deleteMany: (query: { ownerId: string; sessionId: string }) => Promise<unknown>;
};

function authId(ownerId: string, sessionId: string, file: string): string {
  return createHash('sha256')
    .update(JSON.stringify([ownerId, sessionId, file]))
    .digest('hex');
}

function authFileName(file: string): string {
  // Match Baileys' multi-file adapter filename normalization.
  return file.replace(/\//g, '__').replace(/:/g, '-');
}

function collection() {
  const db = getMongoDb();
  if (!db) throw new Error('MongoDB auth storage is unavailable.');
  return db.collection(COLLECTION) as unknown as AuthCollection;
}

export async function useMongoWhatsAppAuthState(ownerId: string, sessionId: string) {
  const files = collection();
  const readData = async (file: string): Promise<any | null> => {
    const row = await files.findOne({ _id: authId(ownerId, sessionId, file) });
    if (!row) return null;
    return JSON.parse(decrypt(row.data), BufferJSON.reviver);
  };
  const writeData = async (file: string, value: unknown): Promise<void> => {
    const id = authId(ownerId, sessionId, file);
    await files.updateOne(
      { _id: id },
      {
        $set: {
          _id: id,
          ownerId,
          sessionId,
          file,
          data: encrypt(JSON.stringify(value, BufferJSON.replacer)),
        },
      },
      { upsert: true },
    );
  };

  const creds = (await readData('creds.json')) ?? initAuthCreds();
  return {
    state: {
      creds,
      keys: {
        get: async (type: string, ids: string[]) => {
          const result: Record<string, unknown> = {};
          const filesById = new Map(
            ids.map((id) => [id, authFileName(`${type}-${id}.json`)] as const),
          );
          const keys = [...filesById.values()].map((file) =>
            authId(ownerId, sessionId, file),
          );
          const rows = keys.length > 0
            ? await files.find({ _id: { $in: keys } }).toArray()
            : [];
          const rowsByFile = new Map(rows.map((row) => [row.file, row.data]));
          for (const [id, file] of filesById) {
            const encoded = rowsByFile.get(file);
            let value: unknown = encoded ? JSON.parse(decrypt(encoded), BufferJSON.reviver) : null;
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            result[id] = value;
          }
          return result;
        },
        set: async (data: Record<string, Record<string, unknown>>) => {
          const operations = Object.entries(data).flatMap(([type, values]) =>
            Object.entries(values).map(([id, value]) => {
              const file = authFileName(`${type}-${id}.json`);
              const key = authId(ownerId, sessionId, file);
              if (value == null) return { deleteOne: { filter: { _id: key } } } as const;
              return {
                updateOne: {
                  filter: { _id: key },
                  update: {
                    $set: {
                      _id: key,
                      ownerId,
                      sessionId,
                      file,
                      data: encrypt(JSON.stringify(value, BufferJSON.replacer)),
                    },
                  },
                  upsert: true,
                },
              } as const;
            }),
          );
          if (operations.length > 0) await files.bulkWrite(operations, { ordered: true });
        },
      },
    },
    saveCreds: async () => writeData('creds.json', creds),
  };
}

export async function deleteMongoWhatsAppAuthState(ownerId: string, sessionId: string): Promise<void> {
  await collection().deleteMany({ ownerId, sessionId });
}

export { authFileName, authId, COLLECTION };