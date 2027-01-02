/**
 * Wisp's skins, built from packs: a body, a live face layer, and live effects.
 *
 * The face is always drawn in code, so it tracks, blinks and changes mood on
 * every pack; the body is either the built-in SVG or a pack image.
 */
import glassUrl from '../assets/skins/glass.png';
import { FACE_ZZZ, faceMarkup } from './face';
import { DEFAULT_PACK, isPackId, packFor, type PackId } from './pack';

export type SkinId = PackId;
export const SKIN_OPTIONS = [
  { id: 'glass' as const, label: 'Glass', description: 'The painted glass Wisp, with a live face on top.' },
];
export const DEFAULT_SKIN: SkinId = DEFAULT_PACK;
export const isSkinId = isPackId;

export function skinMarkup(skin: SkinId, className = '', decorative = false): string {
  const pack = packFor(skin);
  const classes = className ? `wisp ${className}` : 'wisp';
  const alt = decorative
    ? ' aria-hidden="true"'
    : ' role="img" aria-label="Wisp, a small glowing companion"';
  return `<div class="${classes} wisp--glass"${alt}>
    <img class="wisp__body-art" src="${glassUrl}" alt="" draggable="false" />
    ${GLASS_EFFECTS}
    <svg class="wisp__face-layer" viewBox="0 0 200 200" aria-hidden="true">${faceMarkup(pack.face)}${FACE_ZZZ}</svg>
  </div>`;
}

/**
 * Live effects over the painted body: the four drifting embers, placed where
 * the art's own embers sit so the painted ones become the still base the live
 * ones rise from.
 */
const GLASS_EFFECTS = `
<svg class="wisp__effects-layer" viewBox="0 0 200 200" aria-hidden="true">
  <g class="wisp__embers">
    <circle class="ember" cx="45.7" cy="37.1" r="2.4" />
    <circle class="ember" cx="182" cy="64.5" r="3" />
    <circle class="ember" cx="12.9" cy="128.9" r="2.2" />
    <circle class="ember" cx="185.5" cy="148.4" r="2.4" />
  </g>
</svg>`;
