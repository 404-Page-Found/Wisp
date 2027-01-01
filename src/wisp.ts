/**
 * The living part of Wisp: breathing, blinking, the four drifting embers, and
 * the personality on top of them — little hops, short strolls, glances at the
 * cursor, a spin when poked, embers flaring when excited and a sleepy droop
 * when nobody has been around.
 *
 * Everything here is code-driven, so the character changes colour instantly and
 * never has to reload an image. Every movement stays inside the window: the
 * window itself never moves on its own, so he never ends up over Page's work.
 */
import { paletteFor, type ColourId } from './colours';
import { createGaze, type Gaze, type GazeReading } from './gaze';
import type { Personality } from './personality';

/**
 * The faces he can wear while he says something. The mouth, the eyes and the
 * crest carry it; nothing here changes how he moves.
 */
export type Expression = 'neutral' | 'happy' | 'curious' | 'surprised' | 'sleepy';

export interface WispOptions {
  /** When true, no timers start and the character stays still. */
  readonly reducedMotion: boolean;
  readonly personality: Personality;
}

export interface Wisp {
  setColour(colour: ColourId, celebrate?: boolean): void;
  /** Follow the system setting, including when it changes while running. */
  setReducedMotion(reduced: boolean): void;
  setPersonality(personality: Personality): void;
  /** A still left click on the character. */
  poke(): void;
  /** The app Page is working in changed, and he noticed. */
  reactToFocus(): void;
  /** The face that goes with a line. null returns him to his resting face. */
  setExpression(expression: Expression | null): void;
  /** Lean into a walk while his window is being moved along an edge. */
  startWalk(direction: 1 | -1): void;
  endWalk(): void;
  /** Squash against something he just walked into. */
  bumpEdge(direction: 1 | -1): void;
  /** True when he is free to start wandering, so the window may move too. */
  canWander(): boolean;
  /**
   * He is doing something for Page. The look changes so it is never ambiguous
   * that he is driving: the crest flattens and the embers come up bright.
   */
  setDriving(driving: boolean): void;
  dispose(): void;
}

const BLINK_INTERVAL_MS: readonly [number, number] = [2400, 7200];
const DROWSY_BLINK_INTERVAL_MS: readonly [number, number] = [5600, 11000];
const BLINK_HOLD_MS = 95;
const DOUBLE_BLINK_GAP_MS = 110;

const GLANCE_INTERVAL_MS: readonly [number, number] = [3600, 8600];
const CALM_GLANCE_INTERVAL_MS: readonly [number, number] = [9000, 20000];
const GLANCE_HOLD_MS: readonly [number, number] = [900, 2400];
const LOOK_AWAY_INTERVAL_MS: readonly [number, number] = [14000, 30000];
const LOOK_AWAY_HOLD_MS: readonly [number, number] = [1200, 2600];

const HOP_INTERVAL_MS: readonly [number, number] = [9000, 22000];
const HOP_MS = 640;
const STROLL_INTERVAL_MS: readonly [number, number] = [24000, 58000];
const STROLL_HOLD_MS: readonly [number, number] = [4000, 9000];
const STROLL_DISTANCE_PX: readonly [number, number] = [9, 18];
const STROLL_MS = 1150;
/** How far he may wander from the middle, in CSS pixels. */
const STROLL_LIMIT_PX = 18;

/**
 * Walking into the window's edge: how often, how far, and how long he leans
 * there. The window is his whole world, so the edge is the window's own side
 * rather than a screen edge, and he presses into it rather than moving it.
 */
const EDGE_INTERVAL_MS: readonly [number, number] = [38000, 82000];
const EDGE_PX = 10;
const EDGE_HOLD_MS = 760;

/** How long his eyes stay on a new app before drifting back. */
const FOCUS_LOOK_HOLD_MS = 1200;

/** How long the idle timers stand down while his window walks an edge. */
const WALK_HOLD_MS = 60_000;

const SPIN_MS = 760;
const EXCITED_MS = 1150;
const WAKING_MS = 520;

