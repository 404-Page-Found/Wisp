/**
 * The seven Wisp colourways. Colours are sampled from the mascot art in
 * `assets/mascot/`, so the live character matches the source illustrations.
 */
export type ColourId = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink';

export interface Palette {
  /** Body, crest and paws. */
  readonly body: string;
  /** The four drifting embers. */
  readonly ember: string;
  /** Eye whites. */
  readonly sclera: string;
  /** Pupils and the smile. */
  readonly ink: string;
}

export interface Colourway {
  readonly id: ColourId;
  readonly label: string;
  readonly palette: Palette;
}

export const COLOURWAYS: readonly Colourway[] = [
  { id: 'red', label: 'Red', palette: { body: '#e8443c', ember: '#ffb3a6', sclera: '#fff6f2', ink: '#2a0e0a' } },
  { id: 'orange', label: 'Orange', palette: { body: '#f5842e', ember: '#ffcf9e', sclera: '#fff9f0', ink: '#3a1e08' } },
  { id: 'yellow', label: 'Yellow', palette: { body: '#f2c230', ember: '#b98a1e', sclera: '#fffdf2', ink: '#3a2e08' } },
  { id: 'green', label: 'Green', palette: { body: '#4fb86a', ember: '#bfebc9', sclera: '#f5fff7', ink: '#0f3018' } },
  { id: 'blue', label: 'Blue', palette: { body: '#4c8fe8', ember: '#bcd8fa', sclera: '#f5faff', ink: '#0e2440' } },
  { id: 'purple', label: 'Purple', palette: { body: '#9b6fe0', ember: '#ddccf7', sclera: '#fbf8ff', ink: '#26163f' } },
  { id: 'pink', label: 'Pink', palette: { body: '#f573a6', ember: '#ffc6db', sclera: '#fff6f9', ink: '#3a0f22' } },
];

export const DEFAULT_COLOUR: ColourId = 'red';

export function isColourId(value: unknown): value is ColourId {
  return typeof value === 'string' && COLOURWAYS.some((colourway) => colourway.id === value);
}

export function paletteFor(id: ColourId): Palette {
  const colourway = COLOURWAYS.find((candidate) => candidate.id === id) ?? COLOURWAYS[0];
  return colourway.palette;
}
