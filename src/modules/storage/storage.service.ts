import { createHash } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, posix, resolve, sep } from 'node:path';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUIDv7, S3Client } from 'bun';
import { loadStorageConfig, type StorageConfig } from './storage.config';

export type KycDocumentSide = 'front' | 'back';

export interface UploadedKycFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
  fieldname?: string;
}

export interface StoredFile {
  url: string;
  key: string;
  mimeType: string;
  size: number;
}

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
};

export const KYC_MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

/** Assinatura desenhada no aceite: PNG de até 512 KB. */
export const SIGNATURE_MAX_FILE_SIZE = 512 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PDF_MAGIC = Buffer.from('%PDF-');

/** Foto do usuário: só imagens comuns de navegador, até 2 MB. */
export const AVATAR_MAX_FILE_SIZE = 2 * 1024 * 1024;
const AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly config: StorageConfig = loadStorageConfig();

  public get driver(): StorageConfig['driver'] {
    return this.config.driver;
  }

  public async saveKycDocument(
    file: UploadedKycFile,
    clientId: string,
    side: KycDocumentSide,
  ): Promise<StoredFile> {
    this.assertValidFile(file);
    const ext: string = EXT_BY_MIME[file.mimetype] ?? 'bin';

    const fingerprint: string = createHash('sha256').update(file.buffer).digest('hex').slice(0, 12);

    const key: string = posix.join(
      'clients',
      clientId,
      `${side}-${fingerprint}-${randomUUIDv7().slice(0, 8)}.${ext}`,
    );

    if (this.config.driver === 's3') {
      return this.saveToS3(file, key);
    }
    return this.saveLocal(file, key);
  }

  /** Valida um documento (tipo e tamanho) sem salvar: usado antes de gravar vários. */
  public validateDocument(file: UploadedKycFile): void {
    this.assertValidFile(file);
  }

  /**
   * Salva um documento enviado por um formulário da landing em `leads/<leadId>/`.
   * Mesmas regras dos documentos KYC: imagem ou PDF, até 10 MB. O arquivo é
   * privado: leia com {@link readLeadDocument}.
   */
  public async saveLeadDocument(
    file: UploadedKycFile,
    leadId: string,
    field: string,
  ): Promise<StoredFile> {
    this.assertValidFile(file);
    const ext: string = EXT_BY_MIME[file.mimetype] ?? 'bin';
    const safeField: string = field.replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'arquivo';
    const key: string = posix.join('leads', leadId, `${safeField}-${randomUUIDv7()}.${ext}`);

    if (this.config.driver === 's3') {
      return this.saveToS3(file, key);
    }
    return this.saveLocal(file, key);
  }

  /**
   * Salva a assinatura do cliente em `signatures/<clientId>/`. O arquivo é
   * privado: guarde o `key` e leia com {@link readSignature} (no driver local
   * a API não serve `signatures/` em `/uploads`).
   */
  public async saveSignature(png: Buffer, clientId: string): Promise<StoredFile> {
    if (png.length === 0 || !png.subarray(0, 8).equals(PNG_MAGIC)) {
      throw new BadRequestException('A assinatura deve ser uma imagem PNG');
    }
    if (png.length > SIGNATURE_MAX_FILE_SIZE) {
      throw new BadRequestException('A assinatura é grande demais');
    }
    const key: string = posix.join('signatures', clientId, `${randomUUIDv7()}.png`);
    const file: UploadedKycFile = {
      buffer: png,
      mimetype: 'image/png',
      size: png.length,
      originalname: 'assinatura.png',
    };
    if (this.config.driver === 's3') {
      return this.saveToS3(file, key);
    }
    return this.saveLocal(file, key);
  }

  /**
   * Lê uma assinatura pelo `key` que {@link saveSignature} devolveu.
   * @throws NotFoundException quando o arquivo não existe ou o key é inválido.
   */
  public async readSignature(key: string): Promise<Uint8Array> {
    const prefix: string =
      this.config.driver === 's3' && this.config.s3Prefix ? `${this.config.s3Prefix}/` : '';
    if (!key.startsWith(`${prefix}signatures/`) || key.split('/').includes('..')) {
      throw new NotFoundException('Assinatura não encontrada');
    }
    try {
      if (this.config.driver === 's3') {
        return new Uint8Array(
          await new S3Client({ bucket: this.config.s3Bucket, region: this.config.s3Region })
            .file(key)
            .arrayBuffer(),
        );
      }
      const root: string = resolve(this.config.localDir);
      const absolutePath: string = resolve(root, key);
      if (!absolutePath.startsWith(root + sep)) throw new NotFoundException();
      return await readFile(absolutePath);
    } catch {
      throw new NotFoundException('Assinatura não encontrada');
    }
  }

  /**
   * Lê um documento de cadastro da landing pela URL que {@link saveLeadDocument}
   * devolveu. Esses documentos são privados (a API não serve `leads/` em
   * `/uploads`): só saem pelo painel, com login.
   * @throws NotFoundException quando o arquivo não existe ou está fora de `leads/<leadId>/`.
   */
  public async readLeadDocument(url: string, leadId: string): Promise<Uint8Array> {
    const key: string | null = this.keyFromUrl(url);
    if (!key?.startsWith(`leads/${leadId}/`) || key.split('/').includes('..')) {
      throw new NotFoundException('Documento não encontrado');
    }
    try {
      if (this.config.driver === 's3') {
        const objectKey: string = this.config.s3Prefix
          ? posix.join(this.config.s3Prefix, key)
          : key;
        return new Uint8Array(
          await new S3Client({ bucket: this.config.s3Bucket, region: this.config.s3Region })
            .file(objectKey)
            .arrayBuffer(),
        );
      }
      const root: string = resolve(this.config.localDir);
      const absolutePath: string = resolve(root, key);
      if (!absolutePath.startsWith(root + sep)) throw new NotFoundException();
      return await readFile(absolutePath);
    } catch {
      throw new NotFoundException('Documento não encontrado');
    }
  }

  /**
   * F24: cotação (PDF, até 10 MB) de uma proposta, em `proposals/<id>/`.
   * Privada: guarde o `key` e leia com {@link readProposalDocument}.
   */
  public async saveProposalDocument(
    file: UploadedKycFile,
    proposalId: string,
  ): Promise<StoredFile> {
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Envie o arquivo da cotação.');
    }
    if (file.size > KYC_MAX_FILE_SIZE) {
      throw new BadRequestException('A cotação pode ter no máximo 10 MB.');
    }
    if (!file.buffer.subarray(0, 5).equals(PDF_MAGIC)) {
      throw new BadRequestException('A cotação deve ser um arquivo PDF.');
    }
    const key: string = posix.join('proposals', proposalId, `cotacao-${randomUUIDv7()}.pdf`);
    const pdf: UploadedKycFile = { ...file, mimetype: 'application/pdf' };
    if (this.config.driver === 's3') {
      return this.saveToS3(pdf, key);
    }
    return this.saveLocal(pdf, key);
  }

  /**
   * F52: documento do veículo (foto ou PDF, até 10 MB) mandado pelo WhatsApp, em
   * `proposals/<id>/`. O tipo vem do conteúdo, não do que o remetente informou.
   * Privado: guarde o `key` e leia com {@link readProposalDocument}.
   */
  public async saveVehicleDocument(buffer: Buffer, proposalId: string): Promise<StoredFile> {
    const mimetype: string | null = buffer.subarray(0, 5).equals(PDF_MAGIC)
      ? 'application/pdf'
      : imageTypeFromBytes(buffer);
    if (!mimetype) throw new BadRequestException('Envie uma foto ou um PDF.');
    const file: UploadedKycFile = { buffer, mimetype, size: buffer.length, originalname: '' };
    this.assertValidFile(file);
    const key: string = posix.join(
      'proposals',
      proposalId,
      `documento-veiculo-${randomUUIDv7()}.${EXT_BY_MIME[mimetype]}`,
    );
    return this.config.driver === 's3' ? this.saveToS3(file, key) : this.saveLocal(file, key);
  }

  /** F52: apaga um arquivo de `proposals/` de uma indicação que não foi enviada. Nunca lança. */
  public async deleteProposalFile(key: string): Promise<void> {
    const prefix: string =
      this.config.driver === 's3' && this.config.s3Prefix ? `${this.config.s3Prefix}/` : '';
    if (!key.startsWith(`${prefix}proposals/`) || key.split('/').includes('..')) return;
    try {
      if (this.config.driver === 's3') {
        await new S3Client({ bucket: this.config.s3Bucket, region: this.config.s3Region }).delete(
          key,
        );
        return;
      }
      await unlink(resolve(this.config.localDir, key));
    } catch (error) {
      this.logger.warn(`Failed to delete ${key}: ${(error as Error).message}`);
    }
  }

  /** Lê a cotação (ou o documento do veículo) pelo `key` que o envio devolveu. */
  public async readProposalDocument(key: string, proposalId: string): Promise<Uint8Array> {
    const prefix: string =
      this.config.driver === 's3' && this.config.s3Prefix ? `${this.config.s3Prefix}/` : '';
    if (!key.startsWith(`${prefix}proposals/${proposalId}/`) || key.split('/').includes('..')) {
      throw new NotFoundException('Cotação não encontrada');
    }
    try {
      if (this.config.driver === 's3') {
        return new Uint8Array(
          await new S3Client({ bucket: this.config.s3Bucket, region: this.config.s3Region })
            .file(key)
            .arrayBuffer(),
        );
      }
      const root: string = resolve(this.config.localDir);
      const absolutePath: string = resolve(root, key);
      if (!absolutePath.startsWith(root + sep)) throw new NotFoundException();
      return await readFile(absolutePath);
    } catch {
      throw new NotFoundException('Cotação não encontrada');
    }
  }

  /** Salva a foto do usuário em `avatars/<userId>/` (local ou S3, como os documentos). */
  public async saveAvatar(file: UploadedKycFile, userId: string): Promise<StoredFile> {
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Empty file upload');
    }
    if (file.size > AVATAR_MAX_FILE_SIZE) {
      throw new BadRequestException(
        `A foto pode ter no máximo ${AVATAR_MAX_FILE_SIZE / 1024 / 1024} MB.`,
      );
    }
    if (!AVATAR_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException('Envie uma imagem JPG, PNG ou WEBP.');
    }
    // P53: o tipo informado pelo navegador não basta — confere o conteúdo.
    if (imageTypeFromBytes(file.buffer) !== file.mimetype) {
      throw new BadRequestException('O arquivo não é uma imagem JPG, PNG ou WEBP válida.');
    }

    const ext: string = EXT_BY_MIME[file.mimetype] ?? 'bin';
    const key: string = posix.join('avatars', userId, `${randomUUIDv7()}.${ext}`);

    if (this.config.driver === 's3') {
      return this.saveToS3(file, key);
    }
    return this.saveLocal(file, key);
  }

  /**
   * Apaga a foto anterior do usuário (P34). Só aceita arquivos em `avatars/<userId>/`
   * deste storage; qualquer outra URL é ignorada. Nunca lança: uma falha ao apagar
   * só gera um aviso no log, para não atrapalhar a troca da foto.
   * @returns `true` quando o arquivo foi apagado (ou já não existia).
   */
  public async deleteAvatar(url: string | null | undefined, userId: string): Promise<boolean> {
    const key: string | null = url ? this.keyFromUrl(url) : null;
    if (!key?.startsWith(`avatars/${userId}/`) || key.split('/').includes('..')) {
      if (url) this.logger.warn(`Avatar not deleted: URL outside avatars/${userId}/ (${url})`);
      return false;
    }

    try {
      if (this.config.driver === 's3') {
        const objectKey: string = this.config.s3Prefix
          ? posix.join(this.config.s3Prefix, key)
          : key;
        await new S3Client({ bucket: this.config.s3Bucket, region: this.config.s3Region }).delete(
          objectKey,
        );
      } else {
        const root: string = resolve(this.config.localDir);
        const absolutePath: string = resolve(root, key);
        if (!absolutePath.startsWith(root + sep)) return false;
        await unlink(absolutePath).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
      this.logger.log(`Old avatar deleted: ${key}`);
      return true;
    } catch (error) {
      this.logger.warn(`Failed to delete old avatar ${key}`, (error as Error).stack);
      return false;
    }
  }

  /** Caminho do arquivo (sem o `S3_PREFIX`) a partir da URL que este storage gerou. */
  private keyFromUrl(url: string): string | null {
    if (this.config.driver === 's3') {
      const base = `https://${this.config.s3Bucket}.s3.${this.config.s3Region}.amazonaws.com/`;
      if (!url.startsWith(base)) return null;
      const objectKey: string = url.slice(base.length);
      const prefix: string = this.config.s3Prefix ? `${this.config.s3Prefix}/` : '';
      return objectKey.startsWith(prefix) ? objectKey.slice(prefix.length) : null;
    }

    let path: string = url;
    if (this.config.publicBaseUrl && path.startsWith(this.config.publicBaseUrl)) {
      path = path.slice(this.config.publicBaseUrl.length);
    }
    const prefix = `${this.config.localPublicPrefix.replace(/\/$/, '')}/`;
    return path.startsWith(prefix) ? path.slice(prefix.length) : null;
  }

  private assertValidFile(file: UploadedKycFile): void {
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Empty file upload');
    }
    if (file.size > KYC_MAX_FILE_SIZE) {
      throw new BadRequestException(`File too large: max ${KYC_MAX_FILE_SIZE / 1024 / 1024}MB`);
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(
        `Unsupported file type: ${file.mimetype}. Allowed: JPG, PNG, WEBP, HEIC, PDF`,
      );
    }
  }

  private async saveLocal(file: UploadedKycFile, key: string): Promise<StoredFile> {
    const absolutePath: string = isAbsolute(this.config.localDir)
      ? join(this.config.localDir, key)
      : join(process.cwd(), this.config.localDir, key);
    await mkdir(join(absolutePath, '..'), { recursive: true });
    await writeFile(absolutePath, file.buffer);

    const publicPath: string = posix.join(this.config.localPublicPrefix, key);

    const url: string = this.config.publicBaseUrl
      ? `${this.config.publicBaseUrl}${publicPath}`
      : publicPath;

    this.logger.log(`KYC document saved locally: ${key}`);
    return { url, key, mimeType: file.mimetype, size: file.size };
  }

  /**
   * Driver S3 via bun:rim nativo (`import { S3Client } from 'bun'`).
   * Credenciais/bucket/região vêm das env vars `S3_*` (ou fallback `AWS_*`)
   * já lidas pelo Bun no boot — nenhum SDK externo é necessário.
   */
  private async saveToS3(file: UploadedKycFile, key: string): Promise<StoredFile> {
    if (!this.config.s3Bucket) {
      throw new BadRequestException('S3_BUCKET is not configured');
    }
    const objectKey: string = this.config.s3Prefix ? posix.join(this.config.s3Prefix, key) : key;
    try {
      const client: S3Client = new S3Client({
        bucket: this.config.s3Bucket,
        region: this.config.s3Region,
      });

      await client.write(objectKey, file.buffer, { type: file.mimetype });
    } catch (error: unknown) {
      this.logger.error(`S3 upload failed for ${objectKey}`, (error as Error).stack);
      throw new BadRequestException(
        'Failed to upload document. Check STORAGE_DRIVER=s3 and S3_* env vars.',
      );
    }
    const url = `https://${this.config.s3Bucket}.s3.${this.config.s3Region}.amazonaws.com/${objectKey}`;
    return { url, key: objectKey, mimeType: file.mimetype, size: file.size };
  }
}

/** Tipo da imagem pela assinatura dos primeiros bytes (JPG, PNG ou WEBP). */
export function imageTypeFromBytes(bytes: Uint8Array): string | null {
  const starts = (signature: number[], offset = 0): boolean =>
    signature.every((byte, index) => bytes[offset + index] === byte);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg';
  // RIFF....WEBP
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  return null;
}
