import { z } from "zod";

const storeSchema = z.object({
  name: z.string(), keyPath: z.union([z.string(), z.array(z.string()), z.null()]),
  autoIncrement: z.boolean(),
  indexes: z.array(z.object({ name: z.string(), keyPath: z.union([z.string(), z.array(z.string())]), unique: z.boolean(), multiEntry: z.boolean() })).default([]),
  rows: z.array(z.object({ k: z.unknown(), v: z.unknown() })),
});
const dbSchema = z.object({ name: z.string(), version: z.number().int().positive(), stores: z.array(storeSchema) });
const saveSchema = z.object({
  kind: z.literal("kootz-save"), version: z.literal(1), game: z.string().nullable(),
  savedAt: z.string(), data: z.record(z.string(), z.string()),
  session: z.record(z.string(), z.string()).optional(),
  idb: z.array(dbSchema).optional(), snapshotKey: z.string().optional(),
});
export type SaveFile = z.infer<typeof saveSchema>;
type DbDump = z.infer<typeof dbSchema>;
type StorageReader = Pick<Storage, "length" | "key" | "getItem">;
const privateKey = (key: string) => /^(sb-|supabase\.)|auth.?token|access.?token|refresh.?token/i.test(key);
const gameKey = (key: string) => !key.startsWith("cg-") && !key.startsWith("kootz-") && !privateKey(key);

function readStorage(storage: StorageReader, filter: (key: string) => boolean = () => true) {
  const entries: [string, string][] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key === null || !filter(key)) continue;
    const value = storage.getItem(key);
    if (value !== null) entries.push([key, value]);
  }
  return Object.fromEntries(entries);
}
export function buildSave(storage: StorageReader, game: string | null, now = new Date()): SaveFile {
  return { kind: "kootz-save", version: 1, game, savedAt: now.toISOString(), data: readStorage(storage, (key) => !privateKey(key)) };
}
export function parseSave(text: string): SaveFile {
  const parsed = saveSchema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error("This isn't a valid Kootz Games save file.");
  return parsed.data;
}
export function assertSaveGame(save: SaveFile, game: string | null) {
  if (game && save.game !== game) throw new Error("This save belongs to a different game. Open its game before importing it.");
}
export function applySave(storage: Pick<Storage, "setItem">, save: SaveFile) {
  for (const [key, value] of Object.entries(save.data)) if (!privateKey(key)) storage.setItem(key, value);
  return Object.keys(save.data).length;
}

export function prepareDownload(save: SaveFile) {
  return new File([JSON.stringify(save)], `kootz-save-${(save.game ?? "all").replace(/[^a-z0-9_-]/gi, "-")}-${save.savedAt.slice(0, 10)}.json`, { type: "application/json" });
}
// Call directly from a click, after preparation, so iOS retains user activation.
export async function downloadSave(file: File): Promise<boolean> {
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); return true; }
    catch (error) { if (error instanceof DOMException && error.name === "AbortError") return false; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return true;
}

function b64(bytes: Uint8Array) {
  let result = "";
  for (let i = 0; i < bytes.length; i += 0x8000) result += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(result);
}
function unb64(value: string) {
  const text = atob(value);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}
