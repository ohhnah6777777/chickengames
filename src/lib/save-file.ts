// Export / import a snapshot of everything the games keep in this browser.
export type SaveFile = { kind: "kootz-save"; version: 1; game: string | null; savedAt: string; data: Record<string, string> };

export function buildSave(storage: Pick<Storage, "length" | "key" | "getItem">, game: string | null, now = new Date()): SaveFile {
  const data: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k === null) continue;
    const v = storage.getItem(k);
    if (v !== null) data[k] = v;
  }
  return { kind: "kootz-save", version: 1, game, savedAt: now.toISOString(), data };
}

export function parseSave(text: string): SaveFile {
  const o = JSON.parse(text) as Partial<SaveFile>;
  if (o?.kind !== "kootz-save" || typeof o.data !== "object" || o.data === null) throw new Error("This isn't a Kootz Games save file.");
  for (const v of Object.values(o.data)) if (typeof v !== "string") throw new Error("This save file is damaged.");
  return o as SaveFile;
}

export function applySave(storage: Pick<Storage, "setItem">, save: SaveFile) {
  for (const [k, v] of Object.entries(save.data)) storage.setItem(k, v);
  return Object.keys(save.data).length;
}

export async function downloadSave(save: SaveFile) {
  const name = `kootz-save-${save.game ?? "all"}-${save.savedAt.slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(save)], { type: "application/json" });
  // Phones/tablets (and Safari inside frames) ignore blob downloads; use the share sheet ("Save to Files").
  const file = new File([blob], name, { type: "application/json" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (e) { if ((e as DOMException).name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.target = "_blank"; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---- Full save: localStorage + every IndexedDB database (Unity/Godot games keep progress there) ----
async function enc(v: unknown): Promise<unknown> {
  if (v instanceof Blob) return { __kz: "blob", mime: v.type, d: b64(new Uint8Array(await v.arrayBuffer())) };
  if (v instanceof ArrayBuffer) return { __kz: "ab", d: b64(new Uint8Array(v)) };
  if (ArrayBuffer.isView(v)) return { __kz: "u8", d: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
  if (v instanceof Date) return { __kz: "date", d: v.toISOString() };
  if (Array.isArray(v)) return Promise.all(v.map(enc));
  if (v && typeof v === "object") { const o: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) o[k] = await enc(x); return o; }
  return v;
}
function dec(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(dec);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (o.__kz === "blob") return new Blob([unb64(o.d as string)], { type: o.mime as string });
    if (o.__kz === "ab") return unb64(o.d as string).buffer;
    if (o.__kz === "u8") return unb64(o.d as string);
    if (o.__kz === "date") return new Date(o.d as string);
    const r: Record<string, unknown> = {}; for (const [k, x] of Object.entries(o)) r[k] = dec(x); return r;
  }
  return v;
}
function b64(u: Uint8Array) { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(s: string) { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
const req = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

type StoreDump = { name: string; keyPath: string | string[] | null; autoIncrement: boolean; rows: { k: unknown; v: unknown }[] };
type DbDump = { name: string; version: number; stores: StoreDump[] };

async function dumpIdb(): Promise<DbDump[]> {
  if (typeof indexedDB === "undefined" || !indexedDB.databases) return [];
  const out: DbDump[] = [];
  for (const info of await indexedDB.databases()) {
    if (!info.name) continue;
    const db = await req(indexedDB.open(info.name));
    const stores: StoreDump[] = [];
    for (const sn of Array.from(db.objectStoreNames)) {
      const st = db.transaction(sn, "readonly").objectStore(sn);
      const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
      const rows = [];
      for (let i = 0; i < keys.length; i++) rows.push({ k: await enc(keys[i]), v: await enc(vals[i]) });
      stores.push({ name: sn, keyPath: st.keyPath as string | string[] | null, autoIncrement: st.autoIncrement, rows });
    }
    out.push({ name: info.name, version: db.version, stores });
    db.close();
  }
  return out;
}

async function restoreIdb(dbs: DbDump[]) {
  for (const d of dbs) {
    const open = indexedDB.open(d.name, d.version);
    open.onupgradeneeded = () => {
      const db = open.result;
      for (const s of d.stores) if (!db.objectStoreNames.contains(s.name)) db.createObjectStore(s.name, { keyPath: s.keyPath ?? undefined, autoIncrement: s.autoIncrement });
    };
    let db: IDBDatabase;
    try { db = await req(open); } catch { db = await req(indexedDB.open(d.name)); }
    for (const s of d.stores) {
      if (!db.objectStoreNames.contains(s.name)) continue;
      const tx = db.transaction(s.name, "readwrite"); const st = tx.objectStore(s.name);
      st.clear();
      for (const r of s.rows) { const v = dec(r.v); if (st.keyPath === null) st.put(v, dec(r.k) as IDBValidKey); else st.put(v); }
      await new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = () => no(tx.error); });
    }
    db.close();
  }
}

export async function buildFullSave(storage: Storage, game: string | null): Promise<SaveFile & { idb?: DbDump[] }> {
  const base = buildSave(storage, game);
  let idb: DbDump[] = [];
  try { idb = await dumpIdb(); } catch { /* storage-only save */ }
  return { ...base, idb };
}

export async function applyFullSave(storage: Storage, save: SaveFile & { idb?: DbDump[] }) {
  let n = applySave(storage, save);
  if (Array.isArray(save.idb)) { await restoreIdb(save.idb); n += save.idb.reduce((a, d) => a + d.stores.reduce((b, s) => b + s.rows.length, 0), 0); }
  return n;
}
