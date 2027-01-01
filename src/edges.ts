/**
 * Walking along the edge of the screen.
 *
 * Wisp lives in a frameless window that he never used to move on his own, so
 * that he could never end up over Page's work. He now moves it along a screen
 * edge he is already sitting against, and only there: he walks the edge he is
 * on, he never crosses the middle of the screen, and anything he would have to
 * walk over to get somewhere is out of bounds.
 *
 * The character is drawn leaning into the walk by `src/wisp.ts`; this module only
 * moves the window and says when he has run out of edge.
 */
import {
  availableMonitors,
  getCurrentWindow,
  PhysicalPosition,
  type Monitor,
} from '@tauri-apps/api/window';

export interface EdgeWalkHooks {
  /** He has started walking in this direction. */
  readonly onStart: (direction: 1 | -1) => void;
  /** The walk is over, however it ended. */
  readonly onEnd: () => void;
  /** He ran out of edge and walked into it. */
  readonly onBump: (direction: 1 | -1) => void;
}

/** How close to a screen edge counts as sitting on it, in logical pixels. */
const EDGE_MARGIN_PX = 56;
/** How far one walk goes, before the screen gets a say. */
const MIN_STEP_PX = 40;
const MAX_STEP_PX = 130;
const MIN_WALK_MS = 1500;
const MAX_WALK_MS = 2600;
/** The window moves in steps; 25 a second reads as smooth and is cheap. */
const TICK_MS = 40;

/** The walk in progress, so a drag or a new walk can stop it. */
let stop: (() => void) | null = null;

/** Stop a walk that is in progress. Safe to call when there is none. */
export function cancelEdgeWalk(): void {
  const current = stop;
  stop = null;
  current?.();
}

/**
 * Walk along the screen edge he is sitting on, if he is sitting on one.
 * Returns false when there is nothing to walk along, which is the common case.
 */
export async function walkAlongEdge(hooks: EdgeWalkHooks): Promise<boolean> {
  if (stop !== null) return false;

  const appWindow = getCurrentWindow();
  let monitors: readonly Monitor[];
  let scale: number;
  let position: { x: number; y: number };
  let size: { width: number; height: number };

  try {
    [monitors, scale, position, size] = await Promise.all([
      availableMonitors(),
      appWindow.scaleFactor(),
      appWindow.outerPosition(),
      appWindow.outerSize(),
    ]);
  } catch (error) {
    console.warn('Wisp could not read the screens, so he stayed put', error);
    return false;
  }

  const monitor = monitorUnder(position, size, monitors);
  if (!monitor) return false;

  const margin = EDGE_MARGIN_PX * scale;
  const top = monitor.position.y;
  const bottom = top + monitor.size.height;
  const atTop = position.y - top <= margin;
  const atBottom = bottom - (position.y + size.height) <= margin;

  // He walks sideways, so the edge he can walk along is one above or below him.
  // An edge to his left or right has nothing to walk on.
  if (!atTop && !atBottom) return false;

  const left = monitor.position.x;
  const right = left + monitor.size.width;
  const roomLeft = position.x - left;
  const roomRight = right - (position.x + size.width);
  if (Math.max(roomLeft, roomRight) < MIN_STEP_PX * scale) return false;

  const direction: 1 | -1 = roomRight >= roomLeft ? 1 : -1;
  const room = direction === 1 ? roomRight : roomLeft;
  const wanted = between(MIN_STEP_PX, MAX_STEP_PX) * scale;
  const step = Math.min(room, wanted);
  const targetX = Math.round(position.x + direction * step);
  const ranOutOfEdge = step < wanted;

  hooks.onStart(direction);
  const finished = await slide(appWindow, position.x, targetX, position.y, between(MIN_WALK_MS, MAX_WALK_MS));
  hooks.onEnd();

  if (!finished) return false;
  if (ranOutOfEdge) hooks.onBump(direction);
  return true;
}

/**
 * Move the window from one x to another, keeping y, over a short walk. Resolves
 * false when something stopped it part-way.
 */
function slide(
  appWindow: ReturnType<typeof getCurrentWindow>,
  fromX: number,
  toX: number,
  y: number,
  duration: number,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const started = performance.now();
    let cancelled = false;
    let handle: number | null = null;

    const finish = (): void => {
      if (handle !== null) window.clearInterval(handle);
      stop = null;
      resolve(!cancelled);
    };

    stop = (): void => {
      cancelled = true;
      finish();
    };

    handle = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - started) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
      void appWindow.setPosition(
        new PhysicalPosition(Math.round(fromX + (toX - fromX) * eased), y),
      );
      if (t >= 1) finish();
    }, TICK_MS);
  });
}

function monitorUnder(
  position: { x: number; y: number },
  size: { width: number; height: number },
  monitors: readonly Monitor[],
): Monitor | null {
  const centreX = position.x + size.width / 2;
  const centreY = position.y + size.height / 2;
  return (
    monitors.find(
      (monitor) =>
        centreX >= monitor.position.x &&
        centreX < monitor.position.x + monitor.size.width &&
        centreY >= monitor.position.y &&
        centreY < monitor.position.y + monitor.size.height,
    ) ?? null
  );
}

function between(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
