export interface PasswordEntry {
  id: string;
  siteName: string;
  domain: string;
  url: string;
  username: string;
  password: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface EncryptedVaultBlob {
  version: 1;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  updatedAt: number;
}

export interface PasswordGeneratorOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
}

export type PasswordStrengthLevel = 'weak' | 'fair' | 'good' | 'strong';

export const VAULT_STORAGE_KEY = 'vortex_gx_encrypted_vault_v1';
const PBKDF2_ITERATIONS = 150_000;

function getSubtleCrypto(): SubtleCrypto {
  if (typeof globalThis.crypto?.subtle === 'undefined') {
    throw new Error('Web Crypto API is unavailable in this environment');
  }
  return globalThis.crypto.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function normalizeCredentialDomain(rawInput: string): { domain: string; url: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) return { domain: '', url: '' };
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { domain: '', url: '' };
    }
    const domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return { domain, url: parsed.origin };
  } catch {
    const cleaned = trimmed.toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9.-]/g, '');
    return cleaned ? { domain: cleaned, url: `https://${cleaned}` } : { domain: '', url: '' };
  }
}

export function doesEntryMatchUrl(entry: Pick<PasswordEntry, 'domain'>, activeUrl: string): boolean {
  if (!entry.domain || !activeUrl) return false;
  try {
    const parsed = new URL(activeUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const target = entry.domain.toLowerCase().replace(/^www\./, '');
    return host === target || host.endsWith(`.${target}`);
  } catch {
    return false;
  }
}

export async function deriveVaultKey(
  masterPassword: string,
  salt: Uint8Array
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(masterPassword),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptVaultEntries(
  entries: PasswordEntry[],
  masterPassword: string,
  existingSaltB64?: string
): Promise<EncryptedVaultBlob> {
  const subtle = getSubtleCrypto();
  const salt = existingSaltB64
    ? base64ToBytes(existingSaltB64)
    : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveVaultKey(masterPassword, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify({ entries }));
  const cipherBuf = await subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plaintext);

  return {
    version: 1,
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(cipherBuf)),
    updatedAt: Date.now(),
  };
}

export async function decryptVaultEntries(
  blob: EncryptedVaultBlob,
  masterPassword: string
): Promise<PasswordEntry[]> {
  if (!blob || blob.version !== 1 || !blob.saltB64 || !blob.ivB64 || !blob.ciphertextB64) {
    throw new Error('Invalid vault format');
  }
  const subtle = getSubtleCrypto();
  const salt = base64ToBytes(blob.saltB64);
  const iv = base64ToBytes(blob.ivB64);
  const ciphertext = base64ToBytes(blob.ciphertextB64);
  const key = await deriveVaultKey(masterPassword, salt);

  try {
    const plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    const decoded = JSON.parse(new TextDecoder().decode(plainBuf)) as {
      entries?: PasswordEntry[];
    };
    return Array.isArray(decoded.entries) ? decoded.entries : [];
  } catch {
    throw new Error('Incorrect master password');
  }
}

export function loadEncryptedVaultFromStorage(): EncryptedVaultBlob | null {
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EncryptedVaultBlob;
    if (parsed && parsed.version === 1 && parsed.saltB64 && parsed.ivB64 && parsed.ciphertextB64) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveEncryptedVaultToStorage(blob: EncryptedVaultBlob): void {
  localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(blob));
}

export function clearEncryptedVaultStorage(): void {
  localStorage.removeItem(VAULT_STORAGE_KEY);
}

export function generateStrongPassword(
  options: PasswordGeneratorOptions = {
    length: 18,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
  }
): string {
  const pools: string[] = [];
  if (options.uppercase) pools.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
  if (options.lowercase) pools.push('abcdefghijkmnopqrstuvwxyz');
  if (options.numbers) pools.push('23456789');
  if (options.symbols) pools.push('!@#$%^&*-_=+?');
  if (pools.length === 0) {
    pools.push('abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  }

  const len = Math.max(8, Math.min(40, Math.round(options.length)));
  const allChars = pools.join('');

  function randomIndex(max: number): number {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0xffffffff / max) * max;
    let val = 0;
    do {
      globalThis.crypto.getRandomValues(buf);
      val = buf[0];
    } while (val >= limit);
    return val % max;
  }

  const chars: string[] = [];
  // Guarantee at least one character from each enabled pool
  for (const pool of pools) {
    if (chars.length < len) {
      chars.push(pool[randomIndex(pool.length)]);
    }
  }
  while (chars.length < len) {
    chars.push(allChars[randomIndex(allChars.length)]);
  }

  // Fisher-Yates shuffle using CSPRNG
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export function evaluatePasswordStrength(password: string): {
  level: PasswordStrengthLevel;
  score: number;
  label: string;
} {
  if (!password) return { level: 'weak', score: 0, label: 'Weak' };
  let score = 0;
  if (password.length >= 8) score += 20;
  if (password.length >= 12) score += 20;
  if (password.length >= 16) score += 15;
  if (/[a-z]/.test(password)) score += 10;
  if (/[A-Z]/.test(password)) score += 10;
  if (/[0-9]/.test(password)) score += 10;
  if (/[^a-zA-Z0-9]/.test(password)) score += 15;
  score = Math.min(100, score);

  if (score >= 85) return { level: 'strong', score, label: 'Strong' };
  if (score >= 65) return { level: 'good', score, label: 'Good' };
  if (score >= 40) return { level: 'fair', score, label: 'Fair' };
  return { level: 'weak', score, label: 'Weak' };
}

export function analyzeVaultHealth(entries: PasswordEntry[]): {
  total: number;
  weakCount: number;
  reusedCount: number;
} {
  const counts = new Map<string, number>();
  let weakCount = 0;
  for (const entry of entries) {
    const strength = evaluatePasswordStrength(entry.password);
    if (strength.level === 'weak' || strength.level === 'fair') {
      weakCount += 1;
    }
    counts.set(entry.password, (counts.get(entry.password) || 0) + 1);
  }
  let reusedCount = 0;
  for (const entry of entries) {
    if ((counts.get(entry.password) || 0) > 1) {
      reusedCount += 1;
    }
  }
  return { total: entries.length, weakCount, reusedCount };
}
