import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { APPEARANCE_KEY, ARTICLE_DURATION_MS, DEFAULT_APPEARANCE, cloakTab, parseAppearance, type AppearanceSettings } from "@/lib/appearance-settings";

type AppearanceContextValue = {
  settings: AppearanceSettings;
  updateSettings: (patch: Partial<AppearanceSettings>) => void;
  previewArticle: () => void;
  storageError: string;
};
const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(DEFAULT_APPEARANCE);
  const [articleRun, setArticleRun] = useState(0);
  const [showArticle, setShowArticle] = useState(false);
  const [paused, setPaused] = useState(false);
  const [storageError, setStorageError] = useState("");
  useEffect(() => {
    let loaded = DEFAULT_APPEARANCE;
    try { loaded = parseAppearance(localStorage.getItem(APPEARANCE_KEY)); } catch { /* browser storage unavailable */ }
    setSettings(loaded);
    setPaused(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (loaded.educationIntro) { setShowArticle(true); setArticleRun(1); }
  }, []);
  useEffect(() => cloakTab(settings.tabPreset), [settings.tabPreset]);
  useEffect(() => {
    if (!articleRun || paused) return;
    const timer = window.setTimeout(() => setShowArticle(false), ARTICLE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [articleRun, paused]);
  const updateSettings = (patch: Partial<AppearanceSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next)); setStorageError(""); }
    catch { setStorageError("These settings could not be saved in this browser."); }
  };
  const previewArticle = () => { setShowArticle(true); setArticleRun((run) => run + 1); };
  return <AppearanceContext.Provider value={{ settings, updateSettings, previewArticle, storageError }}>
    <div inert={showArticle || undefined} aria-hidden={showArticle || undefined}>{children}</div>
    {showArticle && <div className="education-screen" role="dialog" aria-modal="true" aria-label="Mathematics article">
      <header className="education-header"><span>THE LEARNING JOURNAL</span><span>Mathematics</span></header>
      <div className="mx-auto flex max-w-[720px] justify-end gap-4 px-6 pt-4 text-xs">
        {!paused && <button type="button" onClick={() => setPaused(true)} className="underline">Keep reading</button>}
        <button type="button" onClick={() => setShowArticle(false)} className="underline">Continue to games</button>
      </div>
      <article className="education-article">
        <p className="education-eyebrow">ALGEBRA · LESSON 04</p>
        <h1>Understanding quadratic equations</h1>
        <p className="education-lead">How a simple equation describes curves, motion, and the world around us.</p>
        <hr />
        <h2>What is a quadratic equation?</h2>
        <p>A quadratic equation contains a variable raised to the second power. Its standard form is <strong>ax² + bx + c = 0</strong>, where a, b, and c are constants and a is not zero.</p>
        <div className="education-formula">x = (−b ± √(b² − 4ac)) / 2a</div>
        <h2>Solving by factoring</h2>
        <p>Consider x² − 5x + 6 = 0. Two numbers that multiply to 6 and add to −5 are −2 and −3, so we can write (x − 2)(x − 3) = 0. The solutions are <strong>x = 2</strong> and <strong>x = 3</strong>.</p>
        <h2>Connecting algebra to graphs</h2>
        <p>The graph of y = ax² + bx + c is a parabola. Its intersections with the horizontal axis correspond to the real solutions of the equation. The discriminant, b² − 4ac, tells us whether there are two, one, or no real solutions.</p>
      </article>
    </div>}
  </AppearanceContext.Provider>;
}

export function useAppearance() {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error("Appearance provider missing");
  return context;
}