import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { imageTypeFromBytes, StorageService } from './storage.service';

const USER = '01a232e5-48d6-7000-a7a4-daaa16af729f';
const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG = {
  buffer: Buffer.concat([PNG_HEADER, Buffer.from('avatar')]),
  mimetype: 'image/png',
  size: 14,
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

describe('StorageService signatures (L22)', () => {
  const PNG_BYTES = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('assinatura'),
  ]);
  let dir: string;
  let storage: StorageService;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'signature-test-'));
    for (const name of ['STORAGE_DRIVER', 'STORAGE_LOCAL_DIR']) saved[name] = process.env[name];
    process.env.STORAGE_DRIVER = 'local';
    process.env.STORAGE_LOCAL_DIR = dir;
    storage = new StorageService();
  });

  afterAll(async () => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(dir, { recursive: true, force: true });
  });

  it('salva e lê a assinatura do cliente em signatures/', async () => {
    const stored = await storage.saveSignature(PNG_BYTES, USER);
    expect(stored.key.startsWith(`signatures/${USER}/`)).toBe(true);
    expect(Buffer.from(await storage.readSignature(stored.key)).equals(PNG_BYTES)).toBe(true);
  });

  it('recusa o que não é PNG', async () => {
    await expect(storage.saveSignature(Buffer.from('nao-e-png'), USER)).rejects.toThrow('PNG');
  });

  it('não lê arquivos fora de signatures/', async () => {
    const avatar = await storage.saveAvatar(PNG, USER);
    await expect(storage.readSignature(avatar.key)).rejects.toThrow('Assinatura não encontrada');
    await expect(storage.readSignature('signatures/../avatars/x.png')).rejects.toThrow(
      'Assinatura não encontrada',
    );
  });
});

describe('StorageService lead documents (L25)', () => {
  const LEAD = '01a25bf5-93ac-7000-9678-107fa18774c4';
  const OTHER = '01a25bf5-93ac-7000-9678-000000000000';
  const PDF = {
    buffer: Buffer.from('%PDF-1.4 cnh'),
    mimetype: 'application/pdf',
    size: 12,
    originalname: 'cnh.pdf',
  };
  let dir: string;
  let storage: StorageService;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'lead-doc-test-'));
    for (const name of ['STORAGE_DRIVER', 'STORAGE_LOCAL_DIR', 'STORAGE_PUBLIC_BASE_URL']) {
      saved[name] = process.env[name];
    }
    process.env.STORAGE_DRIVER = 'local';
    process.env.STORAGE_LOCAL_DIR = dir;
    process.env.STORAGE_PUBLIC_BASE_URL = 'https://api.example.test';
    storage = new StorageService();
  });

  afterAll(async () => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(dir, { recursive: true, force: true });
  });

  it('lê o documento do próprio contato pela URL salva', async () => {
    const stored = await storage.saveLeadDocument(PDF, LEAD, 'cnh');
    expect(stored.key.startsWith(`leads/${LEAD}/cnh-`)).toBe(true);
    const data = await storage.readLeadDocument(stored.url, LEAD);
    expect(Buffer.from(data).equals(PDF.buffer)).toBe(true);
  });

  it('não lê documento de outro contato nem fora de leads/', async () => {
    const stored = await storage.saveLeadDocument(PDF, LEAD, 'cnh');
    await expect(storage.readLeadDocument(stored.url, OTHER)).rejects.toThrow(
      'Documento não encontrado',
    );
    const avatar = await storage.saveAvatar(PNG, USER);
    await expect(storage.readLeadDocument(avatar.url, LEAD)).rejects.toThrow(
      'Documento não encontrado',
    );
    await expect(
      storage.readLeadDocument(`/uploads/leads/${LEAD}/../../avatars/x.png`, LEAD),
    ).rejects.toThrow('Documento não encontrado');
    await expect(
      storage.readLeadDocument(`/uploads/leads/${LEAD}/nao-existe.pdf`, LEAD),
    ).rejects.toThrow('Documento não encontrado');
  });
});

describe('Foto do perfil confere o conteúdo (P53)', () => {
  it('reconhece PNG, JPG e WEBP pela assinatura', () => {
    expect(imageTypeFromBytes(PNG.buffer)).toBe('image/png');
    expect(imageTypeFromBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(imageTypeFromBytes(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(imageTypeFromBytes(Buffer.from('nao-e-imagem'))).toBeNull();
  });

  it('recusa arquivo que não é imagem mesmo com tipo image/png', async () => {
    const storage = new StorageService();
    await expect(
      storage.saveAvatar({ ...PNG, buffer: Buffer.from('fake-png'), size: 8 }, USER),
    ).rejects.toThrow('não é uma imagem');
  });
});

describe('StorageService quote documents (F24)', () => {
  const OTHER = '01a232e5-48d6-7000-a7a4-daaa16af7300';
  const PDF = Buffer.from('%PDF-1.4\ncotacao');
  let dir: string;
  let storage: StorageService;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'quote-test-'));
    for (const name of ['STORAGE_DRIVER', 'STORAGE_LOCAL_DIR']) saved[name] = process.env[name];
    process.env.STORAGE_DRIVER = 'local';
    process.env.STORAGE_LOCAL_DIR = dir;
    storage = new StorageService();
  });

  afterAll(async () => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(dir, { recursive: true, force: true });
  });

  const file = (buffer: Buffer) => ({
    buffer,
    mimetype: 'application/octet-stream',
    size: buffer.length,
    originalname: 'cotacao.pdf',
  });

  it('salva e lê a cotação da proposta em proposals/<id>/', async () => {
    const stored = await storage.saveProposalDocument(file(PDF), USER);
    expect(stored.key.startsWith(`proposals/${USER}/`)).toBe(true);
    expect(stored.mimeType).toBe('application/pdf');
    expect(Buffer.from(await storage.readProposalDocument(stored.key, USER)).equals(PDF)).toBe(
      true,
    );
  });

  it('recusa o que não é PDF e não lê a cotação de outra proposta', async () => {
    await expect(
      storage.saveProposalDocument(file(Buffer.from('nao-e-pdf')), USER),
    ).rejects.toThrow('PDF');
    const stored = await storage.saveProposalDocument(file(PDF), USER);
    await expect(storage.readProposalDocument(stored.key, OTHER)).rejects.toThrow(
      'Cotação não encontrada',
    );
  });
});
