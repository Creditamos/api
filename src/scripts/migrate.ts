#!/usr/bin/env bun
import { createHash } from 'node:crypto';
import type { Stats } from 'node:fs';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SQL } from 'bun';

interface MigrationFile {
  filename: string;
  timestamp: string;
  sql: string;
  checksum: string;
}

interface AppliedMigration {
  version: string;
  filename: string;
  checksum: string;
  applied_at: Date;
  execution_ms: number;
}

const MIGRATIONS_DIR: string = join(__dirname, '..', '..', 'migrations');
const LOCK_KEY: number = 8291602;
const STATEMENT_TIMEOUT_MS: number = 30_000;

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

function nowTimestamp(): string {
  const d: Date = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}_${pad(d.getMonth() + 1)}_${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function parseFilename(filename: string): string | null {
  const match: RegExpMatchArray | null = filename.match(/^(\d{4}_\d{2}_\d{2}_\d{6})_(.+)\.sql$/);
  return match ? match[1] : null;
}

async function loadMigrationFiles(): Promise<MigrationFile[]> {
  const entries: string[] = await readdir(MIGRATIONS_DIR);
  const migrations: MigrationFile[] = [];

  for (const filename of entries.filter((f) => f.endsWith('.sql'))) {
    const timestamp: string | null = parseFilename(filename);

    if (!timestamp) {
      console.warn(`  skip: ${filename} (invalid filename format)`);
      continue;
    }

    const filePath: string = join(MIGRATIONS_DIR, filename);
    const fileStat: Stats = await stat(filePath);

    if (!fileStat.isFile()) continue;

    const sql: string = await readFile(filePath, 'utf-8');

    migrations.push({ filename, timestamp, sql, checksum: sha256(sql) });
  }

  return migrations.sort((a: MigrationFile, b: MigrationFile) =>
    a.timestamp.localeCompare(b.timestamp),
  );
}

async function ensureMigrationTable(db: SQL): Promise<void> {
  await db.unsafe(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version       VARCHAR(20)  PRIMARY KEY,
      filename      VARCHAR(255) NOT NULL,
      checksum      VARCHAR(64)  NOT NULL,
      applied_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
      execution_ms  INTEGER      NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_schema_migrations_version
      ON schema_migrations (version);
  `);
}

async function getAppliedMigrations(db: SQL): Promise<Map<string, AppliedMigration>> {
  const rows =
    await db`SELECT version, filename, checksum, applied_at, execution_ms FROM schema_migrations ORDER BY version`;
  const applied = new Map<string, AppliedMigration>();
  for (const row of rows) {
    applied.set(row.version, row as unknown as AppliedMigration);
  }
  return applied;
}

function validateChecksum(migration: MigrationFile, applied: AppliedMigration): boolean {
  return migration.checksum === applied.checksum;
}

function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current: string = '';
  let inDollarQuote: boolean = false;

  for (let i = 0; i < sql.length; i++) {
    if (sql[i] === '$' && sql[i + 1] === '$') {
      inDollarQuote = !inDollarQuote;
      current += '$$';
      i++;
      continue;
    }

    if (!inDollarQuote && sql[i] === ';') {
      current += ';';
      statements.push(current);
      current = '';
      continue;
    }

    current += sql[i];
  }

  if (current.trim()) {
    statements.push(current);
  }

  return statements;
}

function reverseSql(sql: string): string[] | null {
  const statements: string[] = splitStatements(sql);
  const drops: string[] = [];

  for (const stmt of statements) {
    const normalized: string = stmt.trim().replace(/;$/, '').trim();
    if (!normalized) continue;

    const firstLine: string = normalized.split('\n')[0].trim();

    if (/^DROP\s/i.test(firstLine)) return null;

    const createTableMatch = firstLine.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\S+)/i);
    if (createTableMatch) {
      const tableName = createTableMatch[1].replace(/"/g, '');
      drops.push(`DROP TABLE IF EXISTS ${tableName} CASCADE;`);
      continue;
    }

    const createViewMatch: RegExpMatchArray | null = firstLine.match(
      /^CREATE\s+VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?(\S+)/i,
    );
    if (createViewMatch) {
      const viewName = createViewMatch[1].replace(/"/g, '');
      drops.push(`DROP VIEW IF EXISTS ${viewName} CASCADE;`);
      continue;
    }

    const indexMatch: RegExpMatchArray | null = firstLine.match(
      /^CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?(\S+)/i,
    );
    if (indexMatch) {
      drops.push(`DROP INDEX IF EXISTS ${indexMatch[1].replace(/"/g, '')};`);
      continue;
    }

    const createMvwMatch: RegExpMatchArray | null = firstLine.match(
      /^CREATE\s+MATERIALIZED\s+VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?(\S+)/i,
    );
    if (createMvwMatch) {
      const viewName = createMvwMatch[1].replace(/"/g, '');
      drops.push(`DROP MATERIALIZED VIEW IF EXISTS ${viewName} CASCADE;`);
      continue;
    }

    return null;
  }

  return drops.length > 0 ? drops.reverse() : null;
}

async function runMigration(db: SQL, migration: MigrationFile): Promise<number> {
  const start: number = performance.now();
  const stmts: string[] = splitStatements(migration.sql);

  await db.begin(async (tx) => {
    await tx.unsafe(`SET LOCAL lock_timeout TO '10000'`);
    await tx.unsafe(`SET LOCAL statement_timeout TO '${STATEMENT_TIMEOUT_MS}'`);

    for (const stmt of stmts) {
      const trimmed: string = stmt.trim();
      if (!trimmed) continue;
      await tx.unsafe(trimmed);
    }

    await tx`
      INSERT INTO schema_migrations (version, filename, checksum, execution_ms)
      VALUES (${migration.timestamp}, ${migration.filename}, ${migration.checksum}, ${Math.round(performance.now() - start)})
    `;
  });

  return Math.round(performance.now() - start);
}

async function showStatus(db: SQL): Promise<void> {
  await ensureMigrationTable(db);
  const applied: Map<string, AppliedMigration> = await getAppliedMigrations(db);
  const migrations: MigrationFile[] = await loadMigrationFiles();

  console.log(`Migration status for creditamos\n`);

  if (applied.size === 0) {
    console.log('No migrations applied yet.\n');
  } else {
    console.log('Applied migrations:');
    for (const [version, row] of applied) {
      const file: MigrationFile | undefined = migrations.find((m) => m.timestamp === version);
      const checksumOk: boolean = file ? validateChecksum(file, row) : false;
      const status = file ? (checksumOk ? 'ok' : 'CHECKSUM MISMATCH') : 'FILE MISSING';
      console.log(
        `  ${version}  ${row.filename}  ${status}  (${row.execution_ms}ms, ${row.applied_at.toISOString()})`,
      );
    }
    console.log('');
  }

  const appliedVersions: Set<string> = new Set<string>(applied.keys());
  const pending: MigrationFile[] = migrations.filter((m) => !appliedVersions.has(m.timestamp));

  if (pending.length === 0) {
    console.log('All migrations applied.');
  } else {
    console.log('Pending migrations:');
    for (const m of pending) {
      console.log(`  ${m.timestamp}  ${m.filename}`);
    }
  }
}

async function runReset(db: SQL): Promise<void> {
  console.log('Rolling back all migrations...\n');

  await ensureMigrationTable(db);
  const applied: Map<string, AppliedMigration> = await getAppliedMigrations(db);
  const migrations: MigrationFile[] = await loadMigrationFiles();

  const toRollback: AppliedMigration[] = Array.from(applied.values()).sort((a, b) =>
    b.version.localeCompare(a.version),
  );

  if (toRollback.length === 0) {
    console.log('Nothing to rollback.');
    return;
  }

  for (const row of toRollback) {
    const file: MigrationFile | undefined = migrations.find((m) => m.timestamp === row.version);
    if (!file) {
      console.error(`  Cannot rollback ${row.filename} — file not found. Skipping.`);
      continue;
    }

    process.stdout.write(`  Rolling back ${row.filename}... `);

    const reversed: string[] | null = reverseSql(file.sql);
    if (!reversed) {
      console.log('SKIPPED (cannot auto-reverse)');
      continue;
    }

    try {
      await db.begin(async (tx) => {
        for (const stmt of reversed) {
          await tx.unsafe(stmt);
        }
        await tx`DELETE FROM schema_migrations WHERE version = ${row.version}`;
      });
      console.log('done');
    } catch (error: unknown) {
      if (error instanceof Error) {
        console.log(`FAILED (${error.message})`);
      } else {
        console.log('FAILED (Unknown error)');
      }
    }
  }

  console.log('\nRollback complete.');
}

async function runFresh(db: SQL): Promise<void> {
  console.log('Dropping all tables and re-running migrations...\n');

  await db.unsafe(`
    DO $$ DECLARE
      r RECORD;
    BEGIN
      FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
        EXECUTE 'DROP TABLE IF EXISTS public.' || quote_ident(r.tablename) || ' CASCADE';
      END LOOP;
      FOR r IN (SELECT matviewname FROM pg_matviews WHERE schemaname = 'public') LOOP
        EXECUTE 'DROP MATERIALIZED VIEW IF EXISTS public.' || quote_ident(r.matviewname) || ' CASCADE';
      END LOOP;
      FOR r IN (SELECT viewname FROM pg_views WHERE schemaname = 'public') LOOP
        EXECUTE 'DROP VIEW IF EXISTS public.' || quote_ident(r.viewname) || ' CASCADE';
      END LOOP;
    END $$;
  `);

  console.log('All tables/views/materialized views dropped.\n');
  console.log('Running all migrations...\n');

  await ensureMigrationTable(db);
  const migrations: MigrationFile[] = await loadMigrationFiles();

  for (const migration of migrations) {
    process.stdout.write(`  Applying ${migration.filename}... `);
    try {
      const ms = await runMigration(db, migration);
      console.log(`done (${ms}ms)`);
    } catch (error: unknown) {
      if (error instanceof Error) {
        console.log('FAILED');
        console.error(`  ${error.message}`);
      } else {
        console.log('FAILED');
        console.error(`  Unknown error occurred`);
      }
      process.exit(1);
    }
  }

  console.log(`\nFresh migration complete. ${migrations.length} migration(s) applied.`);
}

const usage = `
Usage: bun run migrate <command> [options]

Commands:
  create <name> [--table=<t>]  Create a new migration file (Laravel-style)
  migrate [opts]               Apply pending migrations (default)
  status                       Show migration status
  reset                        Rollback all applied migrations
  fresh                        Drop everything and re-run all migrations

Options:
  --dry-run        Show what would run without executing

Example:
  bun run migrate:make create_suppliers_table --table=suppliers
`;

async function acquireLock(db: SQL): Promise<void> {
  const [{ locked }] = await db`SELECT pg_try_advisory_lock(${LOCK_KEY}) AS locked`;
  if (!locked) {
    throw new Error('Could not acquire advisory lock. Another migration is running.');
  }
}

async function releaseLock(db: SQL): Promise<void> {
  await db`SELECT pg_advisory_unlock(${LOCK_KEY})`;
}

async function runCreate(args: string[]): Promise<void> {
  const name: string | undefined = args[0];
  if (!name) {
    console.error('Usage: bun run migrate:make <name> [--table=<table>]');
    process.exit(1);
  }

  if (!/^[a-z0-9_]+$/.test(name)) {
    console.error(`Invalid migration name: ${name}`);
    console.error(
      'Use only lowercase letters, numbers and underscores (e.g. create_suppliers_table).',
    );
    process.exit(1);
  }

  const timestamp: string = nowTimestamp();
  const filename: string = `${timestamp}_${name}.sql`;
  const filePath: string = join(MIGRATIONS_DIR, filename);

  try {
    await stat(filePath);
    console.error(`A migration with this name already exists: ${filename}`);
    process.exit(1);
  } catch {
    // file does not exist — ok to create
  }

  const tableArg: string | undefined = args.find((a) => a.startsWith('--table='));
  const table: string | undefined = tableArg?.split('=')[1]?.trim() || '';

  if (!/^[a-z0-9_]+$/.test(table)) {
    console.error(`Invalid --table value: ${table}`);
    process.exit(1);
  }

  const inferredTable: string | undefined = name.match(/^create_(.+)_table$/)?.[1]?.toLowerCase();
  const target: string = table || inferredTable || '';

  let sql: string = `-- Migration: ${name}\n\n`;
  if (target) {
    sql += [
      `CREATE TABLE ${target} (`,
      `    id UUID PRIMARY KEY DEFAULT uuidv7(),`,
      `    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,`,
      `    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP`,
      `);`,
      ``,
    ].join('\n');
  }

  await writeFile(filePath, sql, 'utf-8');
  console.log(`Created migration: migrations/${filename}`);
}

async function main(): Promise<void> {
  const command: string = process.argv[2] || 'migrate';
  const args: string[] = process.argv.slice(3);
  const dryRun: boolean = process.argv.includes('--dry-run');

  if (command === 'help' || process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(usage);
    return;
  }

  if (command === 'create') {
    await runCreate(args);
    return;
  }

  const db: SQL = new SQL({
    hostname: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'creditamos',
    username: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    max: 1,
  });

  try {
    const testRow = await db`SELECT 1 AS ok`;
    if (!testRow[0]?.ok) throw new Error('Connection test failed');
    console.log(`Connected to ${db.options.hostname}:${db.options.port}/${db.options.database}`);
  } catch (error: unknown) {
    if (error instanceof Error) {
      console.error(`Could not connect to database: ${error.message}`);
    } else {
      console.error(`Could not connect to database: Unknown error occurred`);
    }
    process.exit(1);
  }

  let locked = false;

  try {
    if (command !== 'status' || !dryRun) {
      await acquireLock(db);
      locked = true;
    }

    if (command === 'status') {
      await showStatus(db);
    } else if (command === 'reset') {
      await runReset(db);
    } else if (command === 'fresh') {
      await runFresh(db);
    } else {
      await ensureMigrationTable(db);
      const applied: Map<string, AppliedMigration> = await getAppliedMigrations(db);
      const migrations: MigrationFile[] = await loadMigrationFiles();

      console.log(
        `Found ${migrations.length} migration file(s), ${applied.size} already applied\n`,
      );

      const pending: MigrationFile[] = [];
      for (const m of migrations) {
        const existing: AppliedMigration | undefined = applied.get(m.timestamp);
        if (!existing) {
          pending.push(m);
        } else if (!validateChecksum(m, existing)) {
          console.error(`Checksum mismatch for ${m.filename}`);
          console.error(`  expected: ${m.checksum}`);
          console.error(`  got:      ${existing.checksum}`);
          console.error(
            '  This migration was modified after being applied. Manual intervention required.',
          );
          process.exit(1);
        }
      }

      if (pending.length === 0) {
        console.log('Database is up to date.');
      } else {
        console.log('Pending migrations:');
        for (const m of pending) {
          console.log(`  - ${m.filename}`);
        }
        console.log('');

        if (dryRun) {
          console.log('Dry run — no changes applied.');
        } else {
          let count = 0;
          for (const migration of pending) {
            process.stdout.write(`  Applying ${migration.filename}... `);
            try {
              const ms = await runMigration(db, migration);
              console.log(`done (${ms}ms)`);
              count++;
            } catch (error: unknown) {
              console.log('FAILED');
              if (error instanceof Error) {
                console.error(`\n  Error in ${migration.filename}:`);
                console.error(`  ${error.message}`);
              } else {
                console.error(`\n  Error in ${migration.filename}:`);
                console.error(`  Unknown error occurred`);
              }
              console.error('\nMigration stopped. Fix the error and re-run.');
              process.exit(1);
            }
          }
          console.log(`\n${count} migration(s) applied successfully.`);
        }
      }
    }
  } catch (error: unknown) {
    if (error instanceof Error) {
      console.error(`Fatal: ${error.message}`);
    } else {
      console.error(`Fatal: Unknown error occurred`);
    }
    process.exit(1);
  } finally {
    if (locked) await releaseLock(db);
    await db.close();
  }
}

main();
