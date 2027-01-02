import './character.css';
import './bubble.css';
import './styles.css';

import { invoke, isTauri } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ACTION_ITEMS, mayDo, performAction, recordAction } from './actions';
import { runAgentTask } from './agent';
import { createBubble } from './bubble';
import { characterSvg } from './character';
import { cancelEdgeWalk, walkAcross, walkAlongEdge } from './edges';
import { watchActiveApp } from './focus';
import {
  appLabel,
  loadObservations,
  readTitle,
  recordApp,
  summarise,
  type Learned,
} from './memory';
import { createWispMenu, type WispMenu } from './menu';
import { createPicker } from './picker';
import { restorePlacement, resizeKeepingCentre, trackPlacement } from './placement';
import { loadSettings, saveSettings, type Settings } from './settings';
import { DEFAULT_SIZE, sizePx } from './size';
import { setStartsAtLogin, startsAtLogin } from './startup';
import {
  STALE_MS,
  TIMER_LINE,
  WATCH_INTERVAL_MS,
  dueNow,
  loadTasks,
  lookAt,
  newHeld,
  saveTasks,
  withHeld,
  type TaskStore,
  type Watch,
} from './tasks';
import { createTheme } from './theme';
import type { ColourId } from './colours';
import type { Personality } from './personality';
import type { WispSize } from './size';
import { createWisp, type Expression } from './wisp';

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');

/** How far a press has to travel before it is a drag rather than a poke. */
const DRAG_THRESHOLD_PX = 4;

/** The room the first-run question needs. His own square is 240. */
const PICKER_WIDTH = 420;
const PICKER_HEIGHT = 360;

/** Long enough that the window is settled before he says anything. */
const GREETING_DELAY_MS = 1500;

/** A line he might say when poked, with the face that says it. */
const POKE_LINES: readonly { readonly text: string; readonly expression: Expression }[] = [
  { text: 'Hey.', expression: 'happy' },
  { text: 'That tickles.', expression: 'happy' },
  { text: 'Still here.', expression: 'curious' },
  { text: 'Oh, hello.', expression: 'surprised' },
];

/** Within this, he was just here, so opening again is not worth a hello. */
const RECENT_MS = 10 * 60 * 1000;

/** How long to wait before trying his menu again after it failed to build. */
const MENU_RETRY_MS = 4000;

/** How often he takes a walk along the edge of the screen he is sitting on. */
const EDGE_WALK_DELAY_MS: readonly [number, number] = [90_000, 200_000];

/** How often he strolls somewhere else on the desktop. */
const WANDER_DELAY_MS: readonly [number, number] = [55_000, 120_000];

/** How the pet and the settings window tell each other about a change. */
const SETTINGS_EVENT = 'wisp:settings';

/** How the two windows tell each other that what he is holding has changed. */
const TASKS_EVENT = 'wisp:tasks';

/** How the settings window asks him to say something, since the voice is his. */
const SAY_EVENT = 'wisp:say';

/**
 * The hidden diagnostic in the settings window: it asks for one action to be
 * run, through the same path a request will take, so the switches, the asking
 * and the record all apply. Not a feature; there is no user-facing way to fire
 * an action any more, because the model is the one that will ask.
 */
const TRY_EVENT = 'wisp:try-action';

/** And how the result of that diagnostic comes back to be shown there. */
const RESULT_EVENT = 'wisp:action-result';

/** How long he waits to be clicked before an asked-first action lapses. */
const CONSENT_MS = 20_000;

void boot().catch((error: unknown) => {
  // Never leave an invisible always-on-top window behind: show the wisp in the
  // default colour even if something went wrong while starting up.
  console.error('Wisp could not start', error);
  document.body.classList.add('is-ready');
});

