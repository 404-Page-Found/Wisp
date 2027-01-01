/**
 * What he notices, and what it adds up to.
 *
 * Two facts and no more: when, and the app that was in front. A title joins them
 * only when the window-titles rung is switched on. The file lives in the app's
 * own data directory, is pruned to thirty days, and never leaves the machine,
 * because the app has no network code at all.
 *
 * Everything here is arithmetic on that file. No model, no inference, nothing he
 * cannot show Page on the page that reads this.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';

export interface Observation {
  /** Unix milliseconds. */
  readonly at: number;
  readonly app: string;
  readonly title?: string;
}

export interface AppTime {
  readonly app: string;
  readonly ms: number;
}

export interface Learned {
  /** Milliseconds spent in each hour of the day, 0 to 23. */
  readonly hours: readonly number[];
  /** Busiest first, and only the ones worth showing. */
  readonly apps: readonly AppTime[];
  /** Start of the busiest four-hour stretch, or null when nothing is known yet. */
  readonly busiestFrom: number | null;
  readonly lastApp: string | null;
  readonly lastSeenAt: number | null;
}

/**
 * A gap longer than this is time he was not there for - the machine asleep, or
 * him not running - so it is not counted as time spent in that app.
 */
const MAX_GAP_MS = 5 * 60 * 1000;

/** How many apps the page shows. */
const TOP_APPS = 5;

export async function recordApp(app: string, title: string | null): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke('record_observation', { appName: app, title });
  } catch (error) {
    console.warn('Wisp could not remember which app was in front', error);
  }
}

/**
 * The front window's title, which is only ever asked for when the window-titles
 * rung is on. `null` means the platform cannot answer, not that there is none.
 */
export async function readTitle(): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<string | null>('active_title');
  } catch (error) {
    console.warn('Wisp could not read the window title', error);
    return null;
  }
}

export async function loadObservations(): Promise<readonly Observation[]> {
  if (!isTauri()) return [];
  try {
    return await invoke<Observation[]>('load_observations');
  } catch (error) {
    console.warn('Wisp could not read what he has noticed', error);
    return [];
  }
}

export async function forgetObservations(): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    await invoke('forget_observations');
    return true;
  } catch (error) {
    console.error('Wisp could not forget what he has noticed', error);
    return false;
  }
}

/**
 * Add up a month of changes. Each observation covers the time until the next one,
 * capped at `MAX_GAP_MS` so an idle night is not billed to whatever was open when
 * Page walked away.
 */
export function summarise(observations: readonly Observation[], now: number): Learned {
  const hours = new Array<number>(24).fill(0);
  const perApp = new Map<string, number>();

  for (let index = 0; index < observations.length; index += 1) {
    const current = observations[index];
    const next = observations[index + 1];
    const until = Math.min(next ? next.at : now, current.at + MAX_GAP_MS);
    const span = until - current.at;
    if (span <= 0) continue;
    perApp.set(current.app, (perApp.get(current.app) ?? 0) + span);
    addSpan(hours, current.at, until);
  }

  const apps = [...perApp.entries()]
    .map(([app, ms]) => ({ app, ms }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, TOP_APPS);

  const last = observations.length > 0 ? observations[observations.length - 1] : null;

  return {
    hours,
    apps,
    busiestFrom: busiestStretch(hours),
    lastApp: last ? last.app : null,
    lastSeenAt: last ? last.at : null,
  };
}

/** Spread one stretch of time across the hours of the day it actually covers. */
function addSpan(hours: number[], from: number, to: number): void {
  let cursor = from;
  while (cursor < to) {
    const start = new Date(cursor);
    const nextHour = new Date(cursor);
    nextHour.setMinutes(0, 0, 0);
    nextHour.setHours(start.getHours() + 1);
    const stop = Math.min(to, nextHour.getTime());
    hours[start.getHours()] += stop - cursor;
    cursor = stop;
  }
}

/** The four-hour stretch with the most time in it, as the hour it starts on. */
function busiestStretch(hours: readonly number[]): number | null {
  if (hours.every((value) => value === 0)) return null;
  let bestAt = 0;
  let best = -1;
  for (let start = 0; start < hours.length; start += 1) {
    let total = 0;
    for (let offset = 0; offset < 4; offset += 1) {
      total += hours[(start + offset) % hours.length];
    }
    if (total > best) {
      best = total;
      bestAt = start;
    }
  }
  return bestAt;
}

/** The tallest hour in the strip, so the bars can be drawn to scale. */
export function busiestHourValue(hours: readonly number[]): number {
  return hours.reduce((max, value) => Math.max(max, value), 0);
}

/** `code` is `Code`; a few apps are known by a nicer name than their process. */
export function appLabel(app: string): string {
  const known: Record<string, string> = {
    code: 'Code',
    chrome: 'Chrome',
    msedge: 'Edge',
    firefox: 'Firefox',
    explorer: 'Explorer',
    windowsterminal: 'Terminal',
    powershell: 'PowerShell',
    slack: 'Slack',
    spotify: 'Spotify',
    discord: 'Discord',
    steam: 'Steam',
    notepad: 'Notepad',
    wisp: 'Wisp',
  };
  const key = app.toLowerCase();
  if (known[key]) return known[key];
  return key.charAt(0).toUpperCase() + key.slice(1);
}

/** `4h 20m`, `41m`, `2m`: never `0h`, and never a decimal. */
export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
