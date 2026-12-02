import { beforeEach, describe, expect, it, vi } from 'vitest';

const fs = vi.hoisted(() => ({
  readFile: vi.fn(),
  mkdir: vi.fn(),
  writeFile: vi.fn(),
}));

vi.mock('node:fs', () => ({ promises: fs }));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
});

describe('JSON database storage', () => {
  it('creates the database directory on the first write', async () => {
    fs.readFile.mockRejectedValue(Object.assign(new Error('not found'), { code: 'ENOENT' }));
    const { getDb, saveDb } = await import('../../../../database/adapters/json/src/store.js');

    await getDb();
    await saveDb();

    expect(fs.mkdir).toHaveBeenCalledWith(expect.stringContaining('database'), { recursive: true });
    expect(fs.writeFile).toHaveBeenCalledOnce();
  });

  it('does not silently replace corrupt database contents', async () => {
    fs.readFile.mockResolvedValue('{invalid json');
    const { getDb } = await import('../../../../database/adapters/json/src/store.js');

    await expect(getDb()).rejects.toThrow(SyntaxError);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});
