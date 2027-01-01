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
  /**
   * Show a line. Resolves when it comes down, or when another replaces it.
   *
   * `sticky` keeps the line up until he is clicked, with a five-minute cap: a
   * reminder is not a remark, and one that fades while Page is looking away is
   * not a reminder at all. Everything else comes down on the reading timer.
   */
  say(text: string, options?: SayOptions): Promise<void>;
  hide(): void;
  setStyle(style: BubbleStyle): void;
  dispose(): void;
}

export interface SayOptions {
  readonly sticky?: boolean;
}

/** Long enough to read a short line, capped so a long one never sits there. */
const MIN_VISIBLE_MS = 2800;
const PER_CHARACTER_MS = 55;
const MAX_VISIBLE_MS = 9000;

/** The longest a reminder stays up, however long Page takes to look up. */
const STICKY_CAP_MS = 300_000;

export function createBubble(root: HTMLElement, textEl: HTMLElement, style: BubbleStyle): Bubble {
  let timer: number | null = null;
  let current = style;
  /** Settles the line on screen, so the face it wore can come down with it. */
  let settle: (() => void) | null = null;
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

  function say(text: string, options: SayOptions = {}): Promise<void> {
    const line = text.trim();
    if (line.length === 0) return Promise.resolve();
    // A second line takes over from the first, and the first is told so rather
    // than left waiting for a face that has already changed.
    finishLine();
    textEl.textContent = line;
    root.classList.add('is-showing');
    // The character moves down for as long as the bubble is up, and the stage
    // is what moves him, so a hop in progress is left alone.
    document.body.classList.add('has-bubble');
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(
      hide,
      options.sticky === true
        ? STICKY_CAP_MS
        : Math.min(MAX_VISIBLE_MS, Math.max(MIN_VISIBLE_MS, line.length * PER_CHARACTER_MS)),
    );
    return new Promise<void>((resolve) => {
      settle = resolve;
    });
  }

  function hide(): void {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    root.classList.remove('is-showing');
    document.body.classList.remove('has-bubble');
    textEl.textContent = '';
    finishLine();
  }

  function finishLine(): void {
    const resolve = settle;
    settle = null;
    resolve?.();
  }

  function dispose(): void {
    hide();
  }
}
