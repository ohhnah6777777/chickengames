import { describe, expect, it } from "vitest";
import { applySave, assertSaveGame, buildSave, decodeSaveValue, encodeSaveValue, parseSave } from "@/lib/save-file";

const mem = (init: Record<string, string>) => {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("save file", () => {
  it("exports every stored value and restores it exactly", () => {
    const src = mem({ "cg-save:gz:slope": '{"level":"7"}', highscore: "4200" });
    const file = parseSave(JSON.stringify(buildSave(src, "slope")));
    const dst = mem({});
    expect(applySave(dst, file)).toBe(2);
    expect(dst.m.get("highscore")).toBe("4200");
    expect(dst.m.get("cg-save:gz:slope")).toBe('{"level":"7"}');
  });
  it("rejects files that aren't Kootz saves", () => {
    expect(() => parseSave('{"foo":1}')).toThrow();
  });
  it("refuses importing another game's save", () => {
    const save = buildSave(mem({ level: "7" }), "slope");
    expect(() => assertSaveGame(save, "2048")).toThrow();
    expect(() => assertSaveGame(save, "slope")).not.toThrow();
  });
  it("preserves binary saved files and typed arrays through JSON", async () => {
    const source = { bytes: new Uint8Array([0, 255, 42]), floats: new Float32Array([1.5, -2.75]), date: new Date("2026-12-05T00:00:00Z") };
    const restored = decodeSaveValue(JSON.parse(JSON.stringify(await encodeSaveValue(source)))) as typeof source;
    expect(restored.bytes).toEqual(new Uint8Array([0, 255, 42]));
    expect(restored.floats).toEqual(new Float32Array([1.5, -2.75]));
    expect(restored.date.toISOString()).toBe("2026-12-05T00:00:00.000Z");
  });
  it("does not export browser authentication tokens", () => {
    const save = buildSave(mem({ "sb-example-auth-token": "secret", highscore: "4200" }), "slope");
    expect(save.data).toEqual({ highscore: "4200" });
  });
  it("rejects damaged database dumps before import", () => {
    const save = buildSave(mem({}), "slope");
    expect(() => parseSave(JSON.stringify({ ...save, idb: [{ name: "progress", stores: "broken" }] }))).toThrow();
  });
});