// Tagged values preserve binary files, dates and structured data across JSON export.
export async function encodeSaveValue(value: unknown): Promise<unknown> {
  if (value === undefined) return { type: "undefined" };
  if (typeof value === "bigint") return { type: "bigint", value: String(value) };
  if (value instanceof Blob) return { type: "blob", mime: value.type, value: b64(new Uint8Array(await value.arrayBuffer())) };
  if (value instanceof ArrayBuffer) return { type: "ArrayBuffer", value: b64(new Uint8Array(value)) };
  if (ArrayBuffer.isView(value)) return { type: value.constructor.name, value: b64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
  if (value instanceof Date) return { type: "date", value: value.toISOString() };
  if (value instanceof Map) return { type: "map", value: await Promise.all([...value].map(async ([k, v]) => [await encodeSaveValue(k), await encodeSaveValue(v)])) };
  if (value instanceof Set) return { type: "set", value: await Promise.all([...value].map(encodeSaveValue)) };
  if (Array.isArray(value)) return { type: "array", value: await Promise.all(value.map(encodeSaveValue)) };
  if (value && typeof value === "object") return { type: "object", value: await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await encodeSaveValue(v)])) };
  return { type: "primitive", value };
}
export function decodeSaveValue(encoded: unknown): unknown {
  if (!encoded || typeof encoded !== "object") throw new Error("Invalid saved value.");
  const item = encoded as Record<string, unknown>, value = item["value"];
  switch (item["type"]) {
    case "undefined": return undefined;
    case "primitive": return value;
    case "bigint": return BigInt(String(value));
    case "date": return new Date(String(value));
    case "blob": return new Blob([unb64(String(value))], { type: String(item["mime"]) });
    case "ArrayBuffer": return unb64(String(value)).buffer;
    case "Uint8Array": return unb64(String(value));
    case "Uint8ClampedArray": return new Uint8ClampedArray(unb64(String(value)).buffer);
    case "Int8Array": return new Int8Array(unb64(String(value)).buffer);
    case "Uint16Array": return new Uint16Array(unb64(String(value)).buffer);
    case "Int16Array": return new Int16Array(unb64(String(value)).buffer);
    case "Uint32Array": return new Uint32Array(unb64(String(value)).buffer);
    case "Int32Array": return new Int32Array(unb64(String(value)).buffer);
    case "Float32Array": return new Float32Array(unb64(String(value)).buffer);
    case "Float64Array": return new Float64Array(unb64(String(value)).buffer);
    case "BigInt64Array": return new BigInt64Array(unb64(String(value)).buffer);
    case "BigUint64Array": return new BigUint64Array(unb64(String(value)).buffer);
    case "DataView": return new DataView(unb64(String(value)).buffer);
    case "array": case "set": {
      if (!Array.isArray(value)) throw new Error("Invalid saved collection.");
      const values = value.map(decodeSaveValue);
      return item["type"] === "set" ? new Set(values) : values;
    }
    case "object": case "map": {
      if (!Array.isArray(value)) throw new Error("Invalid saved object.");
      const entries = value.map((pair: unknown) => {
        if (!Array.isArray(pair) || pair.length !== 2) throw new Error("Invalid saved entry.");
        return [item["type"] === "object" ? String(pair[0]) : decodeSaveValue(pair[0]), decodeSaveValue(pair[1])] as [unknown, unknown];
      });
      return item["type"] === "map" ? new Map(entries) : Object.fromEntries(entries);
    }
    default: throw new Error("Unsupported saved value.");
  }
}
const req = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  request.addEventListener("blocked", () => reject(new Error("Close other game tabs before restoring this save.")));
});
async function dumpIdb(): Promise<DbDump[]> {
  if (!indexedDB.databases) throw new Error("This browser cannot export all game storage. Try an updated browser.");
  const result: DbDump[] = [];
  for (const info of await indexedDB.databases()) {
    if (!info.name || privateKey(info.name)) continue;
    const db = await req(indexedDB.open(info.name));
    try {
      const stores: DbDump["stores"] = [];
      for (const name of Array.from(db.objectStoreNames)) {
        const store = db.transaction(name, "readonly").objectStore(name);
        const indexes = Array.from(store.indexNames).map((name) => {
          const index = store.index(name);
          return { name, keyPath: index.keyPath, unique: index.unique, multiEntry: index.multiEntry };
        });
        const [keys, values] = await Promise.all([req(store.getAllKeys()), req(store.getAll())]);
        const rows = await Promise.all(keys.map(async (key, i) => ({ k: await encodeSaveValue(key), v: await encodeSaveValue(values[i]) })));
        stores.push({ name, keyPath: store.keyPath, autoIncrement: store.autoIncrement, indexes, rows });
      }
      result.push({ name: info.name, version: db.version, stores });
    } finally { db.close(); }
  }
  return result;
}
async function restoreIdb(dbs: DbDump[]) {
  // Decode everything before changing storage; malformed values cannot partially overwrite saves.
  const decoded = dbs.map((db) => ({ ...db, stores: db.stores.map((store) => ({ ...store, rows: store.rows.map((row) => ({ k: decodeSaveValue(row.k) as IDBValidKey, v: decodeSaveValue(row.v) })) })) }));
  for (const dump of decoded) {
    if (privateKey(dump.name)) continue;
    const current = await req(indexedDB.open(dump.name));
    const missing = dump.stores.some((store) => !current.objectStoreNames.contains(store.name));
    const version = Math.max(dump.version, current.version + (missing ? 1 : 0));
    current.close();
    const open = indexedDB.open(dump.name, version);
    open.onupgradeneeded = () => {
      for (const store of dump.stores) {
        if (open.result.objectStoreNames.contains(store.name)) continue;
        const created = open.result.createObjectStore(store.name, { keyPath: store.keyPath, autoIncrement: store.autoIncrement });
        for (const index of store.indexes) created.createIndex(index.name, index.keyPath, { unique: index.unique, multiEntry: index.multiEntry });
      }
    };
    const db = await req(open);
    try {
      if (!dump.stores.length) continue;
      const tx = db.transaction(dump.stores.map((store) => store.name), "readwrite");
      const done = new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error); tx.onerror = () => reject(tx.error); });
      for (const store of dump.stores) {
        const target = tx.objectStore(store.name);
        target.clear();
        for (const row of store.rows) {
          if (target.keyPath === null) target.put(row.v, row.k); else target.put(row.v);
        }
      }
      await done;
    } finally { db.close(); }
  }
}
export async function buildFullSave(storage: StorageReader, game: string | null, snapshotKey?: string): Promise<SaveFile> {
  const save = buildSave(storage, game);
  if (game) save.data = readStorage(storage, gameKey);
  if (snapshotKey) { save.snapshotKey = snapshotKey; save.data[snapshotKey] = JSON.stringify(readStorage(storage, gameKey)); }
  save.session = readStorage(sessionStorage, gameKey);
  save.idb = await dumpIdb();
  return save;
}
export async function applyFullSave(storage: Storage, save: SaveFile, game: string | null = null) {
  assertSaveGame(save, game);
  if (save.idb) await restoreIdb(save.idb);
  if (save.game) for (const key of Object.keys(readStorage(storage, gameKey))) storage.removeItem(key);
  const count = applySave(storage, save);
  // Refresh the wrapper's snapshot, including old exports, so it cannot overwrite the import on restart.
  const snapshot = save.snapshotKey ?? Object.keys(save.data).find((key) => key.startsWith("cg-save:"));
  if (snapshot) storage.setItem(snapshot, JSON.stringify(readStorage(storage, gameKey)));
  if (save.session) {
    for (const key of Object.keys(readStorage(sessionStorage, gameKey))) sessionStorage.removeItem(key);
    for (const [key, value] of Object.entries(save.session)) if (gameKey(key)) sessionStorage.setItem(key, value);
  }
  return count;
}
