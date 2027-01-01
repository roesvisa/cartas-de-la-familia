export const THEMES = ['default', 'navidad', 'anio-nuevo'] as const;
export type Theme = typeof THEMES[number];

// Change only this value to restore the original Obsidian appearance.
export const ACTIVE_THEME: Theme = 'anio-nuevo';

// Future remote configuration must pass through this boundary.
export function resolveTheme(value: unknown): Theme {
  return value === 'navidad' || value === 'anio-nuevo' || value === 'default' ? value : 'default';
}
const THEME_CACHE_KEY = 'recuerdos-last-theme';

export function readCachedTheme(): Theme | null {
  try {
    const raw = window.localStorage.getItem(THEME_CACHE_KEY);
    return raw === 'navidad' || raw === 'anio-nuevo' || raw === 'default' ? raw : null;
  } catch {
    return null;
  }
}

export function writeCachedTheme(value: Theme): void {
  try {
    window.localStorage.setItem(THEME_CACHE_KEY, value);
  } catch {
    // Storage may be disabled.
  }
}

export function clearCachedTheme(): void {
  try {
    window.localStorage.removeItem(THEME_CACHE_KEY);
  } catch {
    // Storage may be disabled.
  }
}

export function applyTheme(value: unknown): Theme {
  const theme = resolveTheme(value);
  document.documentElement.setAttribute('data-theme', theme);
  return theme;
}
