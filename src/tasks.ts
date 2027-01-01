/**
 * The small things Wisp is holding for Page.
 *
 * A reminder is a line he says at a time Page picked. A timer is the same thing
 * with nothing to say, so it says its own line and wears a different face. A
 * watch is a path he looks at every half minute and reports when it changes.
 * All three live in one small JSON file in the app-data directory, written by
 * the Rust side, so they survive a restart and the pet window and the settings
 * window read the same list.
 *
 * Nothing here uses the network, and a watch never reads a file's contents: it
 * compares the file's size and modification time, which is enough to see that
 * something changed without knowing what it says.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';

export type HeldKind = 'reminder' | 'timer';

export interface Held {
  readonly id: string;
  readonly kind: HeldKind;
  readonly text: string;
  /** When it is due, in epoch milliseconds. */
  readonly dueAt: number;
}

export interface Watch {
  readonly id: string;
  readonly path: string;
  /** The last part of the path, which is what he calls it out loud. */
  readonly name: string;
  /** The stamp from the last look, or null before the first one. */
  readonly stamp: string | null;
}

export interface TaskStore {
  readonly held: readonly Held[];
  readonly watches: readonly Watch[];
}

export const EMPTY_STORE: TaskStore = { held: [], watches: [] };

/** How often a watched path is looked at. */
export const WATCH_INTERVAL_MS = 30_000;

/** What a timer says when it is done. */
export const TIMER_LINE = 'Time is up.';

/**
 * A reminder that came due while he was closed is still said when he comes
 * back, but only up to a day late: a reminder from yesterday is not a reminder.
 */
export const STALE_MS = 24 * 60 * 60 * 1000;

/** The durations the quick menu and the add form offer, in minutes. */
export const DURATIONS: readonly { readonly minutes: number; readonly label: string }[] = [
  { minutes: 5, label: '5 min' },
  { minutes: 15, label: '15 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 hour' },
];

/** What the Rust side answers with when it looks at a path. */
export interface FileStamp {
  readonly exists: boolean;
  readonly modifiedMs: number;
  readonly size: number;
  readonly name: string;
}

const STORAGE_KEY = 'wisp.tasks';

export async function loadTasks(): Promise<TaskStore> {
  if (!isTauri()) return readFallback();
  try {
    return parseStore(await invoke<unknown>('load_tasks'));
  } catch (error) {
    console.warn('Wisp could not read what he is holding', error);
    return readFallback();
  }
}

export async function saveTasks(store: TaskStore): Promise<void> {
  if (isTauri()) {
    try {
      await invoke('save_tasks', { tasks: store });
      clearFallback();
      return;
    } catch (error) {
      console.warn('Wisp could not write what he is holding', error);
    }
  }
  writeFallback(store);
}

/** Look at one path. A path that is not there answers `exists: false`. */
export async function lookAt(path: string): Promise<FileStamp> {
  if (!isTauri()) return { exists: false, modifiedMs: 0, size: 0, name: '' };
  return invoke<FileStamp>('file_stamp', { path });
}

export function newHeld(kind: HeldKind, text: string, dueAt: number): Held {
  return { id: newId(), kind, text, dueAt };
}

export function newWatch(path: string): Watch {
  return { id: newId(), path, name: nameOf(path), stamp: null };
}

export function withHeld(store: TaskStore, held: Held): TaskStore {
  return { ...store, held: [...store.held, held] };
}

export function withoutHeld(store: TaskStore, id: string): TaskStore {
  return { ...store, held: store.held.filter((item) => item.id !== id) };
}

export function withWatch(store: TaskStore, watch: Watch): TaskStore {
  return { ...store, watches: [...store.watches, watch] };
}

export function withoutWatch(store: TaskStore, id: string): TaskStore {
  return { ...store, watches: store.watches.filter((item) => item.id !== id) };
}

/** Everything that is due at `now`, soonest first. */
export function dueNow(store: TaskStore, now: number): Held[] {
  return store.held
    .filter((item) => item.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
}

/** "in 12 min", "in 1 h 5 min", or "any moment now". */
export function formatLeft(dueAt: number, now: number): string {
  const minutes = Math.round((dueAt - now) / 60_000);
  if (minutes <= 0) return 'any moment now';
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `in ${hours} h` : `in ${hours} h ${rest} min`;
}

/** The clock time something is due, in the shape the machine is set to. */
export function formatDue(dueAt: number): string {
  return new Date(dueAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** The last part of a path, which is how he names it when he speaks. */
export function nameOf(path: string): string {
  const parts = path.split(/[\\/]/).filter((part) => part.length > 0);
  return parts.length === 0 ? path : parts[parts.length - 1];
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Read whatever came back as a store, dropping anything that is not one. */
function parseStore(value: unknown): TaskStore {
  if (typeof value !== 'object' || value === null) return EMPTY_STORE;
  const candidate = value as { held?: unknown; watches?: unknown };
  return {
    held: Array.isArray(candidate.held) ? candidate.held.filter(isHeld) : [],
    watches: Array.isArray(candidate.watches) ? candidate.watches.filter(isWatch) : [],
  };
}

function isHeld(value: unknown): value is Held {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Partial<Held>;
  return (
    typeof item.id === 'string' &&
    (item.kind === 'reminder' || item.kind === 'timer') &&
    typeof item.text === 'string' &&
    typeof item.dueAt === 'number'
  );
}

function isWatch(value: unknown): value is Watch {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Partial<Watch>;
  return (
    typeof item.id === 'string' &&
    typeof item.path === 'string' &&
    typeof item.name === 'string' &&
    (item.stamp === null || typeof item.stamp === 'string')
  );
}

function readFallback(): TaskStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? parseStore(JSON.parse(raw)) : EMPTY_STORE;
  } catch (error) {
    console.warn('Wisp could not read what he was holding', error);
    return EMPTY_STORE;
  }
}

function writeFallback(store: TaskStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch (error) {
    console.warn('Wisp could not keep what he is holding', error);
  }
}

function clearFallback(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was parked, so there is nothing to clear.
  }
}
