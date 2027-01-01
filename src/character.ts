/**
 * The character, as markup.
 *
 * One copy of the drawing, used by the pet itself, the first-run picker and the
 * settings preview, so all three show the same creature rather than three
 * lookalikes that can drift apart. Everything is styled from CSS custom
 * properties, so a copy can be any colour and any size.
 */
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
    <g class="wisp__face">
      <g class="wisp__eye wisp__eye--left">
        <ellipse class="wisp__sclera" cx="80.1" cy="102.5" rx="15.2" ry="18" />
        <g class="wisp__pupil">
          <ellipse class="wisp__iris" cx="80.9" cy="105" rx="8.8" ry="10.3" />
          <circle class="wisp__glint" cx="75.6" cy="96.9" r="3.9" />
          <circle class="wisp__glint wisp__glint--small" cx="85.9" cy="110.4" r="1.6" />
        </g>
        <path class="wisp__lid" d="M 68 100.5 Q 80.1 107.5 92.2 100.5" />
        <path class="wisp__drowsy-lid" d="M 68 104 Q 80.1 99 92.2 104" />
      </g>
      <g class="wisp__eye wisp__eye--right">
        <ellipse class="wisp__sclera" cx="119.9" cy="102.5" rx="15.2" ry="18" />
        <g class="wisp__pupil">
          <ellipse class="wisp__iris" cx="120.7" cy="105" rx="8.8" ry="10.3" />
          <circle class="wisp__glint" cx="115.4" cy="96.9" r="3.9" />
          <circle class="wisp__glint wisp__glint--small" cx="125.7" cy="110.4" r="1.6" />
        </g>
        <path class="wisp__lid" d="M 107.6 100.5 Q 119.7 107.5 131.8 100.5" />
        <path class="wisp__drowsy-lid" d="M 107.8 104 Q 119.9 99 132 104" />
      </g>
      <g class="wisp__mouths">
        <path class="wisp__smile" d="M 92 133 Q 100 136.2 108 133" />
        <path class="wisp__grin" d="M 87 129.4 Q 100 144.5 113 129.4" />
        <path class="wisp__flat" d="M 93 133.6 L 107 133.6" />
        <ellipse class="wisp__round" cx="100" cy="134.6" rx="4" ry="5" />
      </g>
    </g>
  </g>
  <g class="wisp__zzz" aria-hidden="true">
    <text class="wisp__z" x="146" y="58">z</text>
    <text class="wisp__z wisp__z--small" x="157" y="42">z</text>
  </g>
`;

/**
 * The character's markup. `className` is added alongside `wisp`, for a copy that
 * needs its own size or placement. Copies other than the pet itself are
 * decorative, so they are hidden from assistive technology.
 */
export function characterSvg(className = ''): string {
  const classes = className ? `wisp ${className}` : 'wisp';
  return `<svg class="${classes}" viewBox="0 0 200 200" role="img" aria-label="Wisp, a small glowing companion">${INNER}</svg>`;
}

/** The same drawing with no accessible name, for a copy that is only decoration. */
export function decorativeCharacterSvg(className = ''): string {
  return characterSvg(className).replace(
    ' role="img" aria-label="Wisp, a small glowing companion"',
    ' aria-hidden="true"',
  );
}
