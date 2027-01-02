/**
 * Wisp's skins, built from packs: a body plus a live face layer on top.
 *
 * The face is always drawn in code, so it tracks, blinks and changes mood on
 * every pack; the body is either the built-in SVG or a pack image.
 */
import glassUrl from '../assets/skins/glass.png';
import { characterSvg, decorativeCharacterSvg } from './character';
import { FACE_ZZZ, faceMarkup } from './face';
import { DEFAULT_PACK, isPackId, packFor, type PackId } from './pack';

export type SkinId = PackId;
export const SKIN_OPTIONS = [
  { id: 'classic' as const, label: 'Classic', description: 'The drawn Wisp, with a face for every mood.' },
  { id: 'glass' as const, label: 'Glass', description: 'The painted glass look, with the same living face.' },
];
export const DEFAULT_SKIN: SkinId = DEFAULT_PACK;
export const isSkinId = isPackId;

export function skinMarkup(skin: SkinId, className = '', decorative = false): string {
  const pack = packFor(skin);
  if (pack.body === 'svg') {
    return decorative ? decorativeCharacterSvg(className) : characterSvg(className);
  }
  const classes = className ? `wisp ${className}` : 'wisp';
  const alt = decorative
    ? ' aria-hidden="true"'
    : ' role="img" aria-label="Wisp, a small glowing companion"';
  return `<div class="${classes} wisp--glass"${alt}>
    <img class="wisp__body-art" src="${glassUrl}" alt="" draggable="false" />
    <svg class="wisp__face-layer" viewBox="0 0 200 200" aria-hidden="true">${faceMarkup(pack.face)}${FACE_ZZZ}</svg>
  </div>`;
}
