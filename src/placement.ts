/**
 * Where the window sits on the desktop, and how big it is.
 *
 * Wisp is a frameless always-on-top window, so nothing else remembers his spot:
 * this module saves it when he is dragged and puts him back there on the next
 * launch, as long as that spot still exists (a monitor can be unplugged, and
 * displays change size). Changing size keeps the middle of the window still, so
 * he does not jump when he grows.
 */
import {
  availableMonitors,
  getCurrentWindow,
  LogicalSize,
  PhysicalPosition,
  type Monitor,
} from '@tauri-apps/api/window';

export interface WindowPosition {
  readonly x: number;
  readonly y: number;
}

/** How much of the window has to be on a screen for a saved spot to be kept. */
const MIN_VISIBLE_PX = 48;

/** A drag arrives as a stream of moves; save the spot once it settles. */
const SAVE_AFTER_MOVE_MS = 450;

export function isWindowPosition(value: unknown): value is WindowPosition {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { x?: unknown; y?: unknown };
  return Number.isInteger(candidate.x) && Number.isInteger(candidate.y);
}

/**
 * Put the window back where it was left. A spot that is no longer on any screen
 * is ignored, which leaves him at the centred position from the window config.
 */
export async function restorePlacement(
  position: WindowPosition | null,
  sizePx: number,
): Promise<void> {
  if (!position) return;
  const monitors = await monitorsOrNothing();
  if (monitors.length === 0) return;
  if (!overlapsAny(position, sizePx, monitors)) return;
  await getCurrentWindow().setPosition(new PhysicalPosition(position.x, position.y));
}

/**
 * Resize the window around its middle, keeping the whole thing on the screen it
 * was on, and return where it ended up.
 */
export async function resizeKeepingCentre(px: number): Promise<WindowPosition | null> {
  const window = getCurrentWindow();
  const [scale, position, size, monitors] = await Promise.all([
    window.scaleFactor(),
    window.outerPosition(),
    window.outerSize(),
    monitorsOrNothing(),
  ]);

  const centre = {
    x: position.x + size.width / 2,
    y: position.y + size.height / 2,
  };

  await window.setSize(new LogicalSize(px, px));

  const physical = px * scale;
  const wanted = {
    x: Math.round(centre.x - physical / 2),
    y: Math.round(centre.y - physical / 2),
  };
  const placed = clampToScreen(wanted, physical, monitors);
  await window.setPosition(new PhysicalPosition(placed.x, placed.y));
  return placed;
}

/** Report every settled move, and return a function that stops watching. */
export async function trackPlacement(
  onMove: (position: WindowPosition) => void,
): Promise<() => void> {
  const appWindow = getCurrentWindow();
  let timer: number | null = null;

  const unlisten = await appWindow.onMoved(({ payload }) => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      onMove({ x: Math.round(payload.x), y: Math.round(payload.y) });
    }, SAVE_AFTER_MOVE_MS);
  });

  return () => {
    if (timer !== null) window.clearTimeout(timer);
    unlisten();
  };
}

async function monitorsOrNothing(): Promise<readonly Monitor[]> {
  try {
    return await availableMonitors();
  } catch (error) {
    // Without the screens there is nothing to check against; leave him be
    // rather than guessing a spot that may not exist.
    console.warn('Wisp could not read the screens', error);
    return [];
  }
}

function overlapsAny(
  position: WindowPosition,
  sizePx: number,
  monitors: readonly Monitor[],
): boolean {
  return monitors.some(
    (monitor) =>
      visibleLength(position.x, sizePx, monitor.position.x, monitor.size.width) >= MIN_VISIBLE_PX &&
      visibleLength(position.y, sizePx, monitor.position.y, monitor.size.height) >= MIN_VISIBLE_PX,
  );
}

/** How much of a window edge falls inside a monitor edge. */
function visibleLength(start: number, length: number, edge: number, edgeLength: number): number {
  return Math.min(start + length, edge + edgeLength) - Math.max(start, edge);
}

/** Keep the window whole on the screen it is mostly on. */
function clampToScreen(
  position: WindowPosition,
  sizePx: number,
  monitors: readonly Monitor[],
): WindowPosition {
  if (monitors.length === 0) return position;

  const centre = { x: position.x + sizePx / 2, y: position.y + sizePx / 2 };
  const monitor =
    monitors.find((candidate) => inside(candidate, centre)) ??
    monitors.reduce((best, candidate) =>
      overlapArea(candidate, position, sizePx) > overlapArea(best, position, sizePx) ? candidate : best,
    );

  return {
    x: Math.round(clamp(position.x, monitor.position.x, right(monitor) - sizePx)),
    y: Math.round(clamp(position.y, monitor.position.y, bottom(monitor) - sizePx)),
  };
}

function inside(monitor: Monitor, point: WindowPosition): boolean {
  return (
    point.x >= monitor.position.x &&
    point.x < right(monitor) &&
    point.y >= monitor.position.y &&
    point.y < bottom(monitor)
  );
}

function overlapArea(monitor: Monitor, position: WindowPosition, sizePx: number): number {
  const width = visibleLength(position.x, sizePx, monitor.position.x, monitor.size.width);
  const height = visibleLength(position.y, sizePx, monitor.position.y, monitor.size.height);
  return Math.max(0, width) * Math.max(0, height);
}

const right = (monitor: Monitor): number => monitor.position.x + monitor.size.width;
const bottom = (monitor: Monitor): number => monitor.position.y + monitor.size.height;

/** The screen can be smaller than Wisp at a large scale factor; keep the near edge. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
