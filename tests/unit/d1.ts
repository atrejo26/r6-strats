// The team server's database in tests: D1's API over node:sqlite, with its migrations applied, and
// an Http function that hands requests straight to the worker.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import worker, { type D1Like, type D1Statement, type Env } from '../../team-server/src/worker';
import type { Http } from '../../src/model/team-client';

export const SERVER = 'https://team-test.workers.dev';

/** A fresh database with the migrations applied. With `owner` (a public key), the server hosts the teams that key's owner approves. */
export function database(owner?: string): { env: Env; sql: DatabaseSync } {
  const sql = new DatabaseSync(':memory:');
  const dir = new URL('../../team-server/migrations/', import.meta.url);
  for (const name of readdirSync(dir).sort()) sql.exec(readFileSync(new URL(name, dir), 'utf8'));
  const statement = (query: string, values: SQLInputValue[] = []): D1Statement => ({
    bind: (...v: unknown[]) => statement(query, v as SQLInputValue[]),
    first: async <T>() => (sql.prepare(query).get(...values) ?? null) as T | null,
    all: async <T>() => ({ results: sql.prepare(query).all(...values) as T[] }),
    run: async () => ({ meta: { changes: Number(sql.prepare(query).run(...values).changes) } }),
  });
  const db: D1Like = {
    prepare: q => statement(q),
    async batch(items) {
      sql.exec('BEGIN');
      try {
        const out = [];
        for (const i of items) out.push(await i.run());
        sql.exec('COMMIT');
        return out;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return { env: owner ? { DB: db, OWNER_KEY: owner } : { DB: db }, sql };
}

let ip = 0;

/** Requests go to the worker as a browser's fetch would send them, each from a new address unless `from` is set. */
export function workerHttp(env: Env, from?: string): Http {
  return async req => {
    const headers: Record<string, string> = { 'CF-Connecting-IP': from ?? `10.0.0.${++ip % 250}` };
    if (req.token) headers.Authorization = `Bearer ${req.token}`;
    if (req.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await worker.fetch(new Request(req.url, { method: req.method, headers, body: req.body === undefined ? undefined : JSON.stringify(req.body) }), env);
    return { status: res.status, body: await res.json().catch(() => null) };
  };
}

/** Everything the server keeps, as one string, to check that no secret is in it. */
export const dump = (sql: DatabaseSync): string =>
  JSON.stringify(['teams', 'strats', 'sessions', 'attempts', 'spent'].map(t => sql.prepare(`SELECT * FROM ${t}`).all()));
