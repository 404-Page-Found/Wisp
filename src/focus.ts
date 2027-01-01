/**
 * Which app Page is working in.
 *
 * The Rust side reads the foreground window's process name, which is the app
 * only: no window titles, no file names, nothing that could be work content.
 * That is the cheapest rung of the roadmap's consent ladder, so it needs no
 * permission of its own.
 *
 * On a platform that cannot answer, or a build where the read fails, nothing
 * happens: he simply never reacts to a window change rather than guessing.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';

const POLL_MS = 1200;
/** A read that keeps failing is a platform that cannot answer; stop asking. */
const MAX_FAILURES = 3;

export interface FocusWatcher {
  dispose(): void;
}

export function watchActiveApp(onChange: (app: string) => void): FocusWatcher {
  if (!isTauri()) return { dispose(): void {} };

  let stopped = false;
  let failures = 0;
  let timer: number | null = null;
  /** null until the first reading, so opening Wisp is not itself a change. */
  let last: string | null = null;

  const tick = async (): Promise<void> => {
    if (stopped) return;
    let app: string | null = null;
    try {
      app = await invoke<string | null>('active_app');
      failures = 0;
    } catch (error) {
      failures += 1;
      if (failures >= MAX_FAILURES) {
        console.warn('Wisp could not read the app you are in, so he will not react to it', error);
        stopped = true;
        return;
      }
    }
    if (stopped) return;

    if (app && app !== last) {
      const previous = last;
      last = app;
      if (previous !== null) onChange(app);
    }
    timer = window.setTimeout(() => void tick(), POLL_MS);
  };

  timer = window.setTimeout(() => void tick(), POLL_MS);

  return {
    dispose(): void {
      stopped = true;
      if (timer !== null) window.clearTimeout(timer);
    },
  };
}
