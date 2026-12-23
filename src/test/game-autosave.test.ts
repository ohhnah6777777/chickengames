import { describe, expect, it } from "vitest";
import { autosaveScript } from "@/lib/game-autosave";

describe("game autosave", () => {
  it("flushes the final move synchronously before reload", () => {
    localStorage.clear();
    const key = "cg-save:gh:2048-cupcakes.html";
    localStorage.setItem(key, JSON.stringify({ gameState: '{"score":4}' }));
    const run = new Function("window", "document", "localStorage", "addEventListener", "setInterval", autosaveScript(key));
    const wrapper: { kootzFlushSave?: () => void } = {};
    run(wrapper, { addEventListener: () => {} }, localStorage, () => {}, () => {});
    localStorage.setItem("gameState", '{"score":2356}');
    wrapper.kootzFlushSave?.();
    expect(JSON.parse(localStorage.getItem(key) ?? "{}")).toEqual({ gameState: '{"score":2356}' });
  });
  it("never copies account or authentication values into game progress", () => {
    localStorage.clear();
    localStorage.setItem("sb-example-auth-token", "private");
    localStorage.setItem("cg-recent", '["2048"]');
    localStorage.setItem("bestScore", "2356");
    const wrapper: { kootzFlushSave?: () => void } = {};
    new Function("window", "document", "localStorage", "addEventListener", "setInterval", autosaveScript("cg-save:test"))(wrapper, { addEventListener: () => {} }, localStorage, () => {}, () => {});
    wrapper.kootzFlushSave?.();
    expect(JSON.parse(localStorage.getItem("cg-save:test") ?? "{}")).toEqual({ bestScore: "2356" });
  });
  it("restores a game's latest progress after leaving and playing another game", () => {
    localStorage.clear();
    const run = (key: string) => {
      const wrapper: { kootzFlushSave?: () => void } = {};
      new Function("window", "document", "localStorage", "addEventListener", "setInterval", autosaveScript(key))(wrapper, { addEventListener: () => {} }, localStorage, () => {}, () => {});
      return wrapper;
    };
    const first = run("cg-save:first");
    localStorage.setItem("gameState", '{"score":2356}');
    first.kootzFlushSave?.();
    const second = run("cg-save:second");
    expect(localStorage.getItem("gameState")).toBeNull();
    localStorage.setItem("gameState", '{"score":16}');
    localStorage.setItem("secondOnly", "yes");
    second.kootzFlushSave?.();
    // A disappearing iframe must not save the next game's values into its own slot.
    first.kootzFlushSave?.();
    const resumed = run("cg-save:first");
    expect(localStorage.getItem("gameState")).toBe('{"score":2356}');
    expect(localStorage.getItem("secondOnly")).toBeNull();
    resumed.kootzFlushSave?.();
    run("cg-save:second");
    expect(localStorage.getItem("gameState")).toBe('{"score":16}');
    expect(localStorage.getItem("secondOnly")).toBe("yes");
  });
});