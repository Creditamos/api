import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StorageService } from './storage.service';

const USER = '01a232e5-48d6-7000-a7a4-daaa16af729f';
const PNG = {
  buffer: Buffer.from('fake-png'),
  mimetype: 'image/png',
  size: 8,
  originalname: 'a.png',
};

describe('StorageService.deleteAvatar (P34)', () => {
  let dir: string;
  let storage: StorageService;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'storage-test-'));
    for (const name of [
      'STORAGE_DRIVER',
      'STORAGE_LOCAL_DIR',
      'STORAGE_LOCAL_PREFIX',
      'STORAGE_PUBLIC_BASE_URL',
    ]) {
      saved[name] = process.env[name];
    }
    process.env.STORAGE_DRIVER = 'local';
    process.env.STORAGE_LOCAL_DIR = dir;
    process.env.STORAGE_LOCAL_PREFIX = '/uploads';
    process.env.STORAGE_PUBLIC_BASE_URL = '';
    storage = new StorageService();
  });

  afterAll(async () => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(dir, { recursive: true, force: true });
  });

  it('apaga a foto anterior do próprio usuário', async () => {
    const stored = await storage.saveAvatar(PNG, USER);
    const path = join(dir, stored.key);
    expect(existsSync(path)).toBe(true);

    expect(await storage.deleteAvatar(stored.url, USER)).toBe(true);
    expect(existsSync(path)).toBe(false);
  });

  it('arquivo que já não existe conta como apagado', async () => {
    expect(await storage.deleteAvatar(`/uploads/avatars/${USER}/nao-existe.png`, USER)).toBe(true);
  });

  it('não apaga foto de outro usuário nem arquivo fora de avatars/', async () => {
    const other = await storage.saveAvatar(PNG, 'outro-usuario');
    expect(await storage.deleteAvatar(other.url, USER)).toBe(false);
    expect(existsSync(join(dir, other.key))).toBe(true);

    expect(await storage.deleteAvatar('/uploads/clients/123/front.png', USER)).toBe(false);
    expect(
      await storage.deleteAvatar(`/uploads/avatars/${USER}/../outro-usuario/x.png`, USER),
    ).toBe(false);
    expect(await storage.deleteAvatar('https://exemplo.com/foto.png', USER)).toBe(false);
  });
});
