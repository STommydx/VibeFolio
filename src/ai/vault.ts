import type { AIProviderConfig } from '../types/career';

export const VAULT_STORAGE_KEY = 'vibefolio.byok.encryptedVault.v1';
export const PBKDF2_ITERATIONS = 120_000;
const SALT_BYTE_LENGTH = 16;
const IV_BYTE_LENGTH = 12;

export interface EncryptedVaultEnvelope {
  v: 1;
  alg: 'AES-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string; // base64 (16 bytes)
  iv: string; // base64 (12 bytes)
  ciphertext: string; // base64
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

let sessionConfig: AIProviderConfig | null = null;
const fallbackMemoryStorage = new Map<string, string>();

function getStorage(customStorage?: KeyValueStorage): KeyValueStorage {
  if (customStorage) {
    return customStorage;
  }
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return {
    getItem: (key: string) => fallbackMemoryStorage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      fallbackMemoryStorage.set(key, value);
    },
    removeItem: (key: string) => {
      fallbackMemoryStorage.delete(key);
    },
  };
}

function getCrypto(): Crypto {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || !cryptoObj.subtle) {
    throw new Error('WebCrypto API (crypto.subtle) is not available in this environment.');
  }
  return cryptoObj;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function cloneConfig(config: AIProviderConfig): AIProviderConfig {
  return {
    provider: config.provider,
    model: config.model,
    apiKey: config.apiKey,
    ...(config.baseUrl !== undefined ? { baseUrl: config.baseUrl } : {}),
  };
}

function validatePassphrase(passphrase: string): void {
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new Error('A non-empty passphrase is required for vault encryption.');
  }
}

async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usages: KeyUsage[]
): Promise<CryptoKey> {
  const cryptoObj = getCrypto();
  const encoder = new TextEncoder();
  const rawKeyMaterial = encoder.encode(passphrase);

  const baseKey = await cryptoObj.subtle.importKey(
    'raw',
    rawKeyMaterial,
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return cryptoObj.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

/**
 * Encrypts a UTF-8 string using WebCrypto PBKDF2 (120,000 iterations, SHA-256)
 * + AES-GCM 256-bit with a freshly generated 16-byte salt and 12-byte IV.
 * Returns a serialized JSON envelope string safe for localStorage persistence.
 */
export async function encryptStringAesGcm(plaintext: string, passphrase: string): Promise<string> {
  validatePassphrase(passphrase);
  const cryptoObj = getCrypto();

  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTE_LENGTH));
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTE_LENGTH));
  cryptoObj.getRandomValues(salt);
  cryptoObj.getRandomValues(iv);

  const key = await deriveAesGcmKey(passphrase, salt, PBKDF2_ITERATIONS, ['encrypt']);
  const encodedPlaintext = new TextEncoder().encode(plaintext);

  const ciphertextBuffer = await cryptoObj.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encodedPlaintext
  );

  const envelope: EncryptedVaultEnvelope = {
    v: 1,
    alg: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertextBuffer)),
  };

  return JSON.stringify(envelope);
}

/**
 * Decrypts a JSON envelope produced by `encryptStringAesGcm`.
 * Throws if the passphrase is wrong or the payload is tampered/corrupted.
 */
export async function decryptStringAesGcm(payload: string, passphrase: string): Promise<string> {
  validatePassphrase(passphrase);
  const cryptoObj = getCrypto();

  let envelope: EncryptedVaultEnvelope;
  try {
    envelope = JSON.parse(payload) as EncryptedVaultEnvelope;
  } catch {
    throw new Error('Failed to decrypt vault: invalid encrypted payload format.');
  }

  if (
    !envelope ||
    envelope.v !== 1 ||
    envelope.alg !== 'AES-GCM' ||
    envelope.kdf !== 'PBKDF2-SHA256' ||
    typeof envelope.iterations !== 'number' ||
    envelope.iterations < 10_000 ||
    typeof envelope.salt !== 'string' ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.ciphertext !== 'string'
  ) {
    throw new Error('Failed to decrypt vault: unsupported or malformed vault envelope.');
  }

  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);

  if (salt.byteLength !== SALT_BYTE_LENGTH || iv.byteLength !== IV_BYTE_LENGTH) {
    throw new Error('Failed to decrypt vault: invalid salt or IV length.');
  }

  const key = await deriveAesGcmKey(passphrase, salt, envelope.iterations, ['decrypt']);

  try {
    const plaintextBuffer = await cryptoObj.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
    return new TextDecoder().decode(plaintextBuffer);
  } catch {
    throw new Error('Failed to decrypt vault: incorrect passphrase or corrupted ciphertext.');
  }
}

