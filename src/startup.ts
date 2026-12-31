/**
 * Whether Wisp opens himself when Page signs in.
 *
 * The operating system keeps this, not the settings file: the autostart entry
 * (a Run key on Windows, a LaunchAgent on macOS, an autostart entry on Linux)
 * is the one source of truth, so the menu cannot disagree with what actually
 * happens at the next sign-in.
 */
import { isTauri } from '@tauri-apps/api/core';
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart';

/** null means the system would not say, which is not the same as off. */
export async function startsAtLogin(): Promise<boolean | null> {
  if (!isTauri()) return false;
  try {
    return await isEnabled();
  } catch (error) {
    console.warn('Wisp could not read the start-at-login setting', error);
    return null;
  }
}

/** Turn it on or off, and report what the system says afterwards. */
export async function setStartsAtLogin(enabled: boolean): Promise<boolean | null> {
  if (!isTauri()) return false;
  try {
    if (enabled) await enable();
    else await disable();
  } catch (error) {
    console.error('Wisp could not change the start-at-login setting', error);
  }
  return startsAtLogin();
}
