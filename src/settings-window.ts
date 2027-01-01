/**
 * The settings window.
 *
 * A separate window rather than more rows in the right-click menu: seven colours,
 * three sizes, three bubble styles, three themes, two personalities and the
 * startup toggle do not fit in a popup, and a preview of what a choice looks like
 * is worth more than the words that describe it.
 *
 * The right-click menu keeps its quick entries, so changing colour or size in a
 * hurry still takes one gesture. This window writes the same settings file and
 * tells the pet, which applies the change without a restart.
 */
import './character.css';
import './bubble.css';
import './settings-window.css';

import { getVersion } from '@tauri-apps/api/app';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { BUBBLE_STYLES, type BubbleStyle } from './bubble';
import { decorativeCharacterSvg } from './character';
import { COLOURWAYS, paletteFor, type ColourId } from './colours';
import {
  appLabel,
  busiestHourValue,
  forgetObservations,
  formatDuration,
  loadObservations,
  summarise,
} from './memory';
import { PERSONALITIES, type Personality } from './personality';
import { loadSettings, saveSettings, type Settings } from './settings';
import { SIZE_OPTIONS, type WispSize } from './size';
import { setStartsAtLogin, startsAtLogin } from './startup';
import { createTheme, THEME_OPTIONS, type ThemePreference } from './theme';

/** The line the preview speaks. Short, and clearly a sample. */
const SAMPLE_LINE = 'Morning. You are up early.';

/** The event the pet and this window use to keep each other current. */
const SETTINGS_EVENT = 'wisp:settings';

void boot().catch((error: unknown) => {
  console.error('Wisp could not open its settings', error);
});

