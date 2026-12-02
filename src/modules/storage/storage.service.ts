import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join, posix } from 'node:path';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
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

  /** Salva a foto do usuário em `avatars/<userId>/` (local ou S3, como os documentos). */
  public async saveAvatar(file: UploadedKycFile, userId: string): Promise<StoredFile> {
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Empty file upload');
    }
    if (file.size > AVATAR_MAX_FILE_SIZE) {
      throw new BadRequestException(`File too large: max ${AVATAR_MAX_FILE_SIZE / 1024 / 1024}MB`);
    }
    if (!AVATAR_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(
        `Unsupported file type: ${file.mimetype}. Allowed: JPG, PNG, WEBP`,
      );
    }

    const ext: string = EXT_BY_MIME[file.mimetype] ?? 'bin';
    const key: string = posix.join('avatars', userId, `${randomUUIDv7()}.${ext}`);

    if (this.config.driver === 's3') {
      return this.saveToS3(file, key);
    }
    return this.saveLocal(file, key);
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