async function boot(): Promise<void> {
  const holder = document.getElementById('wisp-holder');
  // The drawing is injected rather than written into the page, so the pet, the
  // picker and the settings preview are one character rather than three copies.
  holder?.insertAdjacentHTML('beforeend', characterSvg());

  let settings: Settings = await loadSettings();
  const theme = createTheme(settings.theme);

  /**
   * The pending "may I?" question. Declared before anything can ask one: the
   * diagnostic listener is registered during startup, and a request that
   * arrived before this line ran used to hit the temporal dead zone and come
   * back as "Cannot access 'J' before initialization".
   */
  let consent: ((yes: boolean) => void) | null = null;

  const bubbleRoot = must('bubble');
  const bubbleText = must('bubble-text');
  const bubbleInput = must('bubble-input') as HTMLInputElement;
  const bubble = createBubble(bubbleRoot, bubbleText, settings.bubble);

  // The request entry: clicking him opens a line inside his bubble, and what
  // Page types there is the request. A click on him while he is working stops.
  let asking = false;
  let taskRunning = false;
  let taskStop = false;

  function openAsk(): void {
    if (asking) return;
    asking = true;
    bubble.hide();
    bubbleRoot.classList.add('is-showing', 'has-input');
    document.body.classList.add('has-bubble');
    bubbleText.textContent = 'What do you want me to do?';
    bubbleInput.value = '';
    bubbleInput.hidden = false;
    if (isTauri()) void resizeKeepingCentre(340, sizePx(settings.size) + 40);
    window.setTimeout(() => bubbleInput.focus(), 30);
  }

  function closeAsk(): void {
    if (!asking) return;
    asking = false;
    bubbleInput.hidden = true;
    bubbleInput.value = '';
    bubbleRoot.classList.remove('has-input');
    bubble.hide();
    if (isTauri()) void resizeKeepingCentre(sizePx(settings.size));
  }

  async function submitAsk(): Promise<void> {
    const text = bubbleInput.value.trim();
    closeAsk();
    if (text.length === 0) return;
    await runTask(text);
  }

  async function runTask(request: string): Promise<void> {
    if (!mayDo(settings)) {
      void speak('That one is switched off in my settings.', 'sleepy');
      return;
    }
    if (settings.aiModel.trim().length === 0 || settings.aiKey.trim().length === 0) {
      void speak('I need a model and a key in my settings first.', 'sleepy');
      return;
    }
    if (taskRunning) {
      void speak('I am already doing something.', 'sleepy');
      return;
    }
    taskRunning = true;
    taskStop = false;
    wisp.setDriving(true);
    void speak('On it.', 'curious');
    await recordAction('task', `asked: ${request}`);
    try {
      const summary = await runAgentTask(
        request,
        {
          provider: settings.aiProvider,
          baseUrl: settings.aiBaseUrl,
          model: settings.aiModel,
          key: settings.aiKey,
        },
        {
          speak: (text, expression) => speak(text, (expression as Expression | undefined) ?? 'happy'),
          record: (action, detail) => recordAction(action, detail),
          stopped: () => taskStop,
          ask: (what) => askFirst(what),
        },
      );
      if (summary.length > 0 && !taskStop) void speak(summary, 'happy');
    } catch (error) {
      void speak(`Something went wrong. ${describe(error)}`, 'sleepy');
    } finally {
      taskRunning = false;
      wisp.setDriving(false);
    }
  }

  bubbleInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void submitAsk();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeAsk();
    }
  });

  const wisp = createWisp(document.documentElement, {
    reducedMotion: motionPreference.matches,
    personality: settings.personality,
  });

  // Before the question, so the cards are drawn in the colour Page already has.
  wisp.setColour(settings.colour);

  /**
   * Say something with a face to go with it. The face comes down with the line,
   * and a line that replaces another leaves the newer face alone.
   *
   * Declared up here because the menu's failure path needs it: a menu that will
   * not build has to be able to say so out loud.
   */
  let speech = 0;
  async function speak(
    text: string,
    expression: Expression = 'happy',
    options: { sticky?: boolean } = {},
  ): Promise<void> {
    const token = ++speech;
    wisp.setExpression(expression);
    await bubble.say(text, options);
    if (token === speech) wisp.setExpression(null);
  }

  // Everything about where he sits happens before the first frame shows, so he
  // never appears in the middle of the screen and then jumps to his spot. The
  // resize centres the window, so the saved spot is restored afterwards rather
  // than taken from the resize.
  if (!settings.pickerSeen) {
    const personality = await askPersonality();
    settings = { ...settings, personality, pickerSeen: true };
    wisp.setPersonality(personality);
    await save(settings);
  }
  if (isTauri()) await placeWindow();

  document.body.classList.add('is-ready');

  // His menu comes before anything optional, and the right-click handler is
  // attached before the menu exists. It used to be built at the end of this
  // function, so one throw in any of the steps in between left the menu null and
  // a right-click fell through to the webview's own menu (Back, Refresh, Save
  // as). Nothing below can take it down now.
  let menu: WispMenu | null = null;
  let menuFailure: unknown = null;
  let menuFailureSaid = false;
  let menuAttemptedAt = 0;

  document.addEventListener('contextmenu', (event) => {
    // In a plain browser there is no native menu to show, so leave the page's.
    if (!isTauri()) return;
    // The webview's menu is never what Page wants on the pet, so it is stopped
    // whether or not his own menu came up.
    event.preventDefault();
    void openMenu();
  });

  if (!(await buildMenu())) {
    window.setTimeout(() => {
      if (menuFailure !== null && !menuFailureSaid) {
        menuFailureSaid = true;
        void speak(`My menu did not open. ${describe(menuFailure)}`, 'sleepy');
      }
    }, GREETING_DELAY_MS);
  }

  // Read before the recorder starts, so "Back to Code." means the app he saw
  // last time rather than the one he is about to see now.
  try {
    const opening = await openingLine();
    if (opening) {
      window.setTimeout(() => void speak(opening.text, opening.expression), GREETING_DELAY_MS);
    }
  } catch (error) {
    // He still says hello; the record is a nicety, the greeting is not.
    console.error('Wisp could not work out what to say', error);
    window.setTimeout(() => void speak(greeting(), 'happy'), GREETING_DELAY_MS);
  }

  motionPreference.addEventListener('change', (event) => wisp.setReducedMotion(event.matches));

  // Dragging is done here rather than with `data-tauri-drag-region`, because a
  // drag region moves the window on mousedown and swallows the click that a poke
  // needs. A press that travels is a drag; a press that stays put is a poke.
  let pressed: { x: number; y: number } | null = null;
  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    // A press means Page wants him where he is, so any walk in progress stops.
    cancelEdgeWalk();
    pressed = { x: event.clientX, y: event.clientY };
  });
  document.addEventListener('pointermove', (event) => {
    if (!pressed) return;
    if (event.buttons === 0) {
      pressed = null;
      return;
    }
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) <= DRAG_THRESHOLD_PX) return;
    pressed = null;
    if (isTauri()) void getCurrentWindow().startDragging();
  });
  document.addEventListener('pointerup', (event) => {
    if (!pressed || event.button !== 0) return;
    pressed = null;
    // Typing inside the bubble is not a click on him.
    if (event.target === bubbleInput) return;
    // A click while he is asking is the yes, and does not also poke him.
    if (consent !== null) {
      consent(true);
      bubble.hide();
      return;
    }
    // A click on him while he is working is the stop.
    if (taskRunning) {
      taskStop = true;
      bubble.hide();
      return;
    }
    if (asking) {
      bubbleInput.focus();
      return;
    }
    // A click on him is also how a reminder is put away: the bubble waits for
    // Page, and this is him saying he has read it.
    bubble.hide();
    // Clicking him with the switch on is how a request is made. Otherwise the
    // click is just a poke.
    if (mayDo(settings) && isTauri()) {
      openAsk();
      wisp.poke();
      return;
    }
    wisp.poke();
    if (Math.random() < 0.3) {
      const line = POKE_LINES[Math.floor(Math.random() * POKE_LINES.length)];
      void speak(line.text, line.expression);
    }
  });
  document.addEventListener('pointercancel', () => {
    pressed = null;
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (consent !== null) {
      consent(false);
      bubble.hide();
      return;
    }
    if (asking) {
      closeAsk();
      return;
    }
    if (taskRunning) {
      taskStop = true;
      bubble.hide();
    }
  });

  document.addEventListener('dragstart', (event) => event.preventDefault());
  document.addEventListener('selectstart', (event) => event.preventDefault());

  // Remember the spot after every drag, so the next launch starts there.
  if (isTauri()) {
    try {
      await trackPlacement((position) => void save({ ...settings, position }));
    } catch (error) {
      console.error('Wisp could not watch where he is', error);
    }
  }

  // The app Page is working in, which is the app only: no titles, no file names.
  // Where it cannot be read, nothing happens at all.
  let focus: { dispose(): void } | null = null;
  try {
    focus = watchActiveApp((app) => {
      void rememberApp(app);
      wisp.reactToFocus();
    });
    window.addEventListener('pagehide', () => focus?.dispose(), { once: true });
  } catch (error) {
    console.error('Wisp could not watch the app you are in', error);
  }

  if (isTauri()) {
    try {
      await listen<Settings>(SETTINGS_EVENT, (event) => void applyIncoming(event.payload));
      await listen<string>(SAY_EVENT, (event) => void speak(event.payload, 'happy'));
      await listen<{ id: string; target?: string }>(TRY_EVENT, (event) =>
        void runAction(event.payload.id, event.payload.target),
      );
      await listen('wisp:stop', () => {
        taskStop = true;
      });
    } catch (error) {
      console.error('Wisp could not listen for a change from the settings window', error);
    }
  }

  scheduleEdgeWalk();
  scheduleWander();

  /**
   * The small things he is holding: reminders, timers, and whatever he is
   * watching. The settings window writes the same list, so it announces its
   * changes and this side adopts them rather than keeping a copy that drifts.
   */
  let tasks: TaskStore = await loadTasks();

  if (isTauri()) {
    await listen<TaskStore>(TASKS_EVENT, (event) => {
      tasks = event.payload;
    });
  }

  // One loop for everything that is due, rather than a timer per reminder: it
  // cannot drift, and it still lands correctly after the machine sleeps through
  // the moment a reminder was set for.
  window.setInterval(() => void checkHeld(), 1000);
  window.setInterval(() => void checkWatches(), WATCH_INTERVAL_MS);
  void checkWatches();

  async function checkHeld(): Promise<void> {
    const now = Date.now();
    const due = dueNow(tasks, now);
    if (due.length === 0) return;
    const dueIds = new Set(due.map((item) => item.id));
    tasks = { ...tasks, held: tasks.held.filter((item) => !dueIds.has(item.id)) };
    await saveTasks(tasks);
    await announceTasks();
    for (const item of due) {
      // A reminder from yesterday is not a reminder any more: it is dropped
      // rather than said a day late.
      if (now - item.dueAt > STALE_MS) continue;
      // Not awaited: a reminder stays up until Page clicks him, and the next
      // thing he has to say should not wait five minutes for that.
      if (item.kind === 'timer') void speak(TIMER_LINE, 'surprised');
      else void speak(item.text, 'happy', { sticky: true });
    }
  }

  /**
   * Whatever he is watching, looked at every half minute. The first look only
   * records a stamp: something he started watching a minute ago should not
   * announce that the file he was pointed at already exists.
   */
  async function checkWatches(): Promise<void> {
    if (tasks.watches.length === 0) return;
    const watches: Watch[] = [];
    let changed: Watch | null = null;
    let moved = false;
    for (const watch of tasks.watches) {
      try {
        const look = await lookAt(watch.path);
        if (!look.exists) {
          // Out of sight is not gone: a folder on a drive that is not plugged in
          // is still what Page asked him to keep an eye on.
          watches.push(watch);
          continue;
        }
        const stamp = `${look.modifiedMs}:${look.size}`;
        if (watch.stamp !== stamp) {
          moved = true;
          if (watch.stamp !== null) changed = { ...watch, stamp };
        }
        watches.push({ ...watch, stamp });
      } catch (error) {
        console.warn('Wisp could not look at what he is watching', error);
        watches.push(watch);
      }
    }
    // Written only when a stamp actually moved: a watch that is doing its job
    // silently should not rewrite the file every thirty seconds.
    if (moved) {
      tasks = { ...tasks, watches };
      await saveTasks(tasks);
    }
    if (changed !== null) void speak(`${changed.name} changed.`, 'curious');
  }

  /** The quick path: a short timer from the right-click menu, with no window. */
  async function addTimer(minutes: number): Promise<void> {
    tasks = withHeld(tasks, newHeld('timer', TIMER_LINE, Date.now() + minutes * 60_000));
    await saveTasks(tasks);
    await announceTasks();
    void speak(
      minutes === 60 ? 'The hour starts now.' : `${minutes} minutes, starting now.`,
      'happy',
    );
  }

  /**
   * An action from the menu. The catalogue is fixed and each one is a named
   * operation, so the only judgement here is whether Page has allowed it and
   * whether it is one he asks about first.
   */
  async function runAction(id: string, target?: string): Promise<void> {
    let said = '';
    try {
      said = await doAction(id, target);
    } catch (error) {
      // A failure that speaks is the worst kind of bug to leave: nothing
      // happens and there is nothing to report. Whatever went wrong is said.
      const reason = describe(error);
      await recordAction(id, `broke: ${reason}`);
      said = `Something went wrong. ${reason}`;
      void speak(said, 'sleepy');
    }
    if (isTauri() && said !== '') await emit(RESULT_EVENT, { id, text: said });
  }

  async function doAction(id: string, target?: string): Promise<string> {
    const item = ACTION_ITEMS.find((entry) => entry.id === id);
    if (!item) return '';
    if (!mayDo(settings)) {
      // Written down as well as said: the record is where a refusal can be
      // looked at afterwards, and "nothing happened" is the hardest report to
      // act on.
      await recordAction(id, 'not done: switched off in his settings');
      const off = 'That one is switched off in my settings.';
      void speak(off, 'sleepy');
      return off;
    }
    if (item.asksFirst && !(await askFirst(item.label.replace('\u2026', '')))) {
      await recordAction(id, 'not done: he said no');
      const left = 'Left it.';
      void speak(left, 'sleepy');
      return left;
    }
    wisp.setDriving(true);
    try {
      const said = await performAction(id, target);
      await recordAction(id, said);
      void speak(said, 'happy');
      return said;
    } catch (error) {
      const reason = describe(error);
      await recordAction(id, `failed: ${reason}`);
      const sorry = `That did not work. ${reason}`;
      void speak(sorry, 'sleepy');
      return sorry;
    } finally {
      // Long enough to be seen even when the action itself is instant.
      window.setTimeout(() => wisp.setDriving(false), 1200);
    }
  }

  /**
   * Ask, and take a click on him as yes. Anything else - Esc, the timeout, a
   * second question - is a no, because consent that is assumed is not consent.
   */
  async function askFirst(what: string): Promise<boolean> {
    consent?.(false);
    const answer = new Promise<boolean>((resolve) => {
      consent = (yes) => {
        consent = null;
        resolve(yes);
      };
    });
    void speak(`${what}? Click me.`, 'curious');
    const lapse = window.setTimeout(() => consent?.(false), CONSENT_MS);
    const yes = await answer;
    window.clearTimeout(lapse);
    return yes;
  }

  /** Tell an open settings window what is running now. */
  async function announceTasks(): Promise<void> {
    if (!isTauri()) return;
    await emit(TASKS_EVENT, tasks);
  }

  /**
   * A walk along the edge of the screen he is sitting on, now and then. Only
   * Lively does it, never while reduce-motion is on, and never when he is busy
   * or asleep: the window moving is the biggest thing he does, so it is the
   * last thing that should happen while he is doing something else.
   */
  let edgeWalkTimer: number | null = null;

  function scheduleEdgeWalk(): void {
    if (!isTauri() || edgeWalkTimer !== null) return;
    const [min, max] = EDGE_WALK_DELAY_MS;
    edgeWalkTimer = window.setTimeout(() => {
      edgeWalkTimer = null;
      void walkAlongScreenEdge();
    }, min + Math.random() * (max - min));
  }

  async function walkAlongScreenEdge(): Promise<void> {
    try {
      const willing =
        settings.personality === 'lively' && !motionPreference.matches && wisp.canWander();
      if (!willing) return;
      await walkAlongEdge({
        onStart: (direction) => wisp.startWalk(direction),
        onEnd: () => wisp.endWalk(),
        onBump: (direction) => wisp.bumpEdge(direction),
      });
    } catch (error) {
      console.error('Wisp could not walk along the screen edge', error);
    } finally {
      scheduleEdgeWalk();
    }
  }

  /**
   * The free rung of the ladder: when, and which app came to the front. The title
   * rides along only when Page has switched that rung on, and it is the title at
   * the moment the app changed rather than a running transcript.
   */
  async function rememberApp(app: string): Promise<void> {
    const title = settings.windowTitles ? await readTitle() : null;
    await recordApp(app, title);
  }

  /**
   * What he says when he opens. If he has seen Page in the last few minutes he
   * says nothing at all, because that is not a return, it is a restart.
   */
  async function openingLine(): Promise<{ text: string; expression: Expression } | null> {
    const learned: Learned = summarise(await loadObservations(), Date.now());
    const justNow = learned.lastSeenAt !== null && Date.now() - learned.lastSeenAt < RECENT_MS;
    if (justNow) return null;
    if (learned.lastApp) {
      return { text: `Back to ${appLabel(learned.lastApp)}.`, expression: 'curious' };
    }
    return { text: greeting(), expression: 'happy' };
  }

  /**
   * A stroll somewhere else on the desktop, now and then: the window moves, not
   * just the drawing inside it, which is what makes him a thing on the screen
   * rather than a picture in a box. Same guards as the edge walk, because moving
   * the window is the biggest thing he does.
   */
  let wanderTimer: number | null = null;

  function scheduleWander(): void {
    if (!isTauri() || wanderTimer !== null) return;
    const [min, max] = WANDER_DELAY_MS;
    wanderTimer = window.setTimeout(() => {
      wanderTimer = null;
      void wander();
    }, min + Math.random() * (max - min));
  }

  async function wander(): Promise<void> {
    try {
      const willing =
        settings.personality === 'lively' && !motionPreference.matches && wisp.canWander();
      if (!willing) return;
      await walkAcross({
        onStart: (direction) => wisp.startWalk(direction),
        onEnd: () => wisp.endWalk(),
        onBump: (direction) => wisp.bumpEdge(direction),
      });
    } catch (error) {
      console.error('Wisp could not stroll anywhere', error);
    } finally {
      scheduleWander();
    }
  }

  async function placeWindow(): Promise<void> {
    try {
      if (settings.size !== DEFAULT_SIZE) {
        await resizeKeepingCentre(sizePx(settings.size));
      }
      await restorePlacement(settings.position, sizePx(settings.size));
    } catch (error) {
      console.error('Wisp could not put himself back where he was left', error);
    }
  }

  /**
   * The first-run question. The window grows for it, since two readable cards do
   * not fit in the square he lives in, and shrinks back to his size afterwards.
   */
  async function askPersonality(): Promise<Personality> {
    document.body.classList.add('is-picking');
    if (isTauri()) {
      try {
        await resizeKeepingCentre(PICKER_WIDTH, PICKER_HEIGHT);
      } catch (error) {
        console.error('Wisp could not make room for his question', error);
      }
    }

    let answer: (personality: Personality) => void = () => {};
    const chosen = new Promise<Personality>((resolve) => {
      answer = resolve;
    });
    const picker = createPicker(must('picker'), must('picker-cards'), {
      onPick: (personality) => answer(personality),
    });
    picker.show();

    const personality = await chosen;
    picker.hide();
    document.body.classList.remove('is-picking');
    if (isTauri()) {
      try {
        await resizeKeepingCentre(sizePx(settings.size));
      } catch (error) {
        console.error('Wisp could not go back to his size', error);
      }
    }
    return personality;
  }

  async function save(next: Settings): Promise<void> {
    settings = next;
    await saveSettings(next);
  }

  /** Tell an open settings window what the menu just changed. */
  async function announce(): Promise<void> {
    if (!isTauri()) return;
    await emit(SETTINGS_EVENT, settings);
  }

  /**
   * Build his menu. Tried again on a right-click if it did not come up, at most
   * once every few seconds: a menu that fails to build leaves the quick path
   * dead, so a retry is worth more than remembering the failure.
   */
  async function buildMenu(): Promise<boolean> {
    if (menu) return true;
    const now = Date.now();
    if (now - menuAttemptedAt < MENU_RETRY_MS) return false;
    menuAttemptedAt = now;
    try {
      menu = await createWispMenu({
        onColour: (next) => void applyColour(next),
        onPersonality: (next) => void applyPersonality(next),
        onSize: (next) => void applySize(next),
        onTimer: (minutes) => void addTimer(minutes),
        onToggleStartup: () => void toggleStartup(),
        onOpenSettings: () => void openSettings(),
        onQuit: () => void quit(),
      });
      return true;
    } catch (error) {
      menuFailure = error;
      console.error('Wisp could not build his menu', error);
      return false;
    }
  }

  async function openMenu(): Promise<void> {
    if (!(await buildMenu())) {
      // Never a dead right-click: if the menu will not come up, the window it
      // would have opened is the next best thing, and the reason is said once.
      if (menuFailure !== null && !menuFailureSaid) {
        menuFailureSaid = true;
        void speak(`My menu did not open. ${describe(menuFailure)}`, 'sleepy');
      }
      await openSettings();
      return;
    }
    if (!menu) return;
    try {
      await menu.open({
        colour: settings.colour,
        personality: settings.personality,
        size: settings.size,
        startsAtLogin: await startsAtLogin(),
      });
    } catch (error) {
      console.error('Wisp could not open his menu', error);
    }
  }

  async function openSettings(): Promise<void> {
    if (!isTauri()) return;
    try {
      await invoke('open_settings');
    } catch (error) {
      console.error('Wisp could not open his settings', error);
    }
  }

  async function applyColour(next: ColourId): Promise<void> {
    if (next === settings.colour) return;
    wisp.setColour(next, true);
    await save({ ...settings, colour: next });
    await announce();
  }

  async function applyPersonality(next: Personality): Promise<void> {
    if (next === settings.personality) return;
    wisp.setPersonality(next);
    await save({ ...settings, personality: next });
    await announce();
  }

  async function applySize(next: WispSize): Promise<void> {
    if (next === settings.size) return;
    let position = settings.position;
    if (isTauri()) {
      try {
        position = (await resizeKeepingCentre(sizePx(next))) ?? position;
      } catch (error) {
        // The window may be part-way through the resize, so the size is still
        // recorded: the menu and the next launch then agree with what was
        // asked for, rather than disagreeing with a window that did change.
        console.error('Wisp could not change size', error);
      }
    }
    await save({ ...settings, size: next, position });
    await announce();
  }

  /**
   * A change made in the settings window, which has already saved it. Applied
   * here without announcing it back, so the two windows cannot talk in circles.
   */
  async function applyIncoming(next: Settings): Promise<void> {
    const previous = settings;
    settings = next;
    theme.set(next.theme);
    bubble.setStyle(next.bubble);
    if (next.personality !== previous.personality) wisp.setPersonality(next.personality);
    if (next.colour !== previous.colour) wisp.setColour(next.colour);
    if (next.size !== previous.size) {
      try {
        const position = await resizeKeepingCentre(sizePx(next.size));
        if (position) settings = { ...settings, position };
      } catch (error) {
        console.error('Wisp could not change size', error);
      }
      await saveSettings(settings);
    }
  }

  async function toggleStartup(): Promise<void> {
    const current = await startsAtLogin();
    // Without a reading there is nothing to flip, and guessing would either
    // switch on something already on or leave something on that Page wanted off.
    if (current === null) return;
    await setStartsAtLogin(!current);
  }

  async function quit(): Promise<void> {
    if (isTauri()) {
      await invoke('quit_app');
      return;
    }
    window.close();
  }
}

/** A short hello, chosen from the clock. Nothing else is known yet. */
function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Still up?';
  if (hour < 12) return 'Morning.';
  if (hour < 18) return 'Afternoon.';
  return 'Evening.';
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  const text = String(error);
  return text.length > 0 ? text : 'no reason given';
}

function must(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Wisp's page is missing #${id}`);
  return element;
}
