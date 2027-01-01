/**
 * The bubble Wisp speaks from.
 *
 * One element above the character, restyled in place: the three looks are the
 * same box with different paint, so switching style never moves him or reflows
 * the text. While a bubble is up the character shifts down a few pixels to make
 * room for it, and the window itself never changes size.
 *
 * Nothing here knows who is talking or why; `src/main.ts` decides when he has
 * something to say.
 */
export type BubbleStyle = 'cream' | 'comic' | 'dots';

export interface BubbleStyleOption {
  readonly id: BubbleStyle;
  readonly label: string;
  readonly description: string;
}

export const BUBBLE_STYLES: readonly BubbleStyleOption[] = [
  { id: 'cream', label: 'Soft cream', description: 'Warm paper with a small tail.' },
  { id: 'comic', label: 'Comic ink', description: 'Bold outline and a hard shadow.' },
  { id: 'dots', label: 'Thought dots', description: 'Round, with a trail of dots.' },
];

export const DEFAULT_BUBBLE: BubbleStyle = 'cream';

export function isBubbleStyle(value: unknown): value is BubbleStyle {
  return typeof value === 'string' && BUBBLE_STYLES.some((option) => option.id === value);
}

export interface Bubble {
  say(text: string): void;
  hide(): void;
  setStyle(style: BubbleStyle): void;
  dispose(): void;
}

/** Long enough to read a short line, capped so a long one never sits there. */
const MIN_VISIBLE_MS = 2800;
const PER_CHARACTER_MS = 55;
const MAX_VISIBLE_MS = 9000;

export function createBubble(root: HTMLElement, textEl: HTMLElement, style: BubbleStyle): Bubble {
  let timer: number | null = null;
  let current = style;
  paint();

  return { say, hide, setStyle, dispose };

  function paint(): void {
    root.classList.remove('bubble--cream', 'bubble--comic', 'bubble--dots');
    root.classList.add(`bubble--${current}`);
  }

  function setStyle(next: BubbleStyle): void {
    if (next === current) return;
    current = next;
    paint();
  }

  function say(text: string): void {
    const line = text.trim();
    if (line.length === 0) return;
    textEl.textContent = line;
    root.classList.add('is-showing');
    // The character moves down for as long as the bubble is up, and the stage
    // is what moves him, so a hop in progress is left alone.
    document.body.classList.add('has-bubble');
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(
      hide,
      Math.min(MAX_VISIBLE_MS, Math.max(MIN_VISIBLE_MS, line.length * PER_CHARACTER_MS)),
    );
  }

  function hide(): void {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    root.classList.remove('is-showing');
    document.body.classList.remove('has-bubble');
    textEl.textContent = '';
  }

  function dispose(): void {
    hide();
  }
}
