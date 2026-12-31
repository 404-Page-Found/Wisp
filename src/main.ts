import './styles.css';

import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createWispMenu, type WispMenu } from './menu';
import { restorePlacement, resizeKeepingCentre, trackPlacement } from './placement';
import { loadSettings, saveSettings, type Settings } from './settings';
import { DEFAULT_SIZE, sizePx } from './size';
import { setStartsAtLogin, startsAtLogin } from './startup';
import type { ColourId } from './colours';
import type { Personality } from './personality';
import type { WispSize } from './size';
import { createWisp } from './wisp';

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');

/** How far a press has to travel before it is a drag rather than a poke. */
const DRAG_THRESHOLD_PX = 4;

void boot().catch((error: unknown) => {
  // Never leave an invisible always-on-top window behind: show the wisp in the
  // default colour even if something went wrong while starting up.
  console.error('Wisp could not start', error);
  document.body.classList.add('is-ready');
});

async function boot(): Promise<void> {
  let settings: Settings = await loadSettings();

  const wisp = createWisp(document.documentElement, {
    reducedMotion: motionPreference.matches,
    personality: settings.personality,
  });

  // Everything about where he sits happens before the first frame shows, so he
  // never appears in the middle of the screen and then jumps to his spot. The
  // resize centres the window, so the saved spot is restored afterwards rather
  // than taken from the resize.
  if (isTauri()) {
    try {
      if (settings.size !== DEFAULT_SIZE) {
        await resizeKeepingCentre(sizePx(settings.size));
      }
      await restorePlacement(settings.position, sizePx(settings.size));
    } catch (error) {
      console.error('Wisp could not put himself back where he was left', error);
    }
  }

  wisp.setColour(settings.colour);
  document.body.classList.add('is-ready');

  // Declared before any handler that reads it: the handlers below are
  // registered first and the menu is built later, so a right-click in between
  // finds null (nothing to show yet) rather than an uninitialised binding.
  let menu: WispMenu | null = null;

  // Registered before the menu is built: building it is asynchronous, and a
  // drag or a right-click in that window would otherwise be ignored.
  document.addEventListener('contextmenu', (event) => {
    // Outside Tauri there is no native menu to show, so leave the browser's.
    if (!menu) return;
    event.preventDefault();
    void openMenu();
  });

  motionPreference.addEventListener('change', (event) => wisp.setReducedMotion(event.matches));

  // Dragging is done here rather than with `data-tauri-drag-region`, because a
  // drag region moves the window on mousedown and swallows the click that a poke
  // needs. A press that travels is a drag; a press that stays put is a poke.
  let pressed: { x: number; y: number } | null = null;
  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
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
    wisp.poke();
  });
  document.addEventListener('pointercancel', () => {
    pressed = null;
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

  try {
    menu = await createWispMenu({
      onColour: (next) => void applyColour(next),
      onPersonality: (next) => void applyPersonality(next),
      onSize: (next) => void applySize(next),
      onToggleStartup: () => void toggleStartup(),
      onQuit: () => void quit(),
    });
  } catch (error) {
    console.error('Wisp could not build its menu', error);
  }

  async function save(next: Settings): Promise<void> {
    settings = next;
    await saveSettings(next);
  }

  async function openMenu(): Promise<void> {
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

  async function applyColour(next: ColourId): Promise<void> {
    if (next === settings.colour) return;
    wisp.setColour(next, true);
    await save({ ...settings, colour: next });
  }

  async function applyPersonality(next: Personality): Promise<void> {
    if (next === settings.personality) return;
    wisp.setPersonality(next);
    await save({ ...settings, personality: next });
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
