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
import { ACTION_FAMILIES, ACTION_ITEMS, loadActions, whenLabel } from './actions';
import { BUBBLE_STYLES, type BubbleStyle } from './bubble';
import { skinMarkup, SKIN_OPTIONS, type SkinId } from './skin';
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
import {
  DURATIONS,
  formatDue,
  formatLeft,
  loadTasks,
  newHeld,
  newWatch,
  saveTasks,
  withHeld,
  withWatch,
  withoutHeld,
  withoutWatch,
  type TaskStore,
} from './tasks';
import { createTheme, THEME_OPTIONS, type ThemePreference } from './theme';

/** The line the preview speaks. Short, and clearly a sample. */
const SAMPLE_LINE = 'Morning. You are up early.';

/** The event the pet and this window use to keep each other current. */
const SETTINGS_EVENT = 'wisp:settings';

/** The same, for the reminders, timers and watches either window can change. */
const TASKS_EVENT = 'wisp:tasks';

/** The hidden diagnostic: asks the pet to run one action through his own path. */
const TRY_EVENT = 'wisp:try-action';

/** And the answer to that, so it can be shown here as well as in his bubble. */
const RESULT_EVENT = 'wisp:action-result';

type PageId = 'settings' | 'knows' | 'reminders' | 'actions';

