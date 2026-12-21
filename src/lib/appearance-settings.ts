export const APPEARANCE_KEY = "kootz-appearance";
export const ARTICLE_DURATION_MS = 3000;
export const TAB_PRESETS = [
  { id: "none", label: "Kootz Games", title: "", icon: "/favicon.png" },
  { id: "docs", label: "Google Docs", title: "Untitled document - Google Docs", icon: "/tab-icons/docs.svg" },
  { id: "classroom", label: "Google Classroom", title: "Classes - Google Classroom", icon: "/tab-icons/classroom.svg" },
  { id: "drive", label: "Google Drive", title: "My Drive - Google Drive", icon: "/tab-icons/drive.svg" },
  { id: "wikipedia", label: "Wikipedia", title: "Mathematics - Wikipedia", icon: "/tab-icons/wikipedia.svg" },
] as const;
export type TabPreset = (typeof TAB_PRESETS)[number]["id"];
export type AppearanceSettings = { tabPreset: TabPreset; educationIntro: boolean };
export const DEFAULT_APPEARANCE: AppearanceSettings = { tabPreset: "none", educationIntro: true };

export function parseAppearance(raw: string | null): AppearanceSettings {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    if (!value || typeof value !== "object") return { ...DEFAULT_APPEARANCE };
    const data = value as Record<string, unknown>;
    const preset = TAB_PRESETS.find((p) => p.id === data["tabPreset"]);
    return {
      tabPreset: preset?.id ?? "none",
      educationIntro: typeof data["educationIntro"] === "boolean" ? data["educationIntro"] : true,
    };
  } catch { return { ...DEFAULT_APPEARANCE }; }
}

// Keep the user's tab appearance through client navigation, without changing route metadata.
export function cloakTab(preset: TabPreset): () => void {
  const chosen = TAB_PRESETS.find((p) => p.id === preset);
  if (!chosen || chosen.id === "none") return () => {};
  let originalTitle = document.title;
  const icons = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]'));
  const originalIcons = icons.map((icon) => ({ icon, href: icon.getAttribute("href"), type: icon.getAttribute("type") }));
  const extra = document.createElement("link");
  extra.rel = "icon";
  extra.href = chosen.icon;
  extra.type = "image/svg+xml";
  document.head.appendChild(extra);
  const apply = () => {
    if (document.title !== chosen.title) originalTitle = document.title;
    if (document.title !== chosen.title) document.title = chosen.title;
    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((icon) => {
      if (icon.getAttribute("href") !== chosen.icon) icon.setAttribute("href", chosen.icon);
      if (icon.type !== "image/svg+xml") icon.type = "image/svg+xml";
    });
  };
  apply();
  const observer = new MutationObserver(apply);
  observer.observe(document.head, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["href", "type"] });
  return () => {
    observer.disconnect();
    document.title = originalTitle;
    extra.remove();
    originalIcons.forEach(({ icon, href, type }) => {
      if (href === null) icon.removeAttribute("href"); else icon.setAttribute("href", href);
      if (type === null) icon.removeAttribute("type"); else icon.setAttribute("type", type);
    });
  };
}