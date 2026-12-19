// What the team server's modules share: the database interface, its errors, and small helpers
// for time, hashing and comparing secrets.

export interface D1Result { meta: { changes: number } }
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<D1Result>;
}
export interface D1Like {
  prepare(query: string): D1Statement;
  batch(statements: D1Statement[]): Promise<D1Result[]>;
}
export interface Env {
  DB: D1Like;
  /** The owner's public key (`npm run owner -- setup`). Unset: the server holds one team's book. */
  OWNER_KEY?: string;
}

export const LIMITS = {
  body: 600_000,       // one request
  strat: 500_000,      // one encrypted strat
  key: 200,            // an encrypted team key
  strats: 2000,        // live strats in a book
  page: 200,           // changes sent at once
  session: 43_200,     // seconds a sign-in lasts (12 hours)
  window: 900,         // seconds a rate limit counts over (15 minutes)
} as const;

export const ENVELOPE = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/;
export const HASH = /^[a-f0-9]{64}$/;
export const ID = /^[A-Za-z0-9_-]{1,40}$/;
export const encoder = new TextEncoder();

export class Problem extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export const now = () => Math.floor(Date.now() / 1000);
export const hex = (bytes: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
export const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const digest = async (value: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));

/** Equal strings, compared in time that doesn't depend on where they differ. */
export function same(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export type Json = Record<string, unknown>;
