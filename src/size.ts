/**
 * How big Wisp is on screen.
 *
 * The window is square and the character fills it, so one number says it all.
 * The scale has come down twice, each time by one place: 320/240/176 became
 * 176/148/120, and now what was Medium (148) is the largest, so the three are
 * 148, 120 and 92. Medium is the default, and the window is created at that size
 * in `src-tauri/tauri.conf.json` so the default needs no resize at launch. All
 * three still read: at 92 the crest, both eyes, the smile and the paws are all
 * still clear, which is what makes 92 the floor rather than a guess.
 */
export type WispSize = 'small' | 'medium' | 'large';

export interface SizeOption {
  readonly id: WispSize;
  readonly label: string;
  readonly px: number;
}

export const SIZE_OPTIONS: readonly SizeOption[] = [
  { id: 'small', label: 'Small', px: 92 },
  { id: 'medium', label: 'Medium', px: 120 },
  { id: 'large', label: 'Large', px: 148 },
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
