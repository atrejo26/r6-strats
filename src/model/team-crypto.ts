// End-to-end encryption for a team strat book, the same scheme as the stats app's team workspace.
// It all runs in the browser, so the team server, and whoever runs it, only ever receives:
//   - account: a SHA-256 hash of the team's name, never the name;
//   - proofs: values derived from the PIN and the recovery code that the server can check, but that
//     can't be turned back into either or used to decrypt anything;
//   - the team key, encrypted with the PIN and again with the recovery code;
//   - each strat, compressed then encrypted with the team key (AES-256-GCM), bound to its id so
//     the server can't swap one strat for another.
// Keys come from PBKDF2-SHA-256 then HKDF: one branch is the proof, the other opens the team key.
// The PIN (96 bits) and recovery code (192 bits) are made here, never by the server.
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';

export const ITERATIONS = 200_000;
const ENVELOPE = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/;
const MAX_PLAIN = 2_000_000;  // bytes of JSON a strat may inflate to
const encoder = new TextEncoder();

const hex = (bytes: ArrayBuffer | Uint8Array): string => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const unhex = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(text.match(/../g) ?? [], p => parseInt(p, 16));
const random = (n: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(n));

export function b64(bytes: ArrayBuffer | Uint8Array): string {
  const view = new Uint8Array(bytes);
  let text = '';
  for (let i = 0; i < view.length; i += 0x8000) text += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const unb64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/** Something went wrong in a way the person can act on; the message says how. `status` is the server's answer, if any. */
export class TeamError extends Error {
  constructor(message: string, readonly status = 0) { super(message); }
}

/** A team's name as typed, tidied: what everyone must type the same way. */
export function teamName(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length < 3 || t.length > 60) throw new TeamError('A team name is 3 to 60 characters.');
  return t;
}

/** The team's id on the server: a hash of its name, so the server never learns the name. */
export async function account(name: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(`r6-strats-team:v1:${teamName(name).toLowerCase()}`)));
}

export interface Credentials { account: string; proof: string; opener: CryptoKey }

/** The proof the server checks, and the key that opens the team key, both from one secret (a PIN or recovery code). */
export async function credentials(acct: string, secret: string): Promise<Credentials> {
  const s = secret.trim().toLowerCase();
  if (!/^[a-f0-9]{24,64}$/.test(s)) throw new TeamError('Enter the PIN or recovery code exactly as it was given.');
  const base = await crypto.subtle.importKey('raw', encoder.encode(s), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(`r6-strats-team:v1:${acct}`), iterations: ITERATIONS }, base, 256);
  const branch = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const info = (label: string): HkdfParams => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: encoder.encode(`r6-strats-team:v1:${label}`) });
  return {
    account: acct,
    proof: hex(await crypto.subtle.deriveBits(info('proof'), branch, 256)),
    opener: await crypto.subtle.deriveKey(info('key'), branch, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  };
}

async function seal(key: CryptoKey, bytes: Uint8Array<ArrayBuffer>, context: string): Promise<string> {
  const iv = random(12);
  const out = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(context) }, key, bytes);
  return `v1.${b64(iv)}.${b64(out)}`;
}

async function unseal(key: CryptoKey, text: unknown, context: string): Promise<Uint8Array> {
  if (typeof text !== 'string' || !ENVELOPE.test(text)) throw new TeamError("The team book sent something that isn't encrypted the way this app expects.");
  const [, iv, data] = text.split('.');
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: encoder.encode(context) }, key, unb64(data)));
  } catch {
    throw new TeamError("This PIN or recovery code doesn't open the team book, or its data was changed.");
  }
}

/** The team key, ready to encrypt and decrypt strats. */
export const teamKey = (keyHex: string): Promise<CryptoKey> => crypto.subtle.importKey('raw', unhex(keyHex), 'AES-GCM', false, ['encrypt', 'decrypt']);

export interface Locked {
  pin: string;
  recovery: string;
  /** What the server keeps: the proofs and the team key sealed under each secret. */
  proof: string;
  recovery_proof: string;
  key_pin: string;
  key_recovery: string;
}

/** A new PIN and recovery code, and the team key sealed under each. */
export async function lock(acct: string, keyHex: string): Promise<Locked> {
  const pin = hex(random(12)), recovery = hex(random(24)), raw = unhex(keyHex);
  const [byPin, byRecovery] = await Promise.all([credentials(acct, pin), credentials(acct, recovery)]);
  return {
    pin, recovery, proof: byPin.proof, recovery_proof: byRecovery.proof,
    key_pin: await seal(byPin.opener, raw, `${acct}:pin`),
    key_recovery: await seal(byRecovery.opener, raw, `${acct}:recovery`),
  };
}

/** A new team: its account, a new random team key, and that key locked under a new PIN and recovery code. */
export async function createTeam(name: string): Promise<{ account: string; key: string; locked: Locked }> {
  const acct = await account(name), key = hex(random(32));
  return { account: acct, key, locked: await lock(acct, key) };
}

/** The team key (hex) from the sealed copy the server returned, opened with `creds`. */
export async function openKey(creds: Credentials, sealed: unknown, which: 'pin' | 'recovery'): Promise<string> {
  return hex(await unseal(creds.opener, sealed, `${creds.account}:${which}`));
}

/** A strat (any JSON) compressed and encrypted for the server, bound to the team and its id. */
export async function encryptStrat(key: CryptoKey, acct: string, id: string, value: unknown): Promise<string> {
  return seal(key, deflateSync(strToU8(JSON.stringify(value)), { level: 6 }) as Uint8Array<ArrayBuffer>, `${acct}:strat:${id}`);
}

/** A strat from the server, decrypted: untrusted JSON for sanitize(), or an error if it was altered or moved. */
export async function decryptStrat(key: CryptoKey, acct: string, id: string, data: unknown): Promise<unknown> {
  const packed = await unseal(key, data, `${acct}:strat:${id}`);
  try {
    // inflating into a fixed buffer stops at its size: a strat that fills it is too large to trust
    const plain = inflateSync(packed, { out: new Uint8Array(MAX_PLAIN + 1) });
    if (plain.length > MAX_PLAIN) throw new TeamError('A strat in the team book is too large.');
    return JSON.parse(strFromU8(plain));
  } catch (e) {
    throw e instanceof TeamError ? e : new TeamError('A strat in the team book is damaged.');
  }
}
