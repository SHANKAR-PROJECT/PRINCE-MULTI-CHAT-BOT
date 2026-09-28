import { afterEach, describe, expect, it, vi } from 'vitest';

const originalEncryptionKey = process.env['ENCRYPTION_KEY'];

async function loadCryptoWithKey(key: string) {
  process.env['ENCRYPTION_KEY'] = key;
  vi.resetModules();
  return import('@/engine/utils/crypto.util.js');
}

afterEach(() => {
  if (originalEncryptionKey === undefined) {
    delete process.env['ENCRYPTION_KEY'];
  } else {
    process.env['ENCRYPTION_KEY'] = originalEncryptionKey;
  }
  vi.resetModules();
});

describe('Credential encryption key formats', () => {
  it('continues to use existing 64-character hex keys', async () => {
    const { encrypt, decrypt } = await loadCryptoWithKey(
      Buffer.alloc(32, 0x2a).toString('hex'),
    );
    const encrypted = encrypt('test credential');

    expect(decrypt(encrypted)).toBe('test credential');
  });

  it('accepts Render-generated base64 keys and interoperates with hex', async () => {
    const rawKey = Buffer.from(Array.from({ length: 32 }, (_, index) => index));
    const hexCrypto = await loadCryptoWithKey(rawKey.toString('hex'));
    const encrypted = hexCrypto.encrypt('test credential');

    const base64Crypto = await loadCryptoWithKey(rawKey.toString('base64'));

    expect(base64Crypto.decrypt(encrypted)).toBe('test credential');
  });

  it('rejects keys that are not 32-byte hex or canonical base64', async () => {
    const { encrypt } = await loadCryptoWithKey('not-a-valid-key');

    expect(() => encrypt('test credential')).toThrow(
      /64 hex characters or canonical base64/,
    );
  });
});