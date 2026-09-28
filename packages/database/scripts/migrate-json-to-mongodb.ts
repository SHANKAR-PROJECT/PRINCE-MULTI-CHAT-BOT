/**
 * migrate-json-to-mongodb
 *
 * Reads every table from database.json and inserts the data into the target
 * MongoDB database.
 *
 * Usage (from packages/database/):
 *   npm run migrate:json-to-mongodb
 *
 * Prerequisites:
 *   - Set MONGODB_URI and MONGO_DATABASE_NAME in your .env file.
 *
 * Safety: this script refuses to import when any target collection is non-empty.
 * It never deletes or updates existing MongoDB data.
 */
import './load-env.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promises as fs } from 'node:fs';

import { mongoClient, getMongoDb } from '../adapters/mongodb/src/client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbRoot = path.resolve(__dirname, '..');
const DB_JSON_FILE = path.resolve(dbRoot, 'database/database.json');

const collectionsMap: Record<string, string> = {
  botSessionCommand: 'botSessionCommands',
  botSessionEvent: 'botSessionEvents',
  botCredentialDiscord: 'botCredentialDiscord',
  botCredentialTelegram: 'botCredentialTelegram',
  botCredentialFacebookPage: 'botCredentialFacebookPage',
  botCredentialFacebookMessenger: 'botCredentialFacebookMessenger',
  botSession: 'botSessions',
  botAdmin: 'botAdmins',
  botPremium: 'botPremiums',
  botUser: 'botUsers',
  fbPageWebhook: 'fbPageWebhooks',
  systemAdmin: 'systemAdmin',
  botThreadSession: 'botThreadSessions',
  botUserSession: 'botUserSessions',
  botDiscordChannel: 'botDiscordChannels',
  botDiscordServerSession: 'botDiscordServerSessions',
  botUserBanned: 'botUserBanned',
  botThreadBanned: 'botThreadBanned',
  userGroqKey: 'userGroqKey',
  user: 'user',
  session: 'session',
  account: 'account',
  verification: 'verification',
};

// Deeply convert ISO string dates to native MongoDB Date objects
const isoDateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
function convertDates(obj: any): any {
  if (typeof obj === 'string' && isoDateRegex.test(obj)) return new Date(obj);
  if (Array.isArray(obj)) return obj.map(convertDates);
  if (obj !== null && typeof obj === 'object') {
    const out: any = {};
    for (const [k, v] of Object.entries(obj)) out[k] = convertDates(v);
    return out;
  }
  return obj;
}

async function main(): Promise<void> {
  console.log('json-to-mongodb migration');

  let raw: string;
  try {
    raw = await fs.readFile(DB_JSON_FILE, 'utf-8');
  } catch {
    throw new Error('Unable to read the source database file.');
  }

  let db: Record<string, any[]>;
  try {
    db = JSON.parse(raw) as Record<string, any[]>;
  } catch {
    throw new Error('Unable to parse the source database file.');
  }
  const mongoDb = getMongoDb();

  const targets = [
    ...Object.entries(collectionsMap),
    ['botThread', 'botThreads'],
    ['botDiscordServer', 'botDiscordServers'],
  ] as const;

  // Complete this check before preparing or inserting anything. This makes the
  // migration all-or-nothing with respect to an already populated database.
  for (const [, mongoCol] of targets) {
    let count: number;
    try {
      count = await mongoDb.collection(mongoCol).countDocuments();
    } catch {
      throw new Error('Unable to inspect the target MongoDB collections.');
    }
    if (count > 0) {
      console.error(`Target collection ${mongoCol} is not empty (${count}).`);
      throw new Error('Migration aborted without writing any data.');
    }
  }

  const rowsFor = (jsonKey: string): any[] => {
    const rows = db[jsonKey];
    return Array.isArray(rows) ? rows : [];
  };

  for (const [jsonKey, mongoCol] of targets) {
    const rows = rowsFor(jsonKey);
    if (rows.length === 0) continue;

    let docs: any[];
    if (jsonKey === 'botThread' || jsonKey === 'botDiscordServer') {
      docs = rows.map((row) => {
        const { participants, admins, ...rest } = row;
        return convertDates({
          ...rest,
          participantIDs: participants || [],
          adminIDs: admins || [],
        });
      });
    } else {
      docs = rows.map(convertDates).map((row: any) => {
        // Map 'id' back to '_id' for better-auth so it can natively query these records via ObjectId/String _id.
        if (
          row.id &&
          ['user', 'session', 'account', 'verification'].includes(jsonKey)
        ) {
          row._id = row.id;
          delete row.id;
        }
        return row;
      });
    }

    try {
      await mongoDb.collection(mongoCol).insertMany(docs);
    } catch {
      throw new Error(`Insert failed for ${mongoCol}.`);
    }
    console.log(`  ${jsonKey.padEnd(34)} ${docs.length}`);
  }

  console.log('\nMigration complete.');
  await mongoClient.close();
}

main().catch((err: unknown) => {
  // Do not expose source rows, secrets, connection strings, or driver errors.
  console.error('Migration failed.');
  process.exit(1);
});
