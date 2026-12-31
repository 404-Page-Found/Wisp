import './styles.css';

import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createWispMenu, type WispMenu } from './menu';
import { loadSettings, saveSettings } from './settings';
import type { ColourId } from './colours';
import type { Personality } from './personality';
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
  const settings = await loadSettings();
  let colour: ColourId = settings.colour;
  let personality: Personality = settings.personality;

  const wisp = createWisp(document.documentElement, {
    reducedMotion: motionPreference.matches,
    personality,
  });
  wisp.setColour(colour);
  document.body.classList.add('is-ready');

  let menu: WispMenu | null = null;
  try {
    menu = await createWispMenu({
      onColour: (next) => void applyColour(next),
      onPersonality: (next) => void applyPersonality(next),
      onQuit: () => void quit(),
    });
  } catch (error) {
    console.error('Wisp could not build its menu', error);
  }

  document.addEventListener('contextmenu', (event) => {
    // Outside Tauri there is no native menu to show, so leave the browser's.
    if (!menu) return;
    event.preventDefault();
    void menu.open({ colour, personality }).catch((error: unknown) => {
      console.error('Wisp could not open its menu', error);
    });
  });

  // Nothing in the window is text or an image to drag around.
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

  async function applyColour(next: ColourId): Promise<void> {
    if (next === colour) return;
    colour = next;
    wisp.setColour(next, true);
    await saveSettings({ colour, personality });
  }

  async function applyPersonality(next: Personality): Promise<void> {
    if (next === personality) return;
    personality = next;
    wisp.setPersonality(next);
    await saveSettings({ colour, personality });
  }

  async function quit(): Promise<void> {
    if (isTauri()) {
      await invoke('quit_app');
      return;
    }
    window.close();
  }
}
