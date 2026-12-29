import { Kysely, PostgresDialect, type Transaction } from 'kysely';
import { Pool } from 'pg';
import type { DB } from './types';

export type Database = Kysely<DB>;
/** Hem bağlantı hem transaction kabul eden sorgular için. */
export type Queryable = Kysely<DB> | Transaction<DB>;
export type Trx = Transaction<DB>;
export const DATABASE = Symbol('DATABASE');

export function createDatabase(url: string): Database {
  const pool = new Pool({ connectionString: url, max: 15, connectionTimeoutMillis: 15000, statement_timeout: 15000 });
  pool.on('error', (e) => console.error('Boştaki veritabanı bağlantısı koptu:', e.message));
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}
