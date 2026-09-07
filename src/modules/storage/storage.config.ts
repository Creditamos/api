export type StorageDriver = 'local' | 's3';

export interface StorageConfig {
  driver: StorageDriver;
  /** Pasta base para o driver local (ex: ./uploads). */
  localDir: string;
  /** Prefixo público servido para arquivos locais (ex: /uploads). */
  localPublicPrefix: string;
  /** Base URL pública (ex: https://cdn.creditamos.com.br) — prefixa as URLs locais. */
  publicBaseUrl: string;
  s3Bucket: string;
  s3Region: string;
  s3Prefix: string;
}

function env(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

export function loadStorageConfig(): StorageConfig {
  const driver = env('STORAGE_DRIVER', 'local') as StorageDriver;
  if (driver !== 'local' && driver !== 's3') {
    throw new Error(`Invalid STORAGE_DRIVER: ${driver}. Use 'local' or 's3'.`);
  }
  return {
    driver,
    localDir: env('STORAGE_LOCAL_DIR', './uploads'),
    localPublicPrefix: env('STORAGE_LOCAL_PREFIX', '/uploads'),
    publicBaseUrl: env('STORAGE_PUBLIC_BASE_URL', '').replace(/\/$/, ''),
    s3Bucket: env('S3_BUCKET', ''),
    s3Region: env('S3_REGION', 'sa-east-1'),
    s3Prefix: env('S3_PREFIX', 'kyc-documents').replace(/\/$/, ''),
  };
}
