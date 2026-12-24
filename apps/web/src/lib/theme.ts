// Theme control (Francesco F19).
//
// Default behaviour follows the operating system through the CSS
// `prefers-color-scheme` media query. The topbar switch overrides that and
// persists the choice in localStorage, so a returning visitor keeps their
// picked mode. "system" removes the override again.

export type ThemeMode = "dark" | "light" | "system";

const STORAGE_KEY = "expresto-examples.theme";
const ORDER: ThemeMode[] = ["system", "light", "dark"];

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    // Private browsing modes can throw on access; the app keeps working
    // without a persisted theme.
    return null;
  }
}

export function readStoredTheme(): ThemeMode {
  const value = safeLocalStorage()?.getItem(STORAGE_KEY);

  return value === "dark" || value === "light" || value === "system" ? value : "system";
}

export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;

  if (mode === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", mode);
  }
}

export function initTheme(): ThemeMode {
  const mode = readStoredTheme();

  applyTheme(mode);

  return mode;
}

export function cycleTheme(current: ThemeMode): ThemeMode {
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];

  safeLocalStorage()?.setItem(STORAGE_KEY, next);
  applyTheme(next);

  return next;
}

export function themeButtonLabel(mode: ThemeMode): string {
  return mode === "system" ? "Theme: system" : `Theme: ${mode}`;
}