const GAZE_TICK_MS = 900;
/** Cursor stillness that reads as "nobody is here". */
const DROWSY_AFTER_MS = 5 * 60 * 1000;
const FOCUS_NEAR_PX = 70;
const FOCUS_RAMP_PX = 240;
const LOOK_X_MAX = 3.2;
const LOOK_Y_MAX = 2;

/** Where the pupils drift when there is no cursor to look at. Centre first. */
const GLANCES: readonly (readonly [number, number])[] = [
  [0, 0],
  [0, 0],
  [2.6, 0.4],
  [-2.6, 0.6],
  [0.8, -1.6],
  [0.6, 1.8],
];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export function createWisp(root: HTMLElement, options: WispOptions): Wisp {
  const motion = document.querySelector<HTMLElement>('.wisp-motion');
  const holder = document.querySelector<HTMLElement>('.wisp-holder');
  const eyes = Array.from(document.querySelectorAll<SVGGElement>('.wisp__eye'));
  const pupils = Array.from(document.querySelectorAll<SVGGElement>('.wisp__pupil'));
  const embers = Array.from(document.querySelectorAll<SVGCircleElement>('.ember'));

  const timers = new Set<number>();
  /** The movements we started, so stopping him does not cancel CSS transitions. */
  const movements = new Set<Animation>();
  let disposed = false;
  let reduced = options.reducedMotion;
  let personality = options.personality;
  let drowsy = false;
  let lookingAway = false;
  let stroll = 0;
  let busyUntil = 0;
  let flareTimer: number | null = null;
  /** Last time Page touched the wisp itself, so a poke counts as company. */
  let lastContactAt = 0;
  let gaze: Gaze | null = null;

  if (!reduced) startLife();

  return {
    setDriving,
    setColour,
    setReducedMotion,
    setPersonality,
    poke,
    reactToFocus,
    setExpression,
    startWalk,
    endWalk,
    bumpEdge,
    canWander,
    dispose,
  };

  function setColour(colour: ColourId, celebrate = false): void {
    const palette = paletteFor(colour);
    root.style.setProperty('--wisp', palette.body);
    root.style.setProperty('--wisp-ember', palette.ember);
    root.style.setProperty('--wisp-sclera', palette.sclera);
    root.style.setProperty('--wisp-ink', palette.ink);
    lastContactAt = Date.now();

    if (!celebrate || reduced) return;
    cheer();
    flare();
  }

  function setReducedMotion(next: boolean): void {
    if (next === reduced) return;
    reduced = next;
    stopLife();
    if (!reduced) startLife();
  }

  function setPersonality(next: Personality): void {
    if (next === personality) return;
    personality = next;
    lastContactAt = Date.now();
    // Calm means still: whatever he was in the middle of stops where it is.
    if (personality === 'calm') settle();
  }

  function poke(): void {
    lastContactAt = Date.now();
    setDrowsy(false);
    if (reduced) return;
    if (personality === 'calm') {
      nudge();
      return;
    }
    spin();
    flare();
  }

  function dispose(): void {
    disposed = true;
    stopLife();
  }

  function startLife(): void {
    scatterEmbers();
    scheduleBlink();
    scheduleGlance();
    scheduleHop();
    scheduleStroll();
    scheduleEdgeWalk();
    scheduleLookAway();
    gaze = createGaze();
    watchGaze();
  }

  function stopLife(): void {
    timers.forEach((timer) => window.clearTimeout(timer));
    timers.clear();
    cancelMotion();
    flareTimer = null;
    gaze?.dispose();
    gaze = null;
    setBlinking(false);
    centreLook();
    drowsy = false;
    lookingAway = false;
    stroll = 0;
    busyUntil = 0;
    if (motion) motion.style.removeProperty('transform');
    holder?.classList.remove('is-excited', 'is-drowsy', 'is-waking', 'is-cheering');
  }

  function wait(callback: () => void, delay: number): number {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      if (!disposed) callback();
    }, delay);
    timers.add(timer);
    return timer;
  }

  function between([min, max]: readonly [number, number]): number {
    return min + Math.random() * (max - min);
  }

  /** Stop a movement part-way through, so none outlives the state that began it. */
  function cancelMotion(): void {
    movements.forEach((animation) => animation.cancel());
    movements.clear();
  }

  function startMovement(
    element: HTMLElement,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ): void {
    const animation = element.animate(keyframes, options);
    movements.add(animation);
    const forget = (): void => {
      movements.delete(animation);
    };
    animation.finished.then(forget, forget);
  }

  /** True when he is free to start something new. */
  function restless(): boolean {
    return !reduced && personality === 'lively' && !drowsy && Date.now() >= busyUntil;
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

  function cheer(): void {
    if (!holder) return;
    holder.classList.remove('is-cheering');
    // Reading offsetWidth restarts the animation when the colour is picked twice.
    void holder.offsetWidth;
    holder.classList.add('is-cheering');
    wait(() => holder.classList.remove('is-cheering'), 560);
  }

  /** Embers brighten and throw a few sparks, and the glow behind him comes up. */
  function flare(): void {
    if (!holder || reduced) return;
    // A second flare replaces the first, rather than the first one's cleanup
    // cutting the second one short.
    if (flareTimer !== null) window.clearTimeout(flareTimer);
    holder.classList.remove('is-excited');
    void holder.offsetWidth;
    holder.classList.add('is-excited');
    flareTimer = wait(() => {
      flareTimer = null;
      holder?.classList.remove('is-excited');
    }, EXCITED_MS);
  }

  function blinkOnce(): void {
    const doubleBlink = Math.random() < (drowsy ? 0.1 : 0.22);
    const hold = drowsy ? BLINK_HOLD_MS * 2 : BLINK_HOLD_MS;
    setBlinking(true);
    wait(() => {
      setBlinking(false);
      if (!doubleBlink) return;
      wait(() => {
        setBlinking(true);
        wait(() => setBlinking(false), hold);
      }, DOUBLE_BLINK_GAP_MS);
    }, hold);
  }

  function scheduleBlink(): void {
    if (reduced) return;
    wait(() => {
      blinkOnce();
      scheduleBlink();
    }, between(drowsy ? DROWSY_BLINK_INTERVAL_MS : BLINK_INTERVAL_MS));
  }

  function setBlinking(blinking: boolean): void {
    eyes.forEach((eye) => eye.classList.toggle('is-blinking', blinking));
  }

  function setLook(x: number, y: number): void {
    pupils.forEach((pupil) => {
      pupil.style.setProperty('--look-x', `${x.toFixed(2)}px`);
      pupil.style.setProperty('--look-y', `${y.toFixed(2)}px`);
    });
  }

  function centreLook(): void {
    setLook(0, 0);
  }

  function lookRandom(): void {
    const [x, y] = GLANCES[Math.floor(Math.random() * GLANCES.length)];
    setLook(x, y);
  }

  /**
   * Pupils towards the cursor. Something sitting right on his face is too close
   * to focus on, so the drift fades out inside a small radius.
   */
  function lookAt(reading: GazeReading): void {
    const focus = clamp((reading.distance - FOCUS_NEAR_PX) / FOCUS_RAMP_PX, 0, 1);
    setLook(reading.x * LOOK_X_MAX * focus, reading.y * LOOK_Y_MAX * focus);
  }

  function scheduleGlance(): void {
    if (reduced) return;
    wait(() => {
      glanceOnce();
      scheduleGlance();
    }, between(personality === 'calm' ? CALM_GLANCE_INTERVAL_MS : GLANCE_INTERVAL_MS));
  }

  function glanceOnce(): void {
    if (drowsy || lookingAway) return;
    const reading = gaze?.current() ?? null;
    // With a cursor to watch, the look is already following it; otherwise he
    // looks at something for a moment and drifts back to the middle.
    if (personality === 'lively' && reading) {
      lookAt(reading);
      return;
    }
    lookRandom();
    wait(() => {
      if (!drowsy && !lookingAway && (personality === 'calm' || !gaze?.current())) centreLook();
    }, between(GLANCE_HOLD_MS));
  }

  /** Now and then he looks at something else, then back at the cursor. */
  function scheduleLookAway(): void {
    if (reduced) return;
    wait(() => {
      if (restless() && gaze?.current()) {
        lookingAway = true;
        lookRandom();
        wait(() => {
          lookingAway = false;
          const reading = gaze?.current();
          if (reading && !drowsy && personality === 'lively') lookAt(reading);
        }, between(LOOK_AWAY_HOLD_MS));
      }
      scheduleLookAway();
    }, between(LOOK_AWAY_INTERVAL_MS));
  }

  function hop(): void {
    if (!motion) return;
    cancelMotion();
    busyUntil = Date.now() + HOP_MS + 120;
    startMovement(
      motion,
      [
        { transform: 'translateY(0)', offset: 0, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        { transform: 'translateY(-11px)', offset: 0.42 },
        { transform: 'translateY(0)', offset: 0.74, easing: 'cubic-bezier(0.5, 0, 0.8, 0.6)' },
        { transform: 'translateY(-4px)', offset: 0.87 },
        { transform: 'translateY(0)', offset: 1 },
      ],
      { duration: HOP_MS, easing: 'linear' },
    );
  }

  function scheduleHop(): void {
    if (reduced) return;
    wait(() => {
      if (restless() && stroll === 0) hop();
      scheduleHop();
    }, between(HOP_INTERVAL_MS));
  }

  function walkTo(target: number): void {
    if (!motion) return;
    stroll = target;
    busyUntil = Date.now() + STROLL_MS + 120;
    // A little lean in the direction he is walking, so it reads as a stroll.
    motion.style.transform = `translateX(${target.toFixed(1)}px) rotate(${(target * 0.06).toFixed(2)}deg)`;
  }

  function scheduleStroll(): void {
    if (reduced) return;
    wait(() => {
      if (restless()) strollOnce();
      scheduleStroll();
    }, between(STROLL_INTERVAL_MS));
  }

  function strollOnce(): void {
    const step = between(STROLL_DISTANCE_PX) * (Math.random() < 0.5 ? -1 : 1);
    walkTo(clamp(stroll + step, -STROLL_LIMIT_PX, STROLL_LIMIT_PX));
    wait(() => {
      if (restless()) walkTo(0);
    }, between(STROLL_HOLD_MS));
  }

  /**
   * The app Page is working in changed. He hops, swings his eyes over and lets
   * the embers flare, which is the same shape as the poke but quieter, because
   * switching apps happens far more often than a poke does. Calm gets the glance
   * and nothing else.
   */
  function reactToFocus(): void {
    lastContactAt = Date.now();
    setDrowsy(false);
    if (reduced) return;
    if (personality === 'calm') {
      lookAside();
      return;
    }
    // Never in the middle of something else: a stroll or a spin is already a
    // reaction, and stacking two reads as a glitch rather than as attention.
    if (!restless()) return;
    hop();
    flare();
    lookAside();
  }

  /** Eyes swing to one side, then back to whatever they were watching. */
  function lookAside(): void {
    const x = Math.random() < 0.5 ? -LOOK_X_MAX : LOOK_X_MAX;
    setLook(x, -0.8);
    wait(() => {
      if (!drowsy) centreLook();
    }, FOCUS_LOOK_HOLD_MS);
  }

  function setExpression(expression: Expression | null): void {
    if (!holder) return;
    // Neutral is the face he already has, so it is the absence of an expression
    // rather than a sixth set of rules.
    if (expression === null || expression === 'neutral') {
      delete holder.dataset.expression;
      return;
    }
    holder.dataset.expression = expression;
  }

  /**
   * He is being carried along an edge: lean into it, bob at walking pace, and
   * keep the idle timers out of the way until it is over.
   */
  function startWalk(direction: 1 | -1): void {
    if (!motion || reduced) return;
    cancelMotion();
    busyUntil = Date.now() + WALK_HOLD_MS;
    motion.style.transform = `translateX(${(direction * 5).toFixed(1)}px) rotate(${(direction * 2.4).toFixed(2)}deg)`;
    holder?.classList.add('is-walking');
  }

  function endWalk(): void {
    busyUntil = 0;
    holder?.classList.remove('is-walking');
    if (motion) motion.style.removeProperty('transform');
  }

  function bumpEdge(direction: 1 | -1): void {
    bump(direction);
  }

  function setDriving(driving: boolean): void {
    holder?.classList.toggle('is-driving', driving);
  }

  function canWander(): boolean {
    return restless();
  }

  function scheduleEdgeWalk(): void {
    if (reduced) return;
    wait(() => {
      if (restless() && stroll === 0) edgeWalk();
      scheduleEdgeWalk();
    }, between(EDGE_INTERVAL_MS));
  }

  /** Walk until he is pressed against the window's edge, then wander back. */
  function edgeWalk(): void {
    const direction = Math.random() < 0.5 ? -1 : 1;
    walkTo(direction * EDGE_PX);
    wait(() => {
      bump(direction);
      wait(() => {
        if (restless()) walkTo(0);
      }, EDGE_HOLD_MS);
    }, STROLL_MS + 60);
  }

  /**
   * Squash against the edge he walked into, and spring back. The flattening is
   * anchored on the pressed side, so he leans on the glass instead of shrinking
   * away from it.
   */
  function bump(direction: number): void {
    if (!holder) return;
    const origin = direction < 0 ? '100% 50%' : '0% 50%';
    startMovement(
      holder,
      [
        { transform: 'scale(1, 1)', transformOrigin: origin },
        { transform: 'scale(0.9, 1.07)', transformOrigin: origin, offset: 0.35 },
        { transform: 'scale(1.04, 0.96)', transformOrigin: origin, offset: 0.7 },
        { transform: 'scale(1, 1)', transformOrigin: origin },
      ],
      { duration: 440, easing: 'ease-out' },
    );
  }

  function spin(): void {
    if (!holder) return;
    cancelMotion();
    busyUntil = Date.now() + SPIN_MS + 80;
    startMovement(
      holder,
      [
        { transform: 'rotate(0deg) scale(1)' },
        { transform: 'rotate(160deg) scale(1.05)' },
        { transform: 'rotate(305deg) scale(0.98)' },
        { transform: 'rotate(360deg) scale(1)' },
      ],
      { duration: SPIN_MS, easing: 'ease-in-out' },
    );
  }

  /** The Calm answer to a poke: a small squash instead of a spin. */
  function nudge(): void {
    if (!holder) return;
    cancelMotion();
    startMovement(
      holder,
      [
        { transform: 'scale(1, 1)' },
        { transform: 'scale(1.035, 0.965)' },
        { transform: 'scale(0.99, 1.01)' },
        { transform: 'scale(1, 1)' },
      ],
      { duration: 340, easing: 'ease-out' },
    );
    blinkOnce();
  }

  function settle(): void {
    cancelMotion();
    lookingAway = false;
    walkTo(0);
    centreLook();
  }

  function setDrowsy(next: boolean): void {
    if (next === drowsy) return;
    drowsy = next;
    if (!holder) return;
    holder.classList.toggle('is-drowsy', drowsy);
    holder.classList.remove('is-waking');
    if (drowsy) {
      settle();
      return;
    }
    // Calm wakes without the stretch: the droop lifts, nothing else moves.
    if (reduced || personality === 'calm') return;
    void holder.offsetWidth;
    holder.classList.add('is-waking');
    wait(() => holder.classList.remove('is-waking'), WAKING_MS);
  }

  /**
   * One tick of attention: a cursor that has not moved for a while means nobody
   * is here, so he droops; any movement brings him back. While he is awake he
   * keeps an eye on it.
   */
  function watchGaze(): void {
    if (reduced) return;
    wait(() => {
      const reading = gaze?.current() ?? null;
      if (reading) {
        const stillFor = Date.now() - Math.max(reading.lastMoveAt, lastContactAt);
        if (!drowsy && stillFor > DROWSY_AFTER_MS) setDrowsy(true);
        else if (drowsy && stillFor < GAZE_TICK_MS * 2) setDrowsy(false);
        if (!drowsy && personality === 'lively' && !lookingAway) lookAt(reading);
      }
      watchGaze();
    }, GAZE_TICK_MS);
  }
}
