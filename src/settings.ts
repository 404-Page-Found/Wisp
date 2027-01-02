/**
 * The one place Wisp reads and writes its settings.
 *
 * Settings live in a small JSON file in the platform app-data directory, read
 * and written by the Rust side (`src-tauri/src/lib.rs`). Swapping that for a
 * different location later only touches this module. When the frontend runs
 * outside Tauri (plain `vite` in a browser) it falls back to localStorage.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { DEFAULT_BUBBLE, isBubbleStyle, type BubbleStyle } from './bubble';
import { DEFAULT_COLOUR, isColourId, type ColourId } from './colours';
import { isWindowPosition, type WindowPosition } from './placement';
import { DEFAULT_PERSONALITY, isPersonality, type Personality } from './personality';
import { DEFAULT_SIZE, isSize, type WispSize } from './size';
import { DEFAULT_SKIN, isSkinId, type SkinId } from './skin';
import { DEFAULT_THEME, isThemePreference, type ThemePreference } from './theme';

export interface Settings {
  readonly colour: ColourId;
  readonly personality: Personality;
  readonly size: WispSize;
  /** How his bubble is painted. */
  readonly bubble: BubbleStyle;
  /** Light, dark, or whatever the system is doing. */
  readonly theme: ThemePreference;
  /** True once the first-run personality question has been answered. */
  readonly pickerSeen: boolean;
  /** The window-titles rung of the consent ladder. Off unless Page says so. */
  readonly windowTitles: boolean;
  /** The deeper rung: what is in his files. Off unless Page says so. */
  readonly fileContents: boolean;
  /** The one master switch: whether he may do things at all. Off unless Page
   * has switched it on. Every action is governed by it, and by the always-ask
   * list. */
  readonly allowActions: boolean;
  /** Shows the diagnostics panel. Off unless Page turns it on. */
  readonly developerMode: boolean;
  /** How the character is drawn: the drawn classic or the painted glass. */
  readonly skin: SkinId;
  /** Bring-your-own-key model: provider, optional base URL, model, key. */
  readonly aiProvider: string;
  readonly aiBaseUrl: string;
  readonly aiModel: string;
  readonly aiKey: string;
  /** Top-left of the window in physical pixels, or null until he has been moved. */
  readonly position: WindowPosition | null;
}

interface StoredSettings {
  readonly colour?: unknown;
  readonly personality?: unknown;
  readonly size?: unknown;
  readonly bubble?: unknown;
  readonly theme?: unknown;
  readonly pickerSeen?: unknown;
  readonly windowTitles?: unknown;
  readonly fileContents?: unknown;
  readonly allowActions?: unknown;
  readonly developerMode?: unknown;
  readonly skin?: unknown;
  readonly aiProvider?: unknown;
  readonly aiBaseUrl?: unknown;
  readonly aiModel?: unknown;
  readonly aiKey?: unknown;
  readonly position?: unknown;
}

const STORAGE_KEY = 'wisp.settings';

export async function loadSettings(): Promise<Settings> {
  // A save that never reached the settings file is parked in the fallback
  // store, and it is newer than whatever that file still holds, so it wins.
  const fallback = readFallback();
  const stored = await readSettingsFile();
  const colour = [fallback?.colour, stored?.colour].find(isColourId) ?? DEFAULT_COLOUR;
  const personality =
    [fallback?.personality, stored?.personality].find(isPersonality) ?? DEFAULT_PERSONALITY;
  const size = [fallback?.size, stored?.size].find(isSize) ?? DEFAULT_SIZE;
  const bubble = [fallback?.bubble, stored?.bubble].find(isBubbleStyle) ?? DEFAULT_BUBBLE;
  const theme = [fallback?.theme, stored?.theme].find(isThemePreference) ?? DEFAULT_THEME;
  const pickerSeen = [fallback?.pickerSeen, stored?.pickerSeen].some((value) => value === true);
  // Both rungs are off unless something in the file says otherwise: a missing
  // answer is not consent.
  const windowTitles = [fallback?.windowTitles, stored?.windowTitles].some((value) => value === true);
  const fileContents = [fallback?.fileContents, stored?.fileContents].some((value) => value === true);
  const allowActions = [fallback?.allowActions, stored?.allowActions].some((value) => value === true);
  const developerMode = [fallback?.developerMode, stored?.developerMode].some((value) => value === true);
  const skin = [fallback?.skin, stored?.skin].find(isSkinId) ?? DEFAULT_SKIN;
  const text = (key: 'aiProvider' | 'aiBaseUrl' | 'aiModel' | 'aiKey'): string => {
    const value = [fallback?.[key], stored?.[key]].find((entry) => typeof entry === 'string');
    return typeof value === 'string' ? value : '';
  };
  const position = [fallback?.position, stored?.position].find(isWindowPosition) ?? null;
  return {
    colour,
    personality,
    size,
    bubble,
    theme,
    pickerSeen,
    windowTitles,
    fileContents,
    allowActions,
    developerMode,
    skin,
    aiProvider: text('aiProvider'),
    aiBaseUrl: text('aiBaseUrl'),
    aiModel: text('aiModel'),
    aiKey: text('aiKey'),
    position,
  };
}

export async function saveSettings(settings: Settings): Promise<void> {
  if (isTauri()) {
    try {
      await invoke('save_settings', { settings });
      clearFallback();
      return;
    } catch (error) {
      console.warn('Wisp could not write its settings file', error);
    }
  }

  writeFallback(settings);
}

async function readSettingsFile(): Promise<StoredSettings | null> {
  if (!isTauri()) return null;

  try {
    return await invoke<StoredSettings | null>('load_settings');
  } catch (error) {
    console.warn('Wisp could not read its settings file', error);
    return null;
  }
}

function readFallback(): StoredSettings | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredSettings) : null;
  } catch (error) {
    console.warn('Wisp could not read its saved settings', error);
    return null;
  }
}

function writeFallback(settings: Settings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (error) {
    console.warn('Wisp could not save its settings', error);
  }
}

function clearFallback(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn('Wisp could not clear its saved settings', error);
  }
}
