import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { AppearanceProvider } from "@/components/appearance-provider";
import { APPEARANCE_KEY, ARTICLE_DURATION_MS, cloakTab, parseAppearance } from "@/lib/appearance-settings";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("appearance settings", () => {
  it("keeps valid saved choices and rejects unknown presets", () => {
    expect(parseAppearance('{"tabPreset":"docs","educationIntro":false}')).toEqual({ tabPreset: "docs", educationIntro: false });
    expect(parseAppearance('{"tabPreset":"unsafe","educationIntro":"false"}')).toEqual({ tabPreset: "none", educationIntro: true });
    expect(parseAppearance("damaged").tabPreset).toBe("none");
  });
  it("shows the opening article for exactly three seconds", () => {
    vi.useFakeTimers();
    render(<AppearanceProvider><p>Games content</p></AppearanceProvider>);
    expect(screen.getByRole("dialog", { name: "Mathematics article" })).toBeVisible();
    act(() => { vi.advanceTimersByTime(ARTICLE_DURATION_MS - 1); });
    expect(screen.getByRole("dialog", { name: "Mathematics article" })).toBeVisible();
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Games content")).toBeVisible();
  });
  it("does not show the article when disabled", () => {
    localStorage.setItem(APPEARANCE_KEY, '{"tabPreset":"none","educationIntro":false}');
    render(<AppearanceProvider><p>Games content</p></AppearanceProvider>);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("lets readers stop automatic dismissal", () => {
    vi.useFakeTimers();
    render(<AppearanceProvider><p>Games content</p></AppearanceProvider>);
    act(() => { screen.getByRole("button", { name: "Keep reading" }).click(); });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByRole("dialog")).toBeVisible();
  });
  it("does not auto-dismiss for reduced motion", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    render(<AppearanceProvider><p>Games content</p></AppearanceProvider>);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByRole("dialog")).toBeVisible();
  });
  it("sets the title and icon, follows navigation, and restores the current title", async () => {
    document.title = "Kootz Games";
    const icon = document.createElement("link");
    icon.rel = "icon"; icon.href = "/favicon.png"; icon.type = "image/png";
    document.head.append(icon);
    const restore = cloakTab("docs");
    expect(document.title).toBe("Untitled document - Google Docs");
    expect(icon.getAttribute("href")).toBe("/tab-icons/docs.svg");
    document.title = "Your Profile — Kootz Games";
    await Promise.resolve();
    expect(document.title).toBe("Untitled document - Google Docs");
    restore();
    expect(document.title).toBe("Your Profile — Kootz Games");
    expect(icon.getAttribute("href")).toBe("/favicon.png");
    icon.remove();
  });
});