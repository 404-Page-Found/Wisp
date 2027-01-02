/**
 * The living face, drawn on top of whatever body a pack provides.
 *
 * One programmatic face for every pack: whites, pupils with glints, lids for
 * blinking and dozing, the mouths for each mood, and the drifting z's. All of
 * it is in the classic 200x200 character space, so the face tracks the cursor,
 * blinks and changes expression the same way whatever the body underneath is.
 */
export interface EyeSpec {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly iris: { readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number };
  readonly glint: { readonly cx: number; readonly cy: number; readonly r: number };
  readonly smallGlint: { readonly cx: number; readonly cy: number; readonly r: number };
}

export interface FaceSpec {
  readonly eyes: readonly [EyeSpec, EyeSpec];
  /** Where the mouth sits; the mouth shapes are drawn around this anchor. */
  readonly mouth: { readonly x: number; readonly y: number; readonly scale: number };
}

export function faceMarkup(face: FaceSpec): string {
  const [left, right] = face.eyes;
  const eye = (spec: EyeSpec, side: string): string => `
      <g class="wisp__eye wisp__eye--${side}">
        <ellipse class="wisp__sclera" cx="${spec.cx}" cy="${spec.cy}" rx="${spec.rx}" ry="${spec.ry}" />
        <g class="wisp__pupil">
          <ellipse class="wisp__iris" cx="${spec.iris.cx}" cy="${spec.iris.cy}" rx="${spec.iris.rx}" ry="${spec.iris.ry}" />
          <circle class="wisp__glint" cx="${spec.glint.cx}" cy="${spec.glint.cy}" r="${spec.glint.r}" />
          <circle class="wisp__glint wisp__glint--small" cx="${spec.smallGlint.cx}" cy="${spec.smallGlint.cy}" r="${spec.smallGlint.r}" />
        </g>
        <path class="wisp__lid" d="M ${spec.cx - spec.rx} ${spec.cy - spec.ry * 0.16} Q ${spec.cx} ${spec.cy + spec.ry * 0.24} ${spec.cx + spec.rx} ${spec.cy - spec.ry * 0.16}" />
        <path class="wisp__drowsy-lid" d="M ${spec.cx - spec.rx} ${spec.cy + spec.ry * 0.06} Q ${spec.cx} ${spec.cy - spec.ry * 0.22} ${spec.cx + spec.rx} ${spec.cy + spec.ry * 0.06}" />
      </g>`;
  const { x, y, scale } = face.mouth;
  const m = (dx: number, dy: number): string =>
    `M ${x + dx * scale} ${y + dy * scale}`;
  return `
    <g class="wisp__face">
      ${eye(left, 'left')}
      ${eye(right, 'right')}
      <g class="wisp__mouths">
        <path class="wisp__smile" d="${m(-8, 0)} Q ${x} ${y + 3.2 * scale} ${m(8, 0).slice(2)}" />
        <path class="wisp__grin" d="${m(-13, -3.6)} Q ${x} ${y + 11.5 * scale} ${m(13, -3.6).slice(2)}" />
        <path class="wisp__flat" d="${m(-7, 0.6)} L ${m(7, 0.6).slice(2)}" />
        <ellipse class="wisp__round" cx="${x}" cy="${y + 1.6 * scale}" rx="${4 * scale}" ry="${5 * scale}" />
      </g>
    </g>`;
}

/** The sleeping z's, part of the face layer because they belong to a mood. */
export const FACE_ZZZ = `
  <g class="wisp__zzz" aria-hidden="true">
    <text class="wisp__z" x="146" y="58">z</text>
    <text class="wisp__z wisp__z--small" x="157" y="42">z</text>
  </g>`;