async function boot(): Promise<void> {
  let settings = await loadSettings();
  let startup = await startsAtLogin();
  const theme = createTheme(settings.theme);

  const colourLabel = must('colour-label');
  const preview = must('preview');
  const previewPet = must('preview-pet');
  const previewBubble = must('preview-bubble');
  const previewText = must('preview-text');
  const startupToggle = must('startup-toggle') as HTMLButtonElement;
  const tabSettings = must('tab-settings');
  const tabKnows = must('tab-knows');
  const pageSettings = must('page-settings');
  const pageKnows = must('page-knows');
  const titlesToggle = must('titles-toggle');
  const filesToggle = must('files-toggle');
  const hoursStrip = must('hours');
  const appsList = must('apps');
  const busiestLabel = must('busiest');
  const keptLabel = must('kept');
  const forgetButton = must('forget') as HTMLButtonElement;

  previewPet.innerHTML = decorativeCharacterSvg();

  const selectColour = buildSwatches(must('colour-swatches'), (colour) => void update({ colour }));
  const selectSize = buildSegmented<WispSize>(
    must('size-options'),
    SIZE_OPTIONS,
    (size) => void update({ size }),
  );
  const selectTheme = buildSegmented<ThemePreference>(
    must('theme-options'),
    THEME_OPTIONS,
    (next) => void update({ theme: next }),
  );
  const bubbleCards = must('bubble-cards');
  const selectBubble = buildBubbleCards(bubbleCards, (bubble) => void update({ bubble }));
  const selectPersonality = buildPersonalityCards(
    must('personality-cards'),
    (personality) => void update({ personality }),
  );

  startupToggle.addEventListener('click', () => void toggleStartup());
  must('quit').addEventListener('click', () => void quit());
  void showVersion();

  tabSettings.addEventListener('click', () => showPage('settings'));
  tabKnows.addEventListener('click', () => showPage('knows'));
  titlesToggle.addEventListener('click', () => void update({ windowTitles: !settings.windowTitles }));
  filesToggle.addEventListener('click', () => void update({ fileContents: !settings.fileContents }));
  forgetButton.addEventListener('click', () => void forgetEverything());

  render();

  if (isTauri()) {
    // The menu can change settings while this window is open, and the other way
    // round; both sides announce and neither re-announces what it was told.
    await listen<Settings>(SETTINGS_EVENT, (event) => {
      settings = event.payload;
      theme.set(settings.theme);
      render();
    });
    // Hidden rather than closed between visits, so opening it again is instant
    // and the page keeps its state.
    const current = getCurrentWindow();
    await current.onCloseRequested(async (event) => {
      event.preventDefault();
      await current.hide();
    });
    // Re-read on the way back in: the file is the truth, not whatever this
    // window last saw.
    await current.onFocusChanged(({ payload: focused }) => {
      if (focused) void refresh();
    });
  }

  async function refresh(): Promise<void> {
    settings = await loadSettings();
    startup = await startsAtLogin();
    theme.set(settings.theme);
    render();
    if (!pageKnows.hidden) await renderKnowledge();
  }

  function showPage(page: 'settings' | 'knows'): void {
    const knows = page === 'knows';
    tabSettings.classList.toggle('is-selected', !knows);
    tabKnows.classList.toggle('is-selected', knows);
    tabSettings.setAttribute('aria-selected', String(!knows));
    tabKnows.setAttribute('aria-selected', String(knows));
    pageSettings.hidden = knows;
    pageKnows.hidden = !knows;
    if (knows) void renderKnowledge();
  }

  /**
   * The visible record: what he has noticed, added up, and the two switches that
   * decide how much he may notice. It is read fresh every time the page opens,
   * because the answer changes while the window is closed.
   */
  async function renderKnowledge(): Promise<void> {
    const observations = await loadObservations();
    const learned = summarise(observations, Date.now());

    titlesToggle.setAttribute('aria-checked', String(settings.windowTitles));
    filesToggle.setAttribute('aria-checked', String(settings.fileContents));

    busiestLabel.textContent =
      learned.busiestFrom === null
        ? 'nothing yet'
        : `busiest ${clockHour(learned.busiestFrom)} - ${clockHour(learned.busiestFrom + 4)}`;

    const peak = busiestHourValue(learned.hours);
    hoursStrip.replaceChildren(
      ...learned.hours.map((value) => {
        const bar = document.createElement('span');
        const busy = value > 0 && value >= peak * 0.25;
        bar.className = busy ? 'bar bar--on' : 'bar';
        bar.style.height = `${Math.round(4 + (peak === 0 ? 0 : (value / peak) * 46))}px`;
        bar.title = `${clockHour(learned.hours.indexOf(value))} · ${formatDuration(value)}`;
        return bar;
      }),
    );

    if (learned.apps.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'note';
      empty.textContent = 'Nothing yet. He starts from today.';
      appsList.replaceChildren(empty);
    } else {
      appsList.replaceChildren(
        ...learned.apps.map((entry) => {
          const row = document.createElement('div');
          row.className = 'learn__row';
          const name = document.createElement('span');
          name.className = 'learn__app';
          name.textContent = appLabel(entry.app);
          const time = document.createElement('span');
          time.className = 'learn__time';
          time.textContent = formatDuration(entry.ms);
          row.append(name, time);
          return row;
        }),
      );
    }

    keptLabel.textContent =
      observations.length === 0
        ? 'Kept for 30 days, on this computer only.'
        : `Kept for 30 days, on this computer only. ${observations.length} changes so far.`;
    resetForgetButton();
  }

  /**
   * Forget everything, in two presses: the first arms the button, the second
   * wipes the file. A confirm dialog in a window this size reads worse than the
   * button changing what it says.
   */
  let forgetArmed = false;
  let forgetTimer: number | null = null;

  async function forgetEverything(): Promise<void> {
    if (!forgetArmed) {
      forgetArmed = true;
      forgetButton.textContent = 'Tap again to forget';
      if (forgetTimer !== null) window.clearTimeout(forgetTimer);
      forgetTimer = window.setTimeout(resetForgetButton, 5000);
      return;
    }
    await forgetObservations();
    await renderKnowledge();
  }

  function resetForgetButton(): void {
    forgetArmed = false;
    if (forgetTimer !== null) {
      window.clearTimeout(forgetTimer);
      forgetTimer = null;
    }
    forgetButton.textContent = 'Forget everything';
  }

  async function update(patch: Partial<Settings>): Promise<void> {
    settings = { ...settings, ...patch };
    if (patch.theme) theme.set(patch.theme);
    render();
    await saveSettings(settings);
    if (isTauri()) await emit(SETTINGS_EVENT, settings);
  }

  async function toggleStartup(): Promise<void> {
    // Without a reading there is nothing to flip, and guessing would either
    // switch on something already on or leave something on that Page wanted off.
    if (startup === null) return;
    startup = await setStartsAtLogin(!startup);
    renderStartup();
    titlesToggle.setAttribute('aria-checked', String(settings.windowTitles));
    filesToggle.setAttribute('aria-checked', String(settings.fileContents));
  }

  async function showVersion(): Promise<void> {
    const version = must('version');
    try {
      version.textContent = `Wisp ${await getVersion()}`;
    } catch {
      // Outside Tauri there is no app to ask; the name alone is enough.
      version.textContent = 'Wisp';
    }
  }

  async function quit(): Promise<void> {
    if (isTauri()) {
      await invoke('quit_app');
      return;
    }
    window.close();
  }

  function render(): void {
    selectColour(settings.colour);
    selectSize(settings.size);
    selectTheme(settings.theme);
    selectBubble(settings.bubble);
    selectPersonality(settings.personality);
    colourLabel.textContent =
      COLOURWAYS.find((colourway) => colourway.id === settings.colour)?.label ?? '';
    previewBubble.className = `bubble bubble--${settings.bubble} bubble--static`;
    previewText.textContent = SAMPLE_LINE;
    // The preview and the three sample balloons are the pet, so they wear the
    // chosen colourway too.
    const palette = paletteFor(settings.colour);
    for (const host of [preview, bubbleCards]) {
      host.style.setProperty('--wisp', palette.body);
      host.style.setProperty('--wisp-ember', palette.ember);
      host.style.setProperty('--wisp-sclera', palette.sclera);
      host.style.setProperty('--wisp-ink', palette.ink);
    }
    renderStartup();
    titlesToggle.setAttribute('aria-checked', String(settings.windowTitles));
    filesToggle.setAttribute('aria-checked', String(settings.fileContents));
  }

  function renderStartup(): void {
    startupToggle.setAttribute('aria-checked', String(startup === true));
    startupToggle.disabled = startup === null;
  }
}

