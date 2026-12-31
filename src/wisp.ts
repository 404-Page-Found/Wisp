/**
 * The living part of Wisp: breathing, blinking, glancing around and the four
 * drifting embers. Everything here is code-driven, so the character changes
 * colour instantly and never has to reload an image.
 */
import { paletteFor, type ColourId } from './colours';

export interface WispOptions {
  /** When true, no timers start and the character stays still. */
  readonly reducedMotion: boolean;
}

export interface Wisp {
  setColour(colour: ColourId, celebrate?: boolean): void;
  /** Follow the system setting, including when it changes while running. */
  setReducedMotion(reduced: boolean): void;
  dispose(): void;
}

const BLINK_INTERVAL_MS: readonly [number, number] = [2400, 7200];
const BLINK_HOLD_MS = 95;
const DOUBLE_BLINK_GAP_MS = 110;
const GLANCE_INTERVAL_MS: readonly [number, number] = [5200, 11500];
const GLANCE_HOLD_MS: readonly [number, number] = [1400, 3600];

/** Where the pupils can drift to, in SVG units. Centre first, so it often rests. */
const GLANCES: readonly (readonly [number, number])[] = [
  [0, 0],
  [0, 0],
  [2.6, 0.4],
  [-2.6, 0.6],
  [0.8, -1.6],
  [0.6, 1.8],
];

export function createWisp(root: HTMLElement, options: WispOptions): Wisp {
  const holder = document.querySelector<HTMLElement>('.wisp-holder');
  const eyes = Array.from(document.querySelectorAll<SVGGElement>('.wisp__eye'));
  const pupils = Array.from(document.querySelectorAll<SVGGElement>('.wisp__pupil'));
  const embers = Array.from(document.querySelectorAll<SVGCircleElement>('.ember'));

  const timers = new Set<number>();
  let disposed = false;
  let reduced = options.reducedMotion;

  const wait = (callback: () => void, delay: number): void => {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      if (!disposed) callback();
    }, delay);
    timers.add(timer);
  };

  const between = ([min, max]: readonly [number, number]): number =>
    min + Math.random() * (max - min);

  if (!reduced) startLife();

  return { setColour, setReducedMotion, dispose };

  function setColour(colour: ColourId, celebrate = false): void {
    const palette = paletteFor(colour);
    root.style.setProperty('--wisp', palette.body);
    root.style.setProperty('--wisp-ember', palette.ember);
    root.style.setProperty('--wisp-sclera', palette.sclera);
    root.style.setProperty('--wisp-ink', palette.ink);

    if (!celebrate || options.reducedMotion || !holder) return;
    holder.classList.remove('is-cheering');
    // Reading offsetWidth restarts the animation when the colour is picked twice.
    void holder.offsetWidth;
    holder.classList.add('is-cheering');
    wait(() => holder.classList.remove('is-cheering'), 560);
  }

  function setReducedMotion(next: boolean): void {
    if (next === reduced) return;
    reduced = next;
    stopLife();
    if (!reduced) startLife();
  }

  function dispose(): void {
    disposed = true;
    stopLife();
  }

  function startLife(): void {
    scatterEmbers();
    scheduleBlink();
    scheduleGlance();
  }

  function stopLife(): void {
    timers.forEach((timer) => window.clearTimeout(timer));
    timers.clear();
    setBlinking(false);
    pupils.forEach((pupil) => {
      pupil.style.removeProperty('--look-x');
      pupil.style.removeProperty('--look-y');
    });
  }

  /** Give every ember its own rhythm so the drift never looks mechanical. */
  function scatterEmbers(): void {
    embers.forEach((ember, index) => {
      const duration = between([3600, 6200]);
      ember.style.setProperty('--ember-duration', `${duration.toFixed(0)}ms`);
      ember.style.setProperty('--ember-delay', `${(-duration * Math.random()).toFixed(0)}ms`);
      ember.style.setProperty('--ember-rise', `${between([9, 16]).toFixed(1)}px`);
      ember.style.setProperty('--ember-drift', `${between([-3, 3]).toFixed(1)}px`);
      ember.style.setProperty('--ember-peak', `${(0.75 + index * 0.07).toFixed(2)}`);
    });
  }

  function scheduleBlink(): void {
    if (reduced) return;
    wait(() => {
      const doubleBlink = Math.random() < 0.22;
      setBlinking(true);
      wait(() => {
        setBlinking(false);
        if (doubleBlink) {
          wait(() => {
            setBlinking(true);
            wait(() => setBlinking(false), BLINK_HOLD_MS);
          }, DOUBLE_BLINK_GAP_MS);
        }
      }, BLINK_HOLD_MS);
      scheduleBlink();
    }, between(BLINK_INTERVAL_MS));
  }

  function setBlinking(blinking: boolean): void {
    eyes.forEach((eye) => eye.classList.toggle('is-blinking', blinking));
  }

  function scheduleGlance(): void {
    if (reduced) return;
    wait(() => {
      const [x, y] = GLANCES[Math.floor(Math.random() * GLANCES.length)];
      pupils.forEach((pupil) => {
        pupil.style.setProperty('--look-x', `${x}px`);
        pupil.style.setProperty('--look-y', `${y}px`);
      });
      wait(() => {
        pupils.forEach((pupil) => {
          pupil.style.setProperty('--look-x', '0px');
          pupil.style.setProperty('--look-y', '0px');
        });
        scheduleGlance();
      }, between(GLANCE_HOLD_MS));
    }, between(GLANCE_INTERVAL_MS));
  }
}
