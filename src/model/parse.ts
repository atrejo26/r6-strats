// Reading untrusted values (from storage, a link or a file) into known shapes. Each helper
// returns a safe value or null, never throws, and never keeps more than the limits allow.
import type { Pt } from '../data/maps';
import { PLAYERS } from './limits';

export type Raw = Record<string, unknown>;

export const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

/** A string cut to `max` characters, or '' for anything else. */
export const str = (x: unknown, max: number): string => (typeof x === 'string' ? x.slice(0, max) : '');

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** A finite number clamped to 0-1, or null. */
export const num01 = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? clamp01(x) : null);

/** A point on the floor, clamped to it, or null. */
export function pt(x: unknown): Pt | null {
  if (!Array.isArray(x) || x.length !== 2) return null;
  const a = num01(x[0]), b = num01(x[1]);
  return a === null || b === null ? null : [a, b];
}

/** A player slot, or null (a team-wide item, or nonsense). */
export const slot = (x: unknown): number | null => (Number.isInteger(x) && (x as number) >= 0 && (x as number) < PLAYERS ? (x as number) : null);

/** A positive whole timestamp, or `fallback`. */
export const time = (x: unknown, fallback: number): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : fallback);

const ID = /^[A-Za-z0-9_-]{1,40}$/;
export const isId = (x: unknown): x is string => typeof x === 'string' && ID.test(x);

/** A random id: 12 characters of [0-9a-z], from the browser's secure random source. */
export function newId(): string {
  const b = new Uint8Array(9);
  crypto.getRandomValues(b);
  return Array.from(b, x => x.toString(36).padStart(2, '0')).join('').slice(0, 12);
}