function must(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`the settings window is missing #${id}`);
  return element;
}

function buildSwatches(host: HTMLElement, onPick: (colour: ColourId) => void): (id: ColourId) => void {
  const buttons = COLOURWAYS.map((colourway) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'swatch';
    button.dataset.value = colourway.id;
    button.title = colourway.label;
    button.setAttribute('aria-label', colourway.label);
    button.style.setProperty('--swatch', colourway.palette.body);
    button.addEventListener('click', () => onPick(colourway.id));
    host.append(button);
    return button;
  });

  return (selected: ColourId): void => {
    buttons.forEach((button) => {
      const on = button.dataset.value === selected;
      button.classList.toggle('is-selected', on);
      button.setAttribute('aria-pressed', String(on));
    });
  };
}

function buildSegmented<T extends string>(
  host: HTMLElement,
  options: readonly { readonly id: T; readonly label: string }[],
  onPick: (id: T) => void,
): (selected: T) => void {
  const buttons = options.map((option) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'segmented__option';
    button.dataset.value = option.id;
    button.textContent = option.label;
    button.addEventListener('click', () => onPick(option.id));
    host.append(button);
    return button;
  });

  return (selected: T): void => {
    buttons.forEach((button) => {
      const on = button.dataset.value === selected;
      button.classList.toggle('is-selected', on);
      button.setAttribute('aria-pressed', String(on));
    });
  };
}

function buildBubbleCards(
  host: HTMLElement,
  onPick: (style: BubbleStyle) => void,
): (selected: BubbleStyle) => void {
  const cards = BUBBLE_STYLES.map((style) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'bubble-card';
    card.dataset.value = style.id;
    card.title = style.description;
    // The sample is the real bubble, painted by the same rules as the one he
    // speaks from, so the card cannot promise a look the pet does not have.
    card.innerHTML = `
      <span class="bubble-card__preview">
        <span class="bubble bubble--${style.id} bubble--static">
          <span class="bubble__body">
            <span class="bubble__text">Hi!</span>
            <i class="bubble__tail" aria-hidden="true"></i>
            <i class="bubble__dot bubble__dot--near" aria-hidden="true"></i>
            <i class="bubble__dot bubble__dot--far" aria-hidden="true"></i>
          </span>
        </span>
        <span class="bubble-card__pet">${decorativeCharacterSvg()}</span>
      </span>
      <span class="bubble-card__label">${style.label}</span>
    `;
    card.addEventListener('click', () => onPick(style.id));
    host.append(card);
    return card;
  });

  return (selected: BubbleStyle): void => {
    cards.forEach((card) => {
      const on = card.dataset.value === selected;
      card.classList.toggle('is-selected', on);
      card.setAttribute('aria-pressed', String(on));
    });
  };
}

function buildPersonalityCards(
  host: HTMLElement,
  onPick: (personality: Personality) => void,
): (selected: Personality) => void {
  const cards = PERSONALITIES.map((personality) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'personality';
    card.dataset.value = personality.id;
    card.innerHTML = `
      <span class="personality__name">${personality.label}</span>
      <span class="personality__desc">${personality.description}</span>
    `;
    card.addEventListener('click', () => onPick(personality.id));
    host.append(card);
    return card;
  });

  return (selected: Personality): void => {
    cards.forEach((card) => {
      const on = card.dataset.value === selected;
      card.classList.toggle('is-selected', on);
      card.setAttribute('aria-pressed', String(on));
    });
  };
}

/** `9am`, `12pm`: an hour the way it is said out loud. */
function clockHour(hour: number): string {
  const wrapped = ((hour % 24) + 24) % 24;
  const suffix = wrapped < 12 ? 'am' : 'pm';
  const twelve = wrapped % 12 === 0 ? 12 : wrapped % 12;
  return `${twelve}${suffix}`;
}
