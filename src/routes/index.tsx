import { createFileRoute, Link } from "@tanstack/react-router";
import { CommentBox, ReportButton } from "@/components/game-social";
import { useEffect, useMemo, useRef, useState } from "react";
import gamesData from "@/lib/games.json";
import { gameInfo, gameUrl, pretty, relatedGames, tagsFor, type Game } from "@/lib/game-utils";
import { ArrowLeft, ChevronRight, Clock, Download, ExternalLink, Heart, Info, Maximize, RotateCw, Search, Settings, Shuffle, Upload, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/components/account-provider";
import { SiteFooter } from "@/components/site-footer";
import { KLogo } from "@/components/k-logo";
import { Particles } from "@/components/particles";
import { applyFullSave, assertSaveGame, buildFullSave, downloadSave, parseSave, prepareDownload } from "@/lib/save-file";
import { flushGameFrame } from "@/lib/game-autosave";
import { useAppearance } from "@/components/appearance-provider";
import { TAB_PRESETS } from "@/lib/appearance-settings";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function openBlank(path: string) {
  const w = window.open("about:blank", "_blank");
  if (!w) return false;
  const url = new URL(path, location.origin).href;
  // Finish the new document before mounting the game. Safari can otherwise
  // replace nodes added to the initial, still-loading about:blank document.
  w.document.open();
  w.document.write('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>about:blank</title></head><body></body></html>');
  w.document.close();
  w.document.documentElement.style.cssText = "width:100%;height:100%;margin:0;background:#000";
  w.document.body.style.cssText = "margin:0;width:100%;height:100%;overflow:hidden;background:#000";
  const f = w.document.createElement("iframe");
  f.title = "Kootz Games player";
  f.allow = "fullscreen; autoplay; gamepad"; f.allowFullscreen = true;
  f.style.cssText = "position:fixed;inset:0;border:0;width:100vw;height:100vh;height:100dvh;display:block";
  w.document.body.appendChild(f);
  f.src = url;
  w.focus();
  return true;
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Kootz Games — Free Browser Games" },
      { name: "description", content: "Kootz Games: over a thousand browser games you can play instantly, no downloads." },
      { property: "og:title", content: "Kootz Games — Free Browser Games" },
      { property: "og:description", content: "Kootz Games: over a thousand browser games you can play instantly, no downloads." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const games = gamesData as Game[];
const byId = new Map(games.map((g) => [g.id, g]));
const iconSrc = (g: Game) => (g.src === "gh" ? `/icons-o/${g.id}.webp` : g.src === "gz" ? `/icons-z/${g.id}.webp` : `/icons/${g.id}.webp`);
const TOP = ["slope", "minecraft", "retro-bowl", "basketball-stars", "cookie-clicker", "subway-surfers", "run-3", "geometry-dash", "drive-mad", "1v1-lol"];
// Every Nth tile in the mosaic is shown bigger, like the reference layout.
const sizeFor = (i: number) => (i === 0 ? "huge" : i % 9 === 4 ? "big" : "");

function Icon({ game }: { game: Game }) {
  const [bad, setBad] = useState(false);
  if (!game.icon || bad)
    return <div className="flex h-full w-full items-center justify-center bg-card p-2 text-center font-display text-sm font-semibold text-foreground">{pretty(game.id)}</div>;
  return <img src={iconSrc(game)} alt="" loading="lazy" width={160} height={160} onError={() => setBad(true)} className="h-full w-full object-cover" />;
}

function useLocalList(key: string) {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(key) || "[]"); if (Array.isArray(s)) setList(s.filter((x) => typeof x === "string")); } catch { /* ignore */ }
  }, [key]);
  const save = (next: string[]) => { setList(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* ignore */ } };
  return [list, save] as const;
}

function useLikes() {
  const { profile, saveProfile } = useAccount();
  const [error, setError] = useState("");
  const likes = profile.liked_games;
  const toggle = (id: string) => {
    const next = likes.includes(id) ? likes.filter((x) => x !== id) : [...likes, id];
    setError("");
    void saveProfile({ liked_games: next }).catch(() => setError("Could not save your like. Please try again."));
  };
  return { likes, toggle, error };
}

type Panel = null | "search" | "account" | "settings";

