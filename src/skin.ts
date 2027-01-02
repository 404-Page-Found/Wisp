/**
 * Wisp's skins: how the character itself is drawn.
 *
 * Classic is the programmatic SVG: every expression and ember moves. Glass is
 * the painted art from Page's image generator, shipped as a sprite; the wrapper
 * still hops, walks and leans, and expressions are carried by a small CSS shift
 * rather than a new face.
 */
import glassUrl from '../assets/skins/glass.png';
import { characterSvg, decorativeCharacterSvg } from './character';

export type SkinId = 'classic' | 'glass';

export interface SkinOption {
  readonly id: SkinId;
  readonly label: string;
  readonly description: string;
}

export const SKIN_OPTIONS: readonly SkinOption[] = [
  { id: 'classic', label: 'Classic', description: 'The drawn Wisp, with a face for every mood.' },
  { id: 'glass', label: 'Glass', description: 'The painted glass look. One face, every movement.' },
];

export const DEFAULT_SKIN: SkinId = 'classic';

export function isSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && SKIN_OPTIONS.some((option) => option.id === value);
}

export function skinMarkup(skin: SkinId, className = '', decorative = false): string {
  if (skin === 'glass') {
    const extra = className ? ` ${className}` : '';
    return `<img class="wisp wisp--glass${extra}" src="${glassUrl}" alt="${decorative ? '' : 'Wisp, a small glowing companion'}" draggable="false" />`;
  }
  return decorative ? decorativeCharacterSvg(className) : characterSvg(className);
}