/**
 * Holds BYOK provider configuration in session memory only (cleared on reload).
 */
export function setSessionConfig(config: AIProviderConfig): void {
  sessionConfig = cloneConfig(config);
}

/**
 * Returns a copy of the active in-memory BYOK provider configuration, or null if unset.
 */
export function getSessionConfig(): AIProviderConfig | null {
  return sessionConfig ? cloneConfig(sessionConfig) : null;
}

/**
 * Clears the in-memory BYOK configuration without touching any encrypted vault on disk.
 */
export function clearSessionConfig(): void {
  sessionConfig = null;
}

/**
 * Opt-in encrypted persistence: encrypts the BYOK config with the user's passphrase
 * using PBKDF2 + AES-GCM and writes only the encrypted envelope to localStorage.
 * Also updates the active session config in memory.
 */
export async function saveEncryptedConfig(
  config: AIProviderConfig,
  passphrase: string,
  storage?: KeyValueStorage
): Promise<void> {
  const sanitized = cloneConfig(config);
  const encrypted = await encryptStringAesGcm(JSON.stringify(sanitized), passphrase);
  getStorage(storage).setItem(VAULT_STORAGE_KEY, encrypted);
  sessionConfig = sanitized;
}

/**
 * Unlocks and decrypts the persisted BYOK vault using the user's passphrase,
 * loads it into session memory, and returns the decrypted config.
 */
export async function unlockEncryptedConfig(
  passphrase: string,
  storage?: KeyValueStorage
): Promise<AIProviderConfig> {
  const stored = getStorage(storage).getItem(VAULT_STORAGE_KEY);
  if (!stored) {
    throw new Error('No encrypted BYOK vault found in browser storage.');
  }

  const decryptedJson = await decryptStringAesGcm(stored, passphrase);
  let parsed: unknown;
  try {
    parsed = JSON.parse(decryptedJson);
  } catch {
    throw new Error('Decrypted vault did not contain valid JSON configuration.');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    typeof (parsed as AIProviderConfig).provider !== 'string' ||
    typeof (parsed as AIProviderConfig).model !== 'string' ||
    typeof (parsed as AIProviderConfig).apiKey !== 'string'
  ) {
    throw new Error('Decrypted vault does not match AIProviderConfig schema.');
  }

  const config = cloneConfig(parsed as AIProviderConfig);
  sessionConfig = config;
  return cloneConfig(config);
}

/**
 * Checks whether an encrypted BYOK vault exists in browser localStorage.
 */
export function hasEncryptedVault(storage?: KeyValueStorage): boolean {
  return getStorage(storage).getItem(VAULT_STORAGE_KEY) !== null;
}

/**
 * Permanently deletes the encrypted BYOK vault from browser localStorage.
 */
export function deleteEncryptedVault(storage?: KeyValueStorage): void {
  getStorage(storage).removeItem(VAULT_STORAGE_KEY);
}

/**
 * Convenience namespace bundling all client-side BYOK vault operations.
 */
export const ByokKeyVault = {
  VAULT_STORAGE_KEY,
  PBKDF2_ITERATIONS,
  setSessionConfig,
  getSessionConfig,
  clearSessionConfig,
  saveEncryptedConfig,
  unlockEncryptedConfig,
  hasEncryptedVault,
  deleteEncryptedVault,
  encryptStringAesGcm,
  decryptStringAesGcm,
};
