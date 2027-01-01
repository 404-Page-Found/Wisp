/**
 * Light, dark, or whatever the system is doing.
 *
 * The character is the same in either theme; what changes is the bubble he
 * speaks from and the settings window. "Follow system" is the default and it
 * keeps following while the app runs, so a schedule that flips the desktop at
 * sunset flips Wisp with it.
 */
export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export interface ThemeOption {
  readonly id: ThemePreference;
  readonly label: string;
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'Follow system' },
];

export const DEFAULT_THEME: ThemePreference = 'system';

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && THEME_OPTIONS.some((option) => option.id === value);
}

export interface ThemeController {
  set(preference: ThemePreference): void;
  resolve(): ResolvedTheme;
  dispose(): void;
}

/**
 * Apply a preference to the page, and keep applying it while the preference is
 * "follow system". The resolved theme lands on `<html data-theme>`, which is the
 * only thing the stylesheets look at.
 */
export function createTheme(preference: ThemePreference): ThemeController {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  let current = preference;

  const onSystemChange = (): void => {
    if (current === 'system') apply();
  };
  media.addEventListener('change', onSystemChange);
  apply();

  return {
    set(next: ThemePreference): void {
      if (next === current) return;
      current = next;
      apply();
    },
    resolve,
    dispose(): void {
      media.removeEventListener('change', onSystemChange);
    },
  };

  function resolve(): ResolvedTheme {
    if (current === 'system') return media.matches ? 'dark' : 'light';
    return current;
  }

  function apply(): void {
    document.documentElement.dataset.theme = resolve();
  }
}
