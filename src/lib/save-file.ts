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

export function downloadSave(save: SaveFile) {
  const blob = new Blob([JSON.stringify(save)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `kootz-save-${save.game ?? "all"}-${save.savedAt.slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
