/**
 * How big Wisp is on screen.
 *
 * The window is square and the character fills it, so one number says it all.
 * The scale came down a step: what used to be Small (176) is now the largest,
 * because at 240 he was taking up more of the desktop than Page wanted. Medium
 * is the default, and the window is created at that size in
 * `src-tauri/tauri.conf.json` so the default needs no resize at launch. All
 * three still read: the face, the crest and the paws are clear at 120.
 */
export type WispSize = 'small' | 'medium' | 'large';

export interface SizeOption {
  readonly id: WispSize;
  readonly label: string;
  readonly px: number;
}

export const SIZE_OPTIONS: readonly SizeOption[] = [
  { id: 'small', label: 'Small', px: 120 },
  { id: 'medium', label: 'Medium', px: 148 },
  { id: 'large', label: 'Large', px: 176 },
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