function Index() {
  const { settings, updateSettings, previewArticle, storageError } = useAppearance();
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [view, setView] = useState<"all" | "liked" | "recent">("all");
  const [panel, setPanel] = useState<Panel>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const { likes, toggle, error } = useLikes();
  const { profile } = useAccount();
  const [recent, saveRecent] = useLocalList("cg-recent");
  const player = useRef<HTMLDivElement>(null);
  const gameFrame = useRef<HTMLIFrameElement>(null);
  const [reload, setReload] = useState(0);
  const [playerError, setPlayerError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [note, setNote] = useState("");
  const [preparedSave, setPreparedSave] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const fileIn = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!playing) return;
    const frame = gameFrame.current;
    const warn = (e: BeforeUnloadEvent) => { flushGameFrame(gameFrame.current); e.preventDefault(); e.returnValue = "Are you sure you want to leave? Download your save first."; return e.returnValue; };
    addEventListener("beforeunload", warn);
    return () => { flushGameFrame(frame); removeEventListener("beforeunload", warn); };
  }, [playing]);
  const exportSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      setNote("Preparing save…");
      flushGameFrame(gameFrame.current);
      const game = playing ? byId.get(playing) : undefined;
      const snapshotKey = game ? gameUrl(game).replace("/play/", "cg-save:").replace(/^(cg-save:[^/]+)\//, "$1:") : undefined;
      setPreparedSave(prepareDownload(await buildFullSave(localStorage, playing, snapshotKey)));
      setNote("");
    } catch (error) { setNote(error instanceof Error ? error.message : "Could not create the save file."); }
    finally { setSaving(false); }
  };
  const importSave = async (file: File) => {
    const current = playing;
    try {
      const save = parseSave(await file.text());
      assertSaveGame(save, current);
      const target = current ?? save.game;
      const game = target ? byId.get(target) : undefined;
      if (target && !game) throw new Error("This save's game is not in the library.");
      if (game) save.snapshotKey = gameUrl(game).replace("/play/", "cg-save:").replace(/^(cg-save:[^/]+)\//, "$1:");
      // Stop the running game and its autosave timer before replacing persistent data.
      setPlaying(null); setPanel(null); setPreparedSave(null);
      await new Promise((resolve) => setTimeout(resolve, 100));
      await applyFullSave(localStorage, save, target);
      setReload((r) => r + 1); setPlaying(target);
      setNote("Save loaded. Your game has restarted with its saved progress.");
    } catch (e) { setPlaying(current); setNote(e instanceof Error ? e.message : "Could not load that save file."); }
  };
  const blank = (path: string) => { if (!openBlank(path)) setNote("Your browser blocked the new tab. Allow pop-ups and try again."); };

  const start = (id: string) => {
    flushGameFrame(gameFrame.current);
    setPlaying(id); setPanel(null); setPlayerError(""); setPreparedSave(null);
    saveRecent([id, ...recent.filter((x) => x !== id)].slice(0, 24));
    window.scrollTo({ top: 0 });
  };
  const playingGame = playing ? byId.get(playing) : undefined;
  const [warp, setWarp] = useState(false);
  const surprise = () => {
    if (warp) return;
    const pool = games.filter((g) => g.id !== playing);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;
    setWarp(true);
    setTimeout(() => start(pick.id), 380);
    setTimeout(() => setWarp(false), 800);
  };
  const more = useMemo(() => (playing ? relatedGames(playing, recent, games, 46) : []), [playing]);
  const top = TOP.flatMap((id) => byId.get(id) ?? []);
  const base = view === "liked" ? games.filter((g) => likes.includes(g.id)) : view === "recent" ? recent.flatMap((id) => byId.get(id) ?? []) : games;
  const list = base.filter((g) => (!tag || tagsFor(g.id).includes(tag)) && pretty(g.id).toLowerCase().includes(q.toLowerCase()));
  const plain = !q && !tag && view === "all";
  const shown = plain ? [...top, ...list.filter((g) => !TOP.includes(g.id))] : list;

  const tile = (g: Game, i: number, size = "") => (
    <div key={g.id} className={`game-tile group ${size}`}>
      <button type="button" aria-label={pretty(g.id)} title={pretty(g.id)} onClick={() => start(g.id)} className="block h-full w-full bg-card">
        <Icon game={g} />
        <span className="tile-name truncate">{pretty(g.id)}</span>
      </button>
      <Button variant="secondary" size="icon" aria-label={`${likes.includes(g.id) ? "Unlike" : "Like"} ${pretty(g.id)}`} onClick={() => toggle(g.id)} className="absolute right-1.5 top-1.5 size-7 rounded-full opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
        <Heart className="size-3.5" fill={likes.includes(g.id) ? "currentColor" : "none"} />
      </Button>
    </div>
  );

  const row = (icon: React.ReactNode, label: string, onClick: () => void) => (
    <button type="button" className="panel-row" onClick={onClick}>
      {icon}<span className="flex-1">{label}</span><ChevronRight className="size-4 opacity-50" />
    </button>
  );

  return (
    <div className="relative min-h-dvh">
      <Particles />
      {!playing && <header className="flex flex-col items-center gap-4 px-4 pb-3 pt-5">
        <div className="flex w-full items-center justify-between">
          <button type="button" onClick={() => { setView("all"); setQ(""); setTag(null); setPanel(null); }} aria-label="Kootz Games home" className="text-foreground drop-shadow-[0_0_10px_var(--glow)]"><KLogo className="size-11" /></button>
          <Button variant="secondary" size="icon" className="size-11 rounded-full border border-border" aria-label="Account and settings" onClick={() => setPanel("account")}><Settings className="size-5" /></Button>
        </div>
        <label className="flex w-full max-w-xl items-center gap-3 rounded-full border border-border bg-card px-5 py-3 shadow-[0_0_18px_-6px_var(--glow)] focus-within:border-foreground/40">
          <Search className="size-4 opacity-60" />
          <input aria-label="Search games" placeholder="Search games" value={q} onChange={(e) => setQ(e.target.value)} className="w-full bg-transparent text-sm outline-none" />
          {q && <button type="button" aria-label="Clear search" onClick={() => setQ("")}><X className="size-4 opacity-60" /></button>}
        </label>
      </header>}

      {(panel === "account" || panel === "settings") && <button type="button" aria-label="Close panel" className="fixed inset-0 z-40 bg-background/70 backdrop-blur-sm" onClick={() => setPanel(null)} />}
      <aside className={`side-panel ${panel === "account" || panel === "settings" ? "translate-x-0" : "translate-x-full"}`} aria-hidden={!(panel === "account" || panel === "settings")}>
        <div className="flex items-center gap-3 px-5 pb-3 pt-5">
          {panel === "settings" && <button type="button" aria-label="Back" className="flex size-9 items-center justify-center rounded-full border border-border" onClick={() => setPanel("account")}><ArrowLeft className="size-4" /></button>}
          <h2 className="flex-1 font-display text-xl font-bold">{panel === "settings" ? "Settings" : "Account"}</h2>
          <button type="button" aria-label="Close" className="flex size-9 items-center justify-center rounded-full border border-border" onClick={() => setPanel(null)}><X className="size-4" /></button>
        </div>
        <div className="grid gap-2 px-5 pb-6">
          {panel === "account" && <>
            <div className="mb-2 flex items-center gap-3 rounded-2xl border border-border p-4">
              <span className="flex size-12 items-center justify-center rounded-full bg-secondary font-display text-lg font-bold">{(profile.display_name || "P").slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0"><p className="truncate font-bold">{profile.display_name}</p><p className="text-xs text-muted-foreground">Local account · saved in this browser</p></div>
            </div>
            <Link to="/profile" className="panel-row" onClick={() => flushGameFrame(gameFrame.current)}><User className="size-4" /><span className="flex-1">Profile</span><ChevronRight className="size-4 opacity-50" /></Link>
            {row(<Heart className="size-4" />, `Liked games (${likes.length})`, () => { flushGameFrame(gameFrame.current); setView("liked"); setPlaying(null); setPanel(null); })}
            {row(<Clock className="size-4" />, "Recently played", () => { flushGameFrame(gameFrame.current); setView("recent"); setPlaying(null); setPanel(null); })}
            {row(<Shuffle className="size-4" />, "Random game", () => start(games[Math.floor(Math.random() * games.length)]?.id ?? "2048"))}
            {row(<ExternalLink className="size-4" />, "Open in about:blank", () => blank(playingGame ? gameUrl(playingGame) : "/"))}
            <p className="mt-3 px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Saves</p>
            {row(<Download className="size-4" />, "Download save", exportSave)}
            {row(<Upload className="size-4" />, "Import save", () => fileIn.current?.click())}
            <p className="mt-3 px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">More</p>
            {row(<Settings className="size-4" />, "Settings", () => setPanel("settings"))}
          </>}
          {panel === "settings" && <>
            <div className="space-y-3 border-b border-border pb-5">
              <label htmlFor="tab-cloak" className="text-sm font-bold">Tab cloak</label>
              <Select value={settings.tabPreset} onValueChange={(value) => {
                const preset = TAB_PRESETS.find((p) => p.id === value);
                if (preset) updateSettings({ tabPreset: preset.id });
              }}>
                <SelectTrigger id="tab-cloak" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{TAB_PRESETS.map((preset) => <SelectItem key={preset.id} value={preset.id}>
                  <span className="flex items-center gap-2"><img src={preset.icon} alt="" className="size-4" />{preset.label}</span>
                </SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-4 border-b border-border py-4">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="education-intro" className="min-w-0 text-sm font-bold">Math article on opening<span className="mt-1 block text-xs font-normal text-muted-foreground">Show for 3 seconds</span></label>
                <Switch id="education-intro" checked={settings.educationIntro} onCheckedChange={(checked) => updateSettings({ educationIntro: checked })} />
              </div>
              <Button variant="outline" className="w-full" onClick={previewArticle}>Preview math article</Button>
            </div>
            {storageError && <p role="status" className="text-sm text-muted-foreground">{storageError}</p>}
            <p className="rounded-2xl border border-border p-4 text-sm text-muted-foreground">Game progress and recently played games are saved in this browser automatically. Download a save to keep a copy or move it to another computer.</p>
            <Button variant="secondary" className="h-12 rounded-xl" onClick={() => saveRecent([])}>Clear recently played</Button>
          </>}
        </div>
      </aside>
      <input ref={fileIn} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importSave(f); }} />

      {error && <p role="status" className="fixed bottom-3 left-1/2 z-50 -translate-x-1/2 rounded-full bg-secondary px-4 py-2 text-sm text-secondary-foreground">{error}</p>}

      {playing && playingGame ? (
        <main className="mx-auto flex max-w-[1600px] gap-3 px-3 pb-10 pt-3">
          <aside aria-label="More games" className="side-rail">{more.slice(0, 18).map((g, i) => tile(g, i))}</aside>
          <div className="min-w-0 flex-1">
          <div ref={player} className="flex aspect-video min-h-[340px] flex-col overflow-hidden rounded-2xl bg-card shadow-xl max-sm:h-[65dvh]">
            <iframe ref={gameFrame} key={`${playing}-${reload}`} src={gameUrl(playingGame)} title={pretty(playing)} className="min-h-0 w-full flex-1 border-0" allow="fullscreen; autoplay; gamepad" allowFullScreen />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-panel px-4 py-3 text-panel-foreground">
            <Button variant="ghost" size="icon" aria-label="Back to games" onClick={() => setLeaving(true)}><ArrowLeft /></Button>
            <h1 className="mr-auto min-w-0 break-words font-display text-xl font-bold">{pretty(playing)}</h1>
            <Button variant="ghost" size="icon" aria-label={likes.includes(playing) ? "Unlike game" : "Like game"} onClick={() => toggle(playing)}><Heart fill={likes.includes(playing) ? "currentColor" : "none"} /></Button>
            <ReportButton gameId={playing} />
            <Button variant="ghost" size="icon" aria-label="Download save" title="Download save" onClick={exportSave}><Download /></Button>
            <Button variant="ghost" size="icon" aria-label="Import save" title="Import save" onClick={() => fileIn.current?.click()}><Upload /></Button>
            <Button variant="ghost" size="icon" aria-label="Open in about:blank" title="Open in about:blank" onClick={() => blank(gameUrl(playingGame))}><ExternalLink /></Button>
            <Button variant="ghost" size="icon" aria-label="Surprise me with a random game" onClick={surprise}><span aria-hidden className="text-lg">🎲</span></Button>
            <Button variant="ghost" size="icon" aria-label="Reload game" onClick={() => { flushGameFrame(gameFrame.current); setReload((n) => n + 1); }}><RotateCw /></Button>
            <Button size="icon" className="bg-card text-foreground hover:bg-card/90" aria-label="Fullscreen" onClick={() => { void player.current?.requestFullscreen().catch(() => setPlayerError("Fullscreen is not available in this browser.")); }}><Maximize /></Button>
          </div>
          {playerError && <p role="status" className="mt-2 text-sm">{playerError}</p>}
          <div className="mt-3 rounded-2xl bg-card p-4">
            <div className="mb-2 flex flex-wrap items-center gap-2"><Info className="size-4 text-primary" /><h2 className="text-sm font-bold">About this game</h2>
                          </div>
            <p className="text-sm leading-relaxed text-muted-foreground">{gameInfo(playingGame)}</p>
          </div>
          <CommentBox gameId={playing} />
          <h2 className="mb-2 mt-6 font-display text-lg font-bold">More games</h2>
          <div className="game-grid">{more.slice(36).map((g, i) => tile(g, i))}</div>
          </div>
          <aside aria-label="More games" className="side-rail">{more.slice(18, 36).map((g, i) => tile(g, i))}</aside>
        </main>
      ) : (
        <main>
          {!plain && <div className="flex flex-wrap items-center gap-2 px-4 pt-4 sm:pl-[130px]">
            <h1 className="font-display text-xl font-bold">{view === "liked" ? "Liked games" : view === "recent" ? "Recently played" : q ? `Results for "${q}"` : `${tag} games`}</h1>
            <Button size="sm" className="rounded-full" onClick={() => { setView("all"); setQ(""); setTag(null); }}>Show all</Button>
          </div>}
          {list.length ? (
            <div className="mosaic">
              {shown.map((g, i) => tile(g, i, sizeFor(i)))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-24 text-center">
              <p className="font-display text-lg font-semibold">{view === "liked" ? "No liked games yet." : view === "recent" ? "Nothing played yet." : "No games found."}</p>
            </div>
          )}
        </main>
      )}
      {leaving && <div role="dialog" aria-modal="true" aria-label="Leave game" className="fixed inset-0 z-[90] grid place-items-center bg-background/80 p-4 backdrop-blur-sm">
        <div className="grid w-full max-w-sm gap-3 rounded-2xl border border-border bg-card p-5">
          <h2 className="font-display text-xl font-bold">Are you sure you want to leave?</h2>
          <p className="text-sm text-muted-foreground">Stored game progress saves automatically in this browser when you leave. Download a save if you want a backup.</p>
          <Button className="h-11 rounded-xl" onClick={exportSave}><Download />Download save</Button>
          <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setLeaving(false)}>Keep playing</Button><Button variant="outline" className="flex-1" onClick={() => { flushGameFrame(gameFrame.current); setLeaving(false); setPlaying(null); }}>Leave</Button></div>
        </div>
      </div>}
      {preparedSave && <div role="dialog" aria-modal="true" aria-label="Save ready" className="fixed inset-0 z-[100] grid place-items-center bg-background/80 p-4 backdrop-blur-sm">
        <div className="grid w-full max-w-sm gap-4 rounded-lg border border-border bg-card p-5">
          <h2 className="font-display text-xl font-bold">Your save is ready</h2>
          <p className="break-words text-sm text-muted-foreground">{preparedSave.name}</p>
          <p className="text-sm text-muted-foreground">Includes stored game progress. Unsaved actions and games hosted elsewhere may not be recoverable. On iPhone, choose Save to Files.</p>
          <Button onClick={() => { void downloadSave(preparedSave).then((delivered) => { if (delivered) { setPreparedSave(null); setNote("Save file sent to your browser."); } }).catch(() => setNote("Could not download. Try opening the published site in your browser.")); }}><Download />Download file</Button>
          <Button variant="outline" onClick={() => setPreparedSave(null)}>Cancel</Button>
        </div>
      </div>}
      {note && <p role="status" onClick={() => setNote("")} className="fixed bottom-3 left-1/2 z-[95] -translate-x-1/2 rounded-full border border-border bg-card px-4 py-2 text-sm">{note}</p>}
      {warp && <div aria-hidden className="warp-overlay"><span>🎲</span></div>}
      <SiteFooter count={games.length} />
    </div>
  );
}
