/**
 * The one place Wisp reads and writes its settings.
 *
 * Settings live in a small JSON file in the platform app-data directory, read
 * and written by the Rust side (`src-tauri/src/lib.rs`). Swapping that for a
 * different location later only touches this module. When the frontend runs
 * outside Tauri (plain `vite` in a browser) it falls back to localStorage.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { DEFAULT_COLOUR, isColourId, type ColourId } from './colours';

export interface Settings {
  readonly colour: ColourId;
}

interface StoredSettings {
  readonly colour?: unknown;
}

const STORAGE_KEY = 'wisp.settings';

export async function loadSettings(): Promise<Settings> {
  const stored = await readStoredSettings();
  return { colour: isColourId(stored?.colour) ? stored.colour : DEFAULT_COLOUR };
}

export async function saveSettings(settings: Settings): Promise<void> {
  if (isTauri()) {
    try {
      await invoke('save_settings', { settings });
      return;
    } catch (error) {
      console.warn('Wisp could not write its settings file', error);
    }
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (error) {
    console.warn('Wisp could not save its settings', error);
  }
}

async function readStoredSettings(): Promise<StoredSettings | null> {
  if (isTauri()) {
    try {
      return await invoke<StoredSettings | null>('load_settings');
    } catch (error) {
      console.warn('Wisp could not read its settings file', error);
    }
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredSettings) : null;
  } catch (error) {
    console.warn('Wisp could not read its saved settings', error);
    return null;
  }
}
