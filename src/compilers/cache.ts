/**
 * Client-side binary asset cache for WASM toolchains and CJK/Latin font buffers.
 *
 * Storage hierarchy:
 * 1. In-memory L1 cache (instant repeat hits within the same session)
 * 2. Origin Private File System (OPFS) when supported & writable
 * 3. IndexedDB fallback (Safari main thread, browsers without OPFS createWritable)
 * 4. Memory-only fallback (Node / Vitest / private browsing restrictions)
 */

export type CacheBackend = 'opfs' | 'indexeddb' | 'memory';

export interface CacheEntryMetadata {
  key: string;
  url?: string;
  sizeBytes: number;
  cachedAt: number;
  contentType?: string;
}

export interface CacheStats {
  backend: CacheBackend;
  entryCount: number;
  totalBytes: number;
  keys: string[];
}

export interface FetchWithCacheOptions {
  cacheKey?: string;
  timeoutMs?: number;
  fetcher?: typeof fetch;
  contentType?: string;
}

export interface FetchWithCacheResult {
  data: Uint8Array;
  cacheHit: boolean;
  backend: CacheBackend;
  sizeBytes: number;
  contentType?: string;
}

interface StoredRecord {
  key: string;
  data: Uint8Array;
  url?: string;
  sizeBytes: number;
  cachedAt: number;
  contentType?: string;
}

interface MinimalFileWritable {
  write(data: BufferSource | Blob | string): Promise<void>;
  close(): Promise<void>;
}

interface MinimalFileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable?: () => Promise<MinimalFileWritable>;
}

interface MinimalDirectoryHandle {
  kind: 'directory';
  name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<MinimalDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<MinimalFileHandle>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
  values?: () => AsyncIterableIterator<MinimalFileHandle | MinimalDirectoryHandle>;
}

const OPFS_DIR_NAME = 'vibefolio-compiler-cache';
const IDB_DB_NAME = 'vibefolio-compiler-cache';
const IDB_STORE_NAME = 'assets';
const IDB_VERSION = 1;
const DEFAULT_FETCH_TIMEOUT_MS = 25_000;

const memoryStore = new Map<string, StoredRecord>();
const inFlightFetches = new Map<string, Promise<FetchWithCacheResult>>();

let cachedBackend: CacheBackend | null = null;
let opfsDisabled = false;
let idbDisabled = false;

/**
 * Deterministic, collision-resistant filename safe for OPFS across all platforms.
 */
