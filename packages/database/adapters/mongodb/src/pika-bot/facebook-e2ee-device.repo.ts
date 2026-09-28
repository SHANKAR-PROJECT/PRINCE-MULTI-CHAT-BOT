import { getMongoDb } from '../client.js';
import { createHash } from 'node:crypto';
import type { Document } from 'mongodb';

type DeviceSnapshot = {
  deviceData: string;
  revision: number;
};

const collectionName = 'facebookE2EEDeviceState';

function documentId(userId: string, sessionId: string): string {
  return createHash('sha256')
    .update(JSON.stringify([userId, sessionId]))
    .digest('hex');
}

export async function getFacebookE2EEDevice(
  userId: string,
  sessionId: string,
): Promise<DeviceSnapshot | null> {
  const row = await getMongoDb().collection<DeviceSnapshot>(collectionName).findOne(
    { _id: documentId(userId, sessionId) },
    { projection: { _id: 0, deviceData: 1, revision: 1 } },
  );
  return row ? { deviceData: row.deviceData, revision: Number(row.revision ?? 0) } : null;
}

/** Atomically keeps the complete snapshot with the greatest bridge revision. */
export async function saveFacebookE2EEDevice(
  userId: string,
  sessionId: string,
  snapshot: DeviceSnapshot,
): Promise<boolean> {
  if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0) {
    throw new Error('Invalid Facebook E2EE snapshot revision.');
  }
  // MongoDB limits a BSON document to 16 MiB. Encryption expands the snapshot,
  // so reject oversized state before attempting the database write.
  if (Buffer.byteLength(snapshot.deviceData, 'utf8') > 11_000_000) {
    throw new Error('Facebook E2EE snapshot exceeds the supported size.');
  }
  const now = new Date();
  const isNewer = {
    $gt: [{ $literal: snapshot.revision }, { $ifNull: ['$revision', -1] }],
  };
  const pipeline: Document[] = [{
    $set: {
      userId: { $literal: userId },
      sessionId: { $literal: sessionId },
      deviceData: {
        $cond: [
          isNewer,
          { $literal: snapshot.deviceData },
          { $ifNull: ['$deviceData', { $literal: snapshot.deviceData }] },
        ],
      },
      revision: { $max: [{ $ifNull: ['$revision', -1] }, { $literal: snapshot.revision }] },
      updatedAt: {
        $cond: [isNewer, { $literal: now }, { $ifNull: ['$updatedAt', { $literal: now }] }],
      },
    },
  }];
  const result = await getMongoDb().collection(collectionName).updateOne(
    { _id: documentId(userId, sessionId) },
    pipeline,
    { upsert: true },
  );
  return result.modifiedCount > 0 || result.upsertedCount > 0;
}

export async function deleteFacebookE2EEDevice(
  userId: string,
  sessionId: string,
): Promise<void> {
  await getMongoDb()
    .collection(collectionName)
    .deleteOne({ _id: documentId(userId, sessionId) });
}