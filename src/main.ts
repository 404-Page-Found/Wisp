import './styles.css';

import { invoke, isTauri } from '@tauri-apps/api/core';
import { createColourMenu, type ColourMenu } from './menu';
import { loadSettings, saveSettings } from './settings';
import type { ColourId } from './colours';
import { createWisp } from './wisp';

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');

void boot().catch((error: unknown) => {
  // Never leave an invisible always-on-top window behind: show the wisp in the
  // default colour even if something went wrong while starting up.
  console.error('Wisp could not start', error);
  document.body.classList.add('is-ready');
});

async function boot(): Promise<void> {
  const wisp = createWisp(document.documentElement, { reducedMotion: motionPreference.matches });
  let colour: ColourId = (await loadSettings()).colour;
  wisp.setColour(colour);
  document.body.classList.add('is-ready');

  let menu: ColourMenu | null = null;
  try {
    menu = await createColourMenu({
      onColour: (next) => void applyColour(next),
      onQuit: () => void quit(),
    });
  } catch (error) {
    console.error('Wisp could not build its menu', error);
  }

  document.addEventListener('contextmenu', (event) => {
    // Outside Tauri there is no native menu to show, so leave the browser's.
    if (!menu) return;
    event.preventDefault();
    void menu.open(colour).catch((error: unknown) => {
      console.error('Wisp could not open its menu', error);
    });
  });

  // Nothing in the window is text or an image to drag around.
  motionPreference.addEventListener('change', (event) => wisp.setReducedMotion(event.matches));

  document.addEventListener('dragstart', (event) => event.preventDefault());
  document.addEventListener('selectstart', (event) => event.preventDefault());

  async function applyColour(next: ColourId): Promise<void> {
    if (next === colour) return;
    colour = next;
    wisp.setColour(next, true);
    await saveSettings({ colour: next });
  }

  async function quit(): Promise<void> {
    if (isTauri()) {
      await invoke('quit_app');
      return;
    }
    window.close();
  }
}