function keyToOpfsFileName(key: string): string {
  // 64-bit split FNV-1a hash
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < key.length; i++) {
    const ch = key.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hashHex = (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  const slug = key
    .replace(/^https?:\/\//i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(-48);
  return `${hashHex}_${slug || 'asset'}.bin`;
}

function keyToOpfsMetaFileName(key: string): string {
  return keyToOpfsFileName(key).replace(/\.bin$/, '.meta.json');
}

async function getOpfsDir(): Promise<MinimalDirectoryHandle | null> {
  if (opfsDisabled) return null;
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return null;
  }
  const storage = navigator.storage as StorageManager & {
    getDirectory?: () => Promise<MinimalDirectoryHandle>;
  };
  if (typeof storage.getDirectory !== 'function') {
    return null;
  }
  try {
    const root = await storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
  } catch {
    opfsDisabled = true;
    return null;
  }
}

async function readFromOpfs(key: string): Promise<StoredRecord | null> {
  const dir = await getOpfsDir();
  if (!dir) return null;
  try {
    const binHandle = await dir.getFileHandle(keyToOpfsFileName(key));
    const file = await binHandle.getFile();
    const data = new Uint8Array(await file.arrayBuffer());
    let meta: Partial<CacheEntryMetadata> = {};
    try {
      const metaHandle = await dir.getFileHandle(keyToOpfsMetaFileName(key));
      const metaFile = await metaHandle.getFile();
      meta = JSON.parse(await metaFile.text()) as Partial<CacheEntryMetadata>;
    } catch {
      // Metadata sidecar is optional
    }
    return {
      key: meta.key ?? key,
      url: meta.url,
      data,
      sizeBytes: data.byteLength,
      cachedAt: meta.cachedAt ?? file.lastModified ?? Date.now(),
      contentType: meta.contentType,
    };
  } catch {
    return null;
  }
}

async function writeToOpfs(record: StoredRecord): Promise<boolean> {
  const dir = await getOpfsDir();
  if (!dir) return false;
  try {
    const binHandle = await dir.getFileHandle(keyToOpfsFileName(record.key), { create: true });
    if (typeof binHandle.createWritable !== 'function') {
      opfsDisabled = true;
      return false;
    }
    const writable = await binHandle.createWritable();
    await writable.write(record.data as unknown as BufferSource);
    await writable.close();

    const metaHandle = await dir.getFileHandle(keyToOpfsMetaFileName(record.key), { create: true });
    if (typeof metaHandle.createWritable === 'function') {
      const metaWritable = await metaHandle.createWritable();
      const meta: CacheEntryMetadata = {
        key: record.key,
        url: record.url,
        sizeBytes: record.sizeBytes,
        cachedAt: record.cachedAt,
        contentType: record.contentType,
      };
      await metaWritable.write(JSON.stringify(meta));
      await metaWritable.close();
    }
    return true;
  } catch {
    opfsDisabled = true;
    return false;
  }
}

async function listOpfsStats(): Promise<CacheStats | null> {
  const dir = await getOpfsDir();
  if (!dir || typeof dir.values !== 'function') return null;
  try {
    const keys: string[] = [];
    let totalBytes = 0;
    let binCount = 0;
    const metaKeys = new Map<string, string>();
    const binFiles: Array<{ name: string; size: number }> = [];

    for await (const entry of dir.values()) {
      if (entry.kind !== 'file') continue;
      if (entry.name.endsWith('.meta.json')) {
        try {
          const f = await entry.getFile();
          const parsed = JSON.parse(await f.text()) as Partial<CacheEntryMetadata>;
          if (parsed.key) {
            metaKeys.set(entry.name.replace(/\.meta\.json$/, '.bin'), parsed.key);
          }
        } catch {
          // ignore malformed metadata
        }
      } else if (entry.name.endsWith('.bin')) {
        const f = await entry.getFile();
        binFiles.push({ name: entry.name, size: f.size });
        totalBytes += f.size;
        binCount += 1;
      }
    }

    for (const bf of binFiles) {
      keys.push(metaKeys.get(bf.name) ?? bf.name);
    }

    return {
      backend: 'opfs',
      entryCount: binCount,
      totalBytes,
      keys,
    };
  } catch {
    return null;
  }
}

async function clearOpfs(): Promise<void> {
  const dir = await getOpfsDir();
  if (!dir || typeof dir.values !== 'function') return;
  try {
    const names: string[] = [];
    for await (const entry of dir.values()) {
      names.push(entry.name);
    }
    await Promise.all(names.map((name) => dir.removeEntry(name, { recursive: true }).catch(() => {})));
  } catch {
    // ignore cleanup failures
  }
}

function openIdb(): Promise<IDBDatabase | null> {
  if (idbDisabled || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_DB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        idbDisabled = true;
        resolve(null);
      };
    } catch {
      idbDisabled = true;
      resolve(null);
    }
  });
}

async function readFromIdb(key: string): Promise<StoredRecord | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const val = req.result as StoredRecord | undefined;
        if (!val || !val.data) {
          resolve(null);
          return;
        }
        const bytes = val.data instanceof Uint8Array ? val.data : new Uint8Array(val.data);
        resolve({
          ...val,
          data: bytes,
          sizeBytes: bytes.byteLength,
        });
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeToIdb(record: StoredRecord): Promise<boolean> {
  const db = await openIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

async function listIdbStats(): Promise<CacheStats | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredRecord[] | undefined) ?? [];
        let totalBytes = 0;
        const keys: string[] = [];
        for (const row of rows) {
          keys.push(row.key);
          totalBytes += row.sizeBytes ?? row.data?.byteLength ?? 0;
        }
        resolve({
          backend: 'indexeddb',
          entryCount: rows.length,
          totalBytes,
          keys,
        });
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function clearIdb(): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Resolve the highest-priority available cache backend in the current runtime.
 */
export async function detectCacheBackend(): Promise<CacheBackend> {
  if (cachedBackend) return cachedBackend;
  const dir = await getOpfsDir();
  if (dir) {
    cachedBackend = 'opfs';
    return 'opfs';
  }
  const db = await openIdb();
  if (db) {
    db.close();
    cachedBackend = 'indexeddb';
    return 'indexeddb';
  }
  cachedBackend = 'memory';
  return 'memory';
}

