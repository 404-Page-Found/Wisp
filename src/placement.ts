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
 *
 * `sizePx` is the window's edge in logical pixels, the same unit the window is
 * created with; monitors report physical pixels, so the two are converted with
 * the window's scale factor before they are compared.
 */
export async function restorePlacement(
  position: WindowPosition | null,
  sizePx: number,
): Promise<void> {
  if (!position) return;
  const window = getCurrentWindow();
  const [monitors, scale] = await Promise.all([monitorsOrNothing(), window.scaleFactor()]);
  if (monitors.length === 0) return;
  const physical = sizePx * scale;
  if (!overlapsAny(position, physical, physical, monitors)) return;
  await window.setPosition(new PhysicalPosition(position.x, position.y));
}

/**
 * Resize the window around its middle, keeping the whole thing on the screen it
 * was on, and return where it ended up. Height defaults to the width, which is
 * the square he lives in; the first-run question asks for a wider window.
 */
export async function resizeKeepingCentre(
  widthPx: number,
  heightPx: number = widthPx,
): Promise<WindowPosition | null> {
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

  await window.setSize(new LogicalSize(widthPx, heightPx));

  // Without the screens there is nothing to clamp against, so he stays where
  // the window manager put him rather than at an unchecked position.
  if (monitors.length === 0) return null;

  const physicalWidth = widthPx * scale;
  const physicalHeight = heightPx * scale;
  const wanted = {
    x: Math.round(centre.x - physicalWidth / 2),
    y: Math.round(centre.y - physicalHeight / 2),
  };
  const placed = clampToScreen(wanted, physicalWidth, physicalHeight, monitors);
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
  width: number,
  height: number,
  monitors: readonly Monitor[],
): boolean {
  return monitors.some(
    (monitor) =>
      visibleLength(position.x, width, monitor.position.x, monitor.size.width) >= MIN_VISIBLE_PX &&
      visibleLength(position.y, height, monitor.position.y, monitor.size.height) >= MIN_VISIBLE_PX,
  );
}

/** How much of a window edge falls inside a monitor edge. */
function visibleLength(start: number, length: number, edge: number, edgeLength: number): number {
  return Math.min(start + length, edge + edgeLength) - Math.max(start, edge);
}

/** Keep the window whole on the screen it is mostly on. */
function clampToScreen(
  position: WindowPosition,
  width: number,
  height: number,
  monitors: readonly Monitor[],
): WindowPosition {
  if (monitors.length === 0) return position;

  // The screen with the most of the window on it, which for a window straddling
  // two displays is the one it mostly covers rather than the one holding its
  // centre.
  const monitor = monitors.reduce((best, candidate) =>
    overlapArea(candidate, position, width, height) > overlapArea(best, position, width, height)
      ? candidate
      : best,
  );

  return {
    x: Math.round(clamp(position.x, monitor.position.x, right(monitor) - width)),
    y: Math.round(clamp(position.y, monitor.position.y, bottom(monitor) - height)),
  };
}

function overlapArea(
  monitor: Monitor,
  position: WindowPosition,
  width: number,
  height: number,
): number {
  const visibleWidth = visibleLength(position.x, width, monitor.position.x, monitor.size.width);
  const visibleHeight = visibleLength(position.y, height, monitor.position.y, monitor.size.height);
  return Math.max(0, visibleWidth) * Math.max(0, visibleHeight);
}

const right = (monitor: Monitor): number => monitor.position.x + monitor.size.width;
const bottom = (monitor: Monitor): number => monitor.position.y + monitor.size.height;

/** The screen can be smaller than Wisp at a large scale factor; keep the near edge. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
