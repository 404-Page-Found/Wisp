/**
 * Where the cursor is, so the wisp can look at it.
 *
 * Inside Tauri the position comes from the window API, which sees the cursor
 * anywhere on the screen. In a plain browser only pointer events inside the
 * window exist, so the last one seen is used instead.
 */
import { isTauri } from '@tauri-apps/api/core';
import { cursorPosition, getCurrentWindow } from '@tauri-apps/api/window';

export interface GazeReading {
  /** Unit direction towards the cursor, measured from the wisp's centre. */
  readonly x: number;
  readonly y: number;
  /** Distance from the wisp's centre, in CSS pixels. */
  readonly distance: number;
  /** When the cursor last moved more than a couple of pixels. */
  readonly lastMoveAt: number;
}

export interface Gaze {
  /** The newest reading, or null before the first one arrives. */
  current(): GazeReading | null;
  dispose(): void;
}

const POLL_MS = 700;
const MOVED_PX = 2;

export function createGaze(): Gaze {
  let reading: GazeReading | null = null;
  let lastPoint: { x: number; y: number } | null = null;
  let lastMoveAt = Date.now();
  let poll: number | null = null;
  let disposed = false;
  let warned = false;
  let pointerMove: ((event: PointerEvent) => void) | null = null;

  const record = (dx: number, dy: number): void => {
    const distance = Math.hypot(dx, dy);
    // The first sighting counts as movement, and the anchor only moves once the
    // cursor has actually travelled, so a slow drift still counts as moving.
    if (!lastPoint || Math.hypot(dx - lastPoint.x, dy - lastPoint.y) > MOVED_PX) {
      lastMoveAt = Date.now();
      lastPoint = { x: dx, y: dy };
    }
    reading = {
      x: distance > 0.5 ? dx / distance : 0,
      y: distance > 0.5 ? dy / distance : 0,
      distance,
      lastMoveAt,
    };
  };

  if (isTauri()) {
    const appWindow = getCurrentWindow();
    // Both the cursor and the window come back in physical pixels, so the
    // reading is converted to CSS pixels to match the distances below.
    const read = async (): Promise<void> => {
      try {
        const [cursor, origin, size] = await Promise.all([
          cursorPosition(),
          appWindow.outerPosition(),
          appWindow.innerSize(),
        ]);
        if (disposed) return;
        const ratio = window.devicePixelRatio || 1;
        record(
          (cursor.x - (origin.x + size.width / 2)) / ratio,
          (cursor.y - (origin.y + size.height / 2)) / ratio,
        );
      } catch (error) {
        // No cursor access: keep the last reading rather than inventing one,
        // and say so once instead of on every poll.
        if (!warned) {
          warned = true;
          console.warn('Wisp could not read the cursor', error);
        }
      }
    };
    void read();
    poll = window.setInterval(() => void read(), POLL_MS);
  } else {
    const onPointerMove = (event: PointerEvent): void => {
      record(event.clientX - window.innerWidth / 2, event.clientY - window.innerHeight / 2);
    };
    window.addEventListener('pointermove', onPointerMove);
    pointerMove = onPointerMove;
  }

  return {
    current: () => reading,
    dispose(): void {
      disposed = true;
      if (poll !== null) window.clearInterval(poll);
      poll = null;
      if (pointerMove) window.removeEventListener('pointermove', pointerMove);
      pointerMove = null;
    },
  };
}
