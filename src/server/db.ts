import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { config } from './config.ts';

pg.types.setTypeParser(20, Number); // bigint ids and seqs stay well under 2^53

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 15, connectionTimeoutMillis: 5000 });
pool.on('error', (e) => console.error('idle pg client:', e.message));

export const query = async <T extends pg.QueryResultRow>(sql: string, args: unknown[] = []) =>
  (await pool.query<T>(sql, args)).rows;

export async function transaction<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch((r) => (broken = r));
    throw e;
  } finally {
    c.release(broken);
  }
}

export async function migrate() {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  // Two instances may boot together, so take a lock while creating tables.
  await transaction(async (c) => {
    await c.query('select pg_advisory_xact_lock(7001)');
    await c.query(sql);
  });
}

/** A value created by whichever instance gets there first, then read by all. */
export async function setting<T>(key: string, make: () => T): Promise<T> {
  await query('insert into settings (key, value) values ($1, $2) on conflict do nothing', [key, JSON.stringify(make())]);
  return (await query<{ value: T }>('select value from settings where key = $1', [key]))[0].value;
}

export const uniqueViolation = (e: unknown) => (e as { code?: string }).code === '23505';
