/**
 * How big Wisp is on screen.
 *
 * The window is square and the character fills it, so one number says it all.
 * Medium is the size Wisp has always been; the window is created at that size
 * in `src-tauri/tauri.conf.json` and every other size is applied on top.
 */
export type WispSize = 'small' | 'medium' | 'large';

export interface SizeOption {
  readonly id: WispSize;
  readonly label: string;
  readonly px: number;
}

export const SIZE_OPTIONS: readonly SizeOption[] = [
  { id: 'small', label: 'Small', px: 176 },
  { id: 'medium', label: 'Medium', px: 240 },
  { id: 'large', label: 'Large', px: 320 },
];

export const DEFAULT_SIZE: WispSize = 'medium';

export function isSize(value: unknown): value is WispSize {
  return typeof value === 'string' && SIZE_OPTIONS.some((option) => option.id === value);
}

/** The window's edge, in logical pixels. */
export function sizePx(size: WispSize): number {
  const option = SIZE_OPTIONS.find((entry) => entry.id === size);
  return (option ?? SIZE_OPTIONS[1]).px;
}