/**
 * Retrieve a cached binary asset by key from L1 memory, OPFS, or IndexedDB.
 */
export async function getCachedAsset(key: string): Promise<Uint8Array | null> {
  if (!key) return null;

  const mem = memoryStore.get(key);
  if (mem) {
    return mem.data;
  }

  const opfsRecord = await readFromOpfs(key);
  if (opfsRecord) {
    cachedBackend = 'opfs';
    memoryStore.set(key, opfsRecord);
    return opfsRecord.data;
  }

  const idbRecord = await readFromIdb(key);
  if (idbRecord) {
    cachedBackend = cachedBackend ?? 'indexeddb';
    memoryStore.set(key, idbRecord);
    return idbRecord.data;
  }

  return null;
}

/**
 * Store a binary asset in memory plus persistent OPFS or IndexedDB cache.
 */
export async function putCachedAsset(
  key: string,
  data: Uint8Array,
  meta?: { url?: string; contentType?: string }
): Promise<CacheBackend> {
  const record: StoredRecord = {
    key,
    data,
    url: meta?.url,
    sizeBytes: data.byteLength,
    cachedAt: Date.now(),
    contentType: meta?.contentType,
  };

  memoryStore.set(key, record);

  if (await writeToOpfs(record)) {
    cachedBackend = 'opfs';
    return 'opfs';
  }

  if (await writeToIdb(record)) {
    cachedBackend = 'indexeddb';
    return 'indexeddb';
  }

  cachedBackend = 'memory';
  return 'memory';
}

/**
 * Fetch a remote CDN asset (WASM binary, JS wrapper, or font file) with OPFS/IndexedDB caching
 * and concurrent request deduplication.
 */
export async function fetchWithCache(
  url: string,
  options: FetchWithCacheOptions = {}
): Promise<FetchWithCacheResult> {
  const key = options.cacheKey ?? url;

  const existing = await getCachedAsset(key);
  if (existing) {
    const backend = await detectCacheBackend();
    return {
      data: existing,
      cacheHit: true,
      backend,
      sizeBytes: existing.byteLength,
      contentType: memoryStore.get(key)?.contentType ?? options.contentType,
    };
  }

  const pending = inFlightFetches.get(key);
  if (pending) {
    return pending;
  }

  const promise = (async (): Promise<FetchWithCacheResult> => {
    const fetchFn = options.fetcher ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      throw new Error(`Fetch API unavailable while loading compiler asset: ${url}`);
    }

    const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      controller && timeoutMs > 0
        ? setTimeout(() => controller.abort(), timeoutMs)
        : null;

    try {
      const response = await fetchFn(url, {
        mode: 'cors',
        credentials: 'omit',
        signal: controller?.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText} fetching ${url}`);
      }
      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const contentType = response.headers?.get?.('content-type') ?? options.contentType;
      const backend = await putCachedAsset(key, bytes, { url, contentType });
      return {
        data: bytes,
        cacheHit: false,
        backend,
        sizeBytes: bytes.byteLength,
        contentType,
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Timed out after ${timeoutMs}ms fetching compiler asset: ${url}`);
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      inFlightFetches.delete(key);
    }
  })();

  inFlightFetches.set(key, promise);
  return promise;
}

/**
 * Inspect current compiler asset cache utilization.
 */
export async function getCacheStats(): Promise<CacheStats> {
  const opfsStats = await listOpfsStats();
  if (opfsStats) {
    cachedBackend = 'opfs';
    return opfsStats;
  }

  const idbStats = await listIdbStats();
  if (idbStats) {
    cachedBackend = 'indexeddb';
    return idbStats;
  }

  let totalBytes = 0;
  const keys: string[] = [];
  for (const [key, entry] of memoryStore.entries()) {
    keys.push(key);
    totalBytes += entry.sizeBytes;
  }
  return {
    backend: 'memory',
    entryCount: memoryStore.size,
    totalBytes,
    keys,
  };
}

/**
 * Clear all cached compiler WASM binaries and font buffers across memory, OPFS, and IndexedDB.
 */
export async function clearCompilerCache(): Promise<void> {
  memoryStore.clear();
  inFlightFetches.clear();
  await Promise.all([clearOpfs(), clearIdb()]);
}
