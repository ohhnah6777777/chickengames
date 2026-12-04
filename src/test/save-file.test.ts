import { describe, expect, it } from "vitest";
import { applySave, buildSave, parseSave } from "@/lib/save-file";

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
});
