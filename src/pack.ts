/**
 * Character packs: a body and the face that sits on it.
 *
 * A pack says how the body is drawn (the built-in SVG body or a painted image)
 * and where its face lives in the classic 200x200 character space. Everything
 * alive (gaze, blink, moods, mouths) comes from the face layer, so a new pack
 * is a body image plus a face spec, not new animation code.
 */
import type { FaceSpec } from './face';

export type PackId = 'classic' | 'glass';

export interface Pack {
  readonly id: PackId;
  readonly label: string;
  readonly description: string;
  /** 'svg' is the built-in drawn body; an image pack draws that image instead. */
  readonly body: 'svg' | 'image';
  readonly face: FaceSpec;
}

const CLASSIC_FACE: FaceSpec = {
  eyes: [
    {
      cx: 80.1, cy: 102.5, rx: 15.2, ry: 18,
      iris: { cx: 80.9, cy: 105, rx: 8.8, ry: 10.3 },
      glint: { cx: 75.6, cy: 96.9, r: 3.9 },
      smallGlint: { cx: 85.9, cy: 110.4, r: 1.6 },
    },
    {
      cx: 119.9, cy: 102.5, rx: 15.2, ry: 18,
      iris: { cx: 120.7, cy: 105, rx: 8.8, ry: 10.3 },
      glint: { cx: 115.4, cy: 96.9, r: 3.9 },
      smallGlint: { cx: 125.7, cy: 110.4, r: 1.6 },
    },
  ],
  mouth: { x: 100, y: 133, scale: 1 },
};

// Fitted to the glass render: eye sockets sit at (177,310) and (340,312) in the
// 512px art, mouth around (243,332), scaled into the 200-unit character box.
const GLASS_FACE: FaceSpec = {
  eyes: [
    {
      cx: 69.1, cy: 121.1, rx: 16.8, ry: 21.9,
      iris: { cx: 72.3, cy: 123.4, rx: 9.4, ry: 14.5 },
      glint: { cx: 67.6, cy: 113.7, r: 3.5 },
      smallGlint: { cx: 77, cy: 131.6, r: 1.6 },
    },
    {
      cx: 132.8, cy: 121.9, rx: 15.2, ry: 20.7,
      iris: { cx: 129.3, cy: 123.8, rx: 8.2, ry: 14.1 },
      glint: { cx: 125.4, cy: 114.5, r: 3.1 },
      smallGlint: { cx: 133.2, cy: 131.6, r: 1.6 },
    },
  ],
  mouth: { x: 101, y: 131, scale: 1.05 },
};

export const PACKS: readonly Pack[] = [
  { id: 'classic', label: 'Classic', description: 'The drawn Wisp, with a face for every mood.', body: 'svg', face: CLASSIC_FACE },
  { id: 'glass', label: 'Glass', description: 'The painted glass look, with the same living face.', body: 'image', face: GLASS_FACE },
];

export const DEFAULT_PACK: PackId = 'classic';

export function isPackId(value: unknown): value is PackId {
  return typeof value === 'string' && PACKS.some((pack) => pack.id === value);
}

export function packFor(id: PackId): Pack {
  return PACKS.find((pack) => pack.id === id) ?? PACKS[0];
}
