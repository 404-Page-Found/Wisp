/**
 * The character, as markup.
 *
 * One copy of the drawing, used by the pet itself, the first-run picker and the
 * settings preview, so all three show the same creature rather than three
 * lookalikes that can drift apart. Everything is styled from CSS custom
 * properties, so a copy can be any colour and any size.
 */
import { FACE_ZZZ, faceMarkup } from './face';
import { packFor } from './pack';

const INNER = `
  <g class="wisp__embers" aria-hidden="true">
    <circle class="ember" cx="62.3" cy="25.2" r="2.1" />
    <circle class="ember" cx="165.8" cy="45.7" r="3.7" />
    <circle class="ember" cx="33" cy="68.2" r="2.5" />
    <circle class="ember" cx="168.8" cy="101.4" r="2.1" />
  </g>
  <g class="wisp__sparks" aria-hidden="true">
    <circle class="spark" cx="62.3" cy="25.2" r="1.9" />
    <circle class="spark" cx="165.8" cy="45.7" r="2.6" />
    <circle class="spark" cx="33" cy="68.2" r="1.7" />
    <circle class="spark" cx="168.8" cy="101.4" r="2.2" />
  </g>
  <g class="wisp__character">
    <path
      class="wisp__crest"
      d="M 74 63 C 84 54 93 46 101.5 39.2 C 103 38 104.6 37.8 105 38.6 C 106.5 41.5 109.5 48 113.5 53.2 C 115.5 55.6 118.5 57 122 58.5 L 128 63 Z"
    />
    <circle class="wisp__paw" cx="43.6" cy="141.6" r="14.1" />
    <circle class="wisp__paw" cx="156.4" cy="141.6" r="14.1" />
    <circle class="wisp__orb" cx="99.9" cy="108.2" r="54.6" />
  </g>

`;

/**
 * The character's markup. `className` is added alongside `wisp`, for a copy that
 * needs its own size or placement. Copies other than the pet itself are
 * decorative, so they are hidden from assistive technology.
 */
export function characterSvg(className = ''): string {
  const classes = className ? `wisp ${className}` : 'wisp';
  return `<svg class="${classes}" viewBox="0 0 200 200" role="img" aria-label="Wisp, a small glowing companion">${INNER}${faceMarkup(packFor('classic').face)}${FACE_ZZZ}</svg>`;
}

/** The same drawing with no accessible name, for a copy that is only decoration. */
export function decorativeCharacterSvg(className = ''): string {
  return characterSvg(className).replace(
    ' role="img" aria-label="Wisp, a small glowing companion"',
    ' aria-hidden="true"',
  );
}
