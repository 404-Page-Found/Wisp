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
    return `<img class="wisp wisp--glass${extra}" src="${glassUrl}" alt="${decorative ? '' : 'Wisp, a small glowing companion'}" draggable="false" />${GLASS_EYES}`;
  }
  return decorative ? decorativeCharacterSvg(className) : characterSvg(className);
}

/**
 * The eyes are drawn, not painted: the sprite has its eye sockets cleared so
 * these sit exactly where the art's were, and the same gaze, blink and mood
 * code drives them as the classic face.
 */
const GLASS_EYES = `
<svg class="wisp wisp__glass-eyes" viewBox="0 0 512 512" aria-hidden="true">
  <g class="wisp__eye wisp__eye--left">
    <ellipse class="wisp__sclera" cx="177" cy="310" rx="43" ry="56" />
    <g class="wisp__pupil">
      <ellipse class="wisp__iris" cx="185" cy="316" rx="24" ry="37" />
      <circle class="wisp__glint" cx="173" cy="291" r="9" />
      <circle class="wisp__glint wisp__glint--small" cx="197" cy="337" r="4" />
    </g>
    <path class="wisp__lid" d="M 137 305 Q 177 322 217 305" />
    <path class="wisp__drowsy-lid" d="M 137 314 Q 177 300 217 314" />
  </g>
  <g class="wisp__eye wisp__eye--right">
    <ellipse class="wisp__sclera" cx="340" cy="312" rx="39" ry="53" />
    <g class="wisp__pupil">
      <ellipse class="wisp__iris" cx="331" cy="317" rx="21" ry="36" />
      <circle class="wisp__glint" cx="321" cy="293" r="8" />
      <circle class="wisp__glint wisp__glint--small" cx="341" cy="337" r="4" />
    </g>
    <path class="wisp__lid" d="M 305 308 Q 340 324 375 308" />
    <path class="wisp__drowsy-lid" d="M 305 316 Q 340 303 375 316" />
  </g>
</svg>`;