/** The durations the add form offers, plus a clock time of Page's own. */
const WHEN_OPTIONS: readonly { readonly id: string; readonly label: string }[] = [
  ...DURATIONS.map((duration) => ({ id: String(duration.minutes), label: duration.label })),
  { id: 'at', label: 'At a time\u2026' },
];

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
  const pages: readonly { readonly id: PageId; readonly tab: HTMLElement; readonly page: HTMLElement }[] = [
    { id: 'settings', tab: must('tab-settings'), page: must('page-settings') },
    { id: 'knows', tab: must('tab-knows'), page: must('page-knows') },
    { id: 'reminders', tab: must('tab-reminders'), page: must('page-reminders') },
    { id: 'actions', tab: must('tab-actions'), page: must('page-actions') },
  ];
  const titlesToggle = must('titles-toggle');
  const filesToggle = must('files-toggle');
  const hoursStrip = must('hours');
  const appsList = must('apps');
  const busiestLabel = must('busiest');
  const keptLabel = must('kept');
  const forgetButton = must('forget') as HTMLButtonElement;
  const runningList = must('running');
  const reminderText = must('reminder-text') as HTMLInputElement;
  const reminderTime = must('reminder-time') as HTMLInputElement;
  const reminderAdd = must('reminder-add') as HTMLButtonElement;
  const watchPath = must('watch-path') as HTMLInputElement;
  const watchAdd = must('watch-add') as HTMLButtonElement;
  const actionsToggle = must('actions-toggle');
  const devToggle = must('dev-toggle');
  const aiProvider = must('ai-provider') as HTMLSelectElement;
  const aiModel = must('ai-model') as HTMLInputElement;
  const aiBase = must('ai-base') as HTMLInputElement;
  const aiKey = must('ai-key') as HTMLInputElement;
  const aiTest = must('ai-test') as HTMLButtonElement;
  const aiResult = must('ai-result');
  const actionFamilies = must('action-families');
  const diagnostics = must('diagnostics');
  const diagnosticButtons = must('diagnostic-buttons');
  const diagOpenPath = must('diag-open-path') as HTMLInputElement;
  const diagOpenGo = must('diag-open-go') as HTMLButtonElement;
  const diagResult = must('diag-result');
  const diagCopy = must('diag-copy') as HTMLButtonElement;
  const actionsLog = must('actions-log');

  /** Which tab is open, so a refresh only redraws the page Page can see. */
  let showing: PageId = 'settings';
  /** The chosen "when" in the add form: a number of minutes, or 'at'. */
  let when = String(DURATIONS[0].minutes);
  let tasks: TaskStore = await loadTasks();

  previewPet.innerHTML = skinMarkup(settings.skin, '', true);
  const colourField = must('colour-swatches').closest<HTMLElement>('.field');
  const syncColourEnabled = (skin: SkinId): void => {
    const enabled = skin === 'classic';
    if (colourField) {
      colourField.classList.toggle('is-disabled', !enabled);
      colourField.setAttribute('aria-disabled', String(!enabled));
      colourField.title = enabled ? '' : 'The painted Glass skin keeps its own colours.';
    }
    for (const button of Array.from(must('colour-swatches').querySelectorAll<HTMLButtonElement>('button'))) {
      button.disabled = !enabled;
    }
  };
  const selectSkin = buildSegmented<SkinId>(must('skin-options'), SKIN_OPTIONS, (skin) => {
    previewPet.innerHTML = skinMarkup(skin, '', true);
    syncColourEnabled(skin);
    void update({ skin });
  });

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
  const selectWhen = buildSegmented<string>(must('reminder-when'), WHEN_OPTIONS, (choice) => {
    when = choice;
    // The other segmented controls re-render from a saved setting, so their
    // setter is called there. This one is not a setting, so it marks itself.
    selectWhen(choice);
    // A clock time only makes sense for the last choice, so the field appears
    // with it rather than sitting there greyed out for the other four.
    reminderTime.hidden = choice !== 'at';
    refreshAddState();
  });

  startupToggle.addEventListener('click', () => void toggleStartup());
  must('quit').addEventListener('click', () => void quit());
  void showVersion();

  for (const entry of pages) entry.tab.addEventListener('click', () => showPage(entry.id));
  titlesToggle.addEventListener('click', () => void update({ windowTitles: !settings.windowTitles }));
  filesToggle.addEventListener('click', () => void update({ fileContents: !settings.fileContents }));
  forgetButton.addEventListener('click', () => void forgetEverything());

  reminderText.addEventListener('input', refreshAddState);
  reminderTime.addEventListener('input', refreshAddState);
  reminderAdd.addEventListener('click', () => void addReminder());
  watchPath.addEventListener('input', refreshAddState);
  watchAdd.addEventListener('click', () => void addWatch());
  watchPath.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') void addWatch();
  });

  // The catalogue is drawn from the one list in src/actions.ts, so the page and
  // the menu can never disagree about what he can do.
  for (const family of ACTION_FAMILIES) {
    const row = document.createElement('div');
    row.className = 'act';
    const body = document.createElement('span');
    body.className = 'act__body';
    const name = document.createElement('span');
    name.className = 'act__name';
    name.textContent = family.name;
    const detail = document.createElement('span');
    detail.className = 'act__where';
    detail.textContent = family.detail;
    body.append(name, detail);
    row.append(body);
    actionFamilies.append(row);
  }

  actionsToggle.addEventListener('click', () => void update({ allowActions: !settings.allowActions }));
  devToggle.addEventListener('click', () => void update({ developerMode: !settings.developerMode }));
  aiProvider.addEventListener('change', () => void update({ aiProvider: aiProvider.value }));
  aiModel.addEventListener('change', () => void update({ aiModel: aiModel.value.trim() }));
  aiBase.addEventListener('change', () => void update({ aiBaseUrl: aiBase.value.trim() }));
  aiKey.addEventListener('change', () => void update({ aiKey: aiKey.value.trim() }));
  aiTest.addEventListener('click', () => void testAi());
  // The diagnostic only exists with Developer mode on. The shortcut folds it
  // away and back while that is on, and does nothing when it is off.
  let diagOpen = true;
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'd' && settings.developerMode) {
      event.preventDefault();
      diagOpen = !diagOpen;
      diagnostics.hidden = !diagOpen;
    }
  });
  for (const item of ACTION_ITEMS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    button.textContent = item.label.replace('\u2026', '');
    button.addEventListener('click', () => void tryAction(item.id));
    diagnosticButtons.append(button);
  }
  diagOpenGo.addEventListener('click', () => void tryAction('open', diagOpenPath.value.trim()));
  diagCopy.addEventListener('click', () => void copyDiagnostic());
  diagOpenPath.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') void tryAction('open', diagOpenPath.value.trim());
  });
  reminderText.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') void addReminder();
  });
  selectWhen(String(DURATIONS[0].minutes));
  reminderTime.value = nextQuarterHour();
  refreshAddState();

  render();

  if (isTauri()) {
    // The tray can ask for a page before this window has ever been shown, so a
    // page asked for on the way up is taken from Rust as well as listened for
    // once the window is up.
    try {
      const asked = await invoke<string | null>('take_start_tab');
      if (isPage(asked)) showPage(asked);
    } catch (error) {
      console.warn('Wisp could not read the page the tray asked for', error);
    }
    await listen<string>('wisp:show-tab', (event) => {
      if (isPage(event.payload)) showPage(event.payload);
    });
    // The menu can change settings while this window is open, and the other way
    // round; both sides announce and neither re-announces what it was told.
    await listen<Settings>(SETTINGS_EVENT, (event) => {
      settings = event.payload;
      theme.set(settings.theme);
      render();
    });
    // The pet removes a reminder from the list as it comes due, so this window
    // takes his copy rather than showing one that has already been said.
    await listen<TaskStore>(TASKS_EVENT, (event) => {
      tasks = event.payload;
      if (showing === 'reminders') void renderReminders();
    });
    await listen<{ id: string; text: string }>(RESULT_EVENT, (event) => {
      diagResult.textContent = event.payload.text;
      if (event.payload.id === 'open') diagOpenPath.value = '';
      if (showing === 'knows') void renderKnowledge();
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
    if (showing === 'knows') await renderKnowledge();
    if (showing === 'reminders') await renderReminders();
  }

  function showPage(page: PageId): void {
    showing = page;
    for (const entry of pages) {
      const on = entry.id === page;
      entry.tab.classList.toggle('is-selected', on);
      entry.tab.setAttribute('aria-selected', String(on));
      entry.page.hidden = !on;
    }
    if (page === 'knows') void renderKnowledge();
    if (page === 'reminders') void renderReminders();
  }

  /**
   * What he is holding, as a list Page can read and cancel from. Read fresh
   * every time the tab opens, because a reminder can come due while this window
   * is closed and the pet removes it from the same file.
   */
  async function renderReminders(): Promise<void> {
    tasks = await loadTasks();
    const now = Date.now();
    const rows: HTMLElement[] = [];
    for (const item of [...tasks.held].sort((a, b) => a.dueAt - b.dueAt)) {
      const meta = `${formatDue(item.dueAt)} \u00b7 ${formatLeft(item.dueAt, now)}`;
      rows.push(taskRow(item.kind === 'timer' ? 'Timer' : 'Reminder', item.text, meta, () => void cancelHeld(item.id)));
    }
    for (const watch of tasks.watches) {
      rows.push(taskRow('Watch', watch.name, watch.path, () => void cancelWatch(watch.id)));
    }
    if (rows.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'note';
      empty.textContent = 'Nothing running.';
      runningList.replaceChildren(empty);
      return;
    }
    runningList.replaceChildren(...rows);
  }

  function taskRow(
    kind: string,
    text: string,
    meta: string,
    onCancel: () => void,
  ): HTMLElement {
    const row = document.createElement('div');
    row.className = 'task';
    const chip = document.createElement('span');
    chip.className = 'task__kind';
    chip.textContent = kind;
    const body = document.createElement('span');
    body.className = 'task__body';
    const line = document.createElement('span');
    line.className = 'task__text';
    line.textContent = text;
    const detail = document.createElement('span');
    detail.className = 'task__when';
    detail.textContent = meta;
    body.append(line, detail);
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'task__cancel';
    cancel.textContent = 'Cancel';
    cancel.setAttribute('aria-label', `Cancel ${text}`);
    cancel.addEventListener('click', onCancel);
    row.append(chip, body, cancel);
    return row;
  }

  async function addReminder(): Promise<void> {
    const text = reminderText.value.trim();
    if (text.length === 0) return;
    const dueAt = when === 'at' ? atClockTime(reminderTime.value) : Date.now() + Number(when) * 60_000;
    if (dueAt === null) return;
    tasks = withHeld(tasks, newHeld('reminder', text, dueAt));
    await saveTasks(tasks);
    await announceTasks();
    reminderText.value = '';
    refreshAddState();
    await renderReminders();
  }

  async function addWatch(): Promise<void> {
    const path = watchPath.value.trim();
    if (path.length === 0) return;
    tasks = withWatch(tasks, newWatch(path));
    await saveTasks(tasks);
    await announceTasks();
    watchPath.value = '';
    refreshAddState();
    await renderReminders();
  }

  async function cancelHeld(id: string): Promise<void> {
    tasks = withoutHeld(tasks, id);
    await saveTasks(tasks);
    await announceTasks();
    await renderReminders();
  }

  async function cancelWatch(id: string): Promise<void> {
    tasks = withoutWatch(tasks, id);
    await saveTasks(tasks);
    await announceTasks();
    await renderReminders();
  }

  /** Add is live only when there is something to add. */
  function refreshAddState(): void {
    const ready =
      reminderText.value.trim().length > 0 && (when !== 'at' || reminderTime.value.length > 0);
    reminderAdd.disabled = !ready;
    watchAdd.disabled = watchPath.value.trim().length === 0;
  }

  /**
   * A clock time, today if it has not gone by and tomorrow if it has: "at 7" at
   * half past seven in the evening means seven in the morning.
   */
  function atClockTime(value: string): number | null {
    const [hours, minutes] = value.split(':').map((part) => Number(part));
    if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
    const at = new Date();
    at.setHours(hours, minutes, 0, 0);
    if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
    return at.getTime();
  }

  /** The next quarter hour, as the shape a time field wants. */
  function nextQuarterHour(): string {
    const at = new Date(Date.now() + 15 * 60_000);
    at.setMinutes(Math.ceil(at.getMinutes() / 15) * 15, 0, 0);
    const pad = (value: number): string => String(value).padStart(2, '0');
    return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  }

  /** Tell the pet what is running now. */
  async function announceTasks(): Promise<void> {
    if (!isTauri()) return;
    await emit(TASKS_EVENT, tasks);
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

    const done = await loadActions();
    const recent = [...done].reverse().slice(0, 6);
    if (recent.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'note';
      empty.textContent = 'Nothing yet. He has not done anything for you.';
      actionsLog.replaceChildren(empty);
    } else {
      actionsLog.replaceChildren(
        ...recent.map((record) => {
          const row = document.createElement('div');
          row.className = 'learn__row';
          const what = document.createElement('span');
          what.className = 'learn__app';
          what.textContent = record.detail;
          const when = document.createElement('span');
          when.className = 'learn__time';
          when.textContent = whenLabel(record.at, Date.now());
          row.append(what, when);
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
  }

  /**
   * Fire one action for testing. It goes to the pet, not straight to the
   * system: the switches, the asking and the record are his, and a diagnostic
   * that skipped them would be testing something other than what he does.
   */
  /**
   * What each field needs depends on the provider: a hosted provider needs its
   * key and has a base URL only for a proxy; Custom is the other way round, a
   * base URL is the whole point and a key may not exist (a local server).
   */
  function aiNeeds(): { keyRequired: boolean; baseRequired: boolean } {
    const custom = settings.aiProvider === 'custom';
    return { keyRequired: !custom, baseRequired: custom };
  }

  function paintAiFields(): void {
    const needs = aiNeeds();
    aiKey.placeholder = needs.keyRequired ? 'API key' : 'API key (optional)';
    aiBase.placeholder = needs.baseRequired ? 'Base URL (required)' : 'Base URL (optional)';
  }

  /** One tiny round trip, to see the key and the model answer. */
  async function testAi(): Promise<void> {
    const needs = aiNeeds();
    if (needs.baseRequired && settings.aiBaseUrl.trim().length === 0) {
      aiResult.textContent = 'A base URL is needed for Custom.';
      return;
    }
    if (needs.keyRequired && settings.aiKey.trim().length === 0) {
      aiResult.textContent = 'An API key is needed for this provider.';
      return;
    }
    aiResult.textContent = 'Asking the model\u2026';
    if (!isTauri()) return;
    try {
      await invoke('ai_complete', {
        provider: settings.aiProvider || 'openai',
        baseUrl: settings.aiBaseUrl || null,
        model: settings.aiModel,
        key: settings.aiKey,
        messages: [{ role: 'user', content: 'Reply with the single word: ready' }],
        tools: null,
      });
      aiResult.textContent = 'The model answered.';
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      aiResult.textContent = `That did not work. ${reason}`;
    }
  }

  /** Copy the last diagnostic line, so a bug report can carry it. */
  async function copyDiagnostic(): Promise<void> {
    const text = diagResult.textContent ?? '';
    if (text.length === 0) return;
    try {
      await navigator.clipboard.writeText(text);
      diagCopy.textContent = 'Copied';
    } catch {
      // A webview without the clipboard API can still copy a selection.
      const range = document.createRange();
      range.selectNodeContents(diagResult);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const ok = document.execCommand('copy');
      diagCopy.textContent = ok ? 'Copied' : 'Could not copy';
    }
    window.setTimeout(() => {
      diagCopy.textContent = 'Copy';
    }, 2000);
  }

  async function tryAction(id: string, target?: string): Promise<void> {
    diagResult.textContent = 'Asked Wisp\u2026';
    if (!isTauri()) return;
    await emit(TRY_EVENT, { id, target: target && target.length > 0 ? target : undefined });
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
    selectSkin(settings.skin);
    syncColourEnabled(settings.skin);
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
    actionsToggle.setAttribute('aria-checked', String(settings.allowActions));
    devToggle.setAttribute('aria-checked', String(settings.developerMode));
    aiProvider.value = settings.aiProvider || 'openai';
    aiModel.value = settings.aiModel;
    aiBase.value = settings.aiBaseUrl;
    aiKey.value = settings.aiKey;
    paintAiFields();
    diagnostics.hidden = !settings.developerMode || !diagOpen;
  }

  function renderStartup(): void {
    startupToggle.setAttribute('aria-checked', String(startup === true));
    startupToggle.disabled = startup === null;
  }
}

function isPage(value: unknown): value is PageId {
  return value === 'settings' || value === 'knows' || value === 'reminders' || value === 'actions';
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
        <span class="bubble-card__pet">${skinMarkup('classic', '', true)}</span>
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
