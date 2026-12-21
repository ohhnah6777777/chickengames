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
});