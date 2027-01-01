/**
 * The things Wisp can do for Page, and the record of what he has done.
 *
 * The catalogue is deliberately small and fixed: every entry is a named
 * operation the operating system already has (open something, the media keys,
 * the volume keys, a screenshot), not a coordinate to click or a screen to read.
 * Nothing here decides anything, and nothing leaves the machine.
 *
 * Whether an action may run at all is a setting, and each family of actions has
 * its own switch, off until Page turns it on. An action marked `asksFirst` is
 * one he will not do on a menu click alone: he says what he is about to do and
 * waits to be clicked.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Settings } from './settings';

/** Which setting governs an action. */
export type ActionSwitch =
  | 'actionOpen'
  | 'actionMedia'
  | 'actionVolume'
  | 'actionScreenshot';

export interface ActionOption {
  /** What the operating system is asked to do. */
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly setting: ActionSwitch;
  /** Said out loud and waited on before he does it. */
  readonly asksFirst: boolean;
}

/** The four families, in the order they are shown. */
export const ACTION_FAMILIES: readonly {
  readonly setting: ActionSwitch;
  readonly name: string;
  readonly detail: string;
}[] = [
  {
    setting: 'actionOpen',
    name: 'Open an app, a file or a folder',
    detail: 'Whatever path you give him. He does not go looking for anything.',
  },
  {
    setting: 'actionMedia',
    name: 'Play and pause',
    detail: 'The same key your keyboard sends. It plays whatever is playing.',
  },
  {
    setting: 'actionVolume',
    name: 'Turn the volume up or down',
    detail: 'The system volume keys, one step each time.',
  },
  {
    setting: 'actionScreenshot',
    name: 'Take a screenshot',
    detail: 'Saved to your Pictures folder. Never sent anywhere.',
  },
];

/** Everything the menu can ask for, each belonging to a family above. */
export const ACTION_ITEMS: readonly ActionOption[] = [
  {
    id: 'media',
    label: 'Play or pause',
    detail: 'sent play/pause',
    setting: 'actionMedia',
    asksFirst: false,
  },
  {
    id: 'volume-up',
    label: 'Volume up',
    detail: 'turned the volume up',
    setting: 'actionVolume',
    asksFirst: false,
  },
  {
    id: 'volume-down',
    label: 'Volume down',
    detail: 'turned the volume down',
    setting: 'actionVolume',
    asksFirst: false,
  },
  {
    id: 'volume-mute',
    label: 'Mute',
    detail: 'muted it',
    setting: 'actionVolume',
    asksFirst: false,
  },
  {
    id: 'screenshot',
    label: 'Take a screenshot\u2026',
    detail: 'saved a screenshot',
    setting: 'actionScreenshot',
    asksFirst: true,
  },
];

/** One thing he did, as the record keeps it. */
export interface ActionRecord {
  readonly at: number;
  readonly action: string;
  readonly detail: string;
}

export function mayDo(settings: Settings, setting: ActionSwitch): boolean {
  return settings.allowActions && settings[setting];
}

/** Ask the operating system to do it. Answers with a sentence saying what happened. */
export async function performAction(id: string, target?: string): Promise<string> {
  if (!isTauri()) throw new Error('he can only do things in the app');
  return invoke<string>('perform_action', { action: id, target: target ?? null });
}

export async function recordAction(action: string, detail: string): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke('record_action', { action, detail });
  } catch (error) {
    console.warn('Wisp could not write down what he did', error);
  }
}

export async function loadActions(): Promise<readonly ActionRecord[]> {
  if (!isTauri()) return [];
  try {
    return await invoke<ActionRecord[]>('load_actions');
  } catch (error) {
    console.warn('Wisp could not read what he has done', error);
    return [];
  }
}

/** "3 minutes ago", for the record on the page. */
export function whenLabel(at: number, now: number): string {
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(at).toLocaleDateString();
}
