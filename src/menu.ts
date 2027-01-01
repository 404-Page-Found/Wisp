/**
 * Wisp's right-click menu: the quick path. How lively he is, the seven
 * colourways, how big he is, whether he opens when Page signs in, the settings
 * window for everything else, and Quit. Native menus come from Tauri's core menu
 * API, so they can extend past the small window.
 *
 * Nothing moved out of here when the settings window arrived: the entries that
 * were one gesture away stay one gesture away, and the window is for the things
 * that need more room than a popup has.
 */
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu } from '@tauri-apps/api/menu';
import { COLOURWAYS, type ColourId } from './colours';
import { PERSONALITIES, type Personality } from './personality';
import { SIZE_OPTIONS, type WispSize } from './size';
import { ACTION_ITEMS } from './actions';
import { DURATIONS } from './tasks';

export interface WispMenuOptions {
  readonly onColour: (colour: ColourId) => void;
  readonly onPersonality: (personality: Personality) => void;
  readonly onSize: (size: WispSize) => void;
  readonly onTimer: (minutes: number) => void;
  readonly onAction: (action: string) => void;
  readonly onToggleStartup: () => void;
  readonly onOpenSettings: () => void;
  readonly onQuit: () => void;
}

export interface MenuState {
  readonly colour: ColourId;
  readonly personality: Personality;
  readonly size: WispSize;
  /** null when the system would not say, so the check is left as it was. */
  readonly startsAtLogin: boolean | null;
}

export interface WispMenu {
  open(state: MenuState): Promise<void>;
  dispose(): Promise<void>;
}

export async function createWispMenu(options: WispMenuOptions): Promise<WispMenu> {
  const personalities = await Promise.all(
    PERSONALITIES.map(async (option) => ({
      id: option.id,
      item: await CheckMenuItem.new({
        id: `personality:${option.id}`,
        text: option.label,
        checked: false,
        action: () => options.onPersonality(option.id),
      }),
    })),
  );

  const colours = await Promise.all(
    COLOURWAYS.map(async (colourway) => ({
      id: colourway.id,
      item: await CheckMenuItem.new({
        id: `colour:${colourway.id}`,
        text: colourway.label,
        checked: false,
        action: () => options.onColour(colourway.id),
      }),
    })),
  );

  const sizes = await Promise.all(
    SIZE_OPTIONS.map(async (option) => ({
      id: option.id,
      item: await CheckMenuItem.new({
        id: `size:${option.id}`,
        text: option.label,
        checked: false,
        action: () => options.onSize(option.id),
      }),
    })),
  );

  const settingsItem = await MenuItem.new({
    id: 'settings',
    text: 'Settings\u2026',
    action: () => options.onOpenSettings(),
  });

  // The common case is a short timer with nothing to say, so it takes two clicks
  // and never opens a window. Anything with words of its own, and anything he is
  // watching, lives in the Reminders tab where there is room to type.
  const timers = await Promise.all(
    DURATIONS.map(async (duration) =>
      MenuItem.new({
        id: `timer:${duration.minutes}`,
        text: duration.minutes === 60 ? '1 hour' : `${duration.minutes} minutes`,
        action: () => options.onTimer(duration.minutes),
      }),
    ),
  );

  const remindMenu = await Submenu.new({
    id: 'remind',
    text: 'Remind me',
    items: timers,
  });

  // The catalogue is the same list the settings window draws, so the menu can
  // never offer something the page has switched off without saying so: an action
  // that is off is refused in the bubble rather than silently doing nothing.
  const actions = await Promise.all(
    ACTION_ITEMS.map(async (item) =>
      MenuItem.new({
        id: `do:${item.id}`,
        text: item.label,
        action: () => options.onAction(item.id),
      }),
    ),
  );

  const doMenu = await Submenu.new({
    id: 'do',
    text: 'Do something',
    items: actions,
  });

  const belowSettings = await PredefinedMenuItem.new({ item: 'Separator' });
  const aboveColours = await PredefinedMenuItem.new({ item: 'Separator' });
  const aboveSizes = await PredefinedMenuItem.new({ item: 'Separator' });
  const aboveQuit = await PredefinedMenuItem.new({ item: 'Separator' });

  // A submenu rather than three more rows: the top level stays short, and the
  // three sizes are one obvious group.
  const sizeMenu = await Submenu.new({
    id: 'size',
    text: 'Size',
    items: sizes.map((entry) => entry.item),
  });

  const startup = await CheckMenuItem.new({
    id: 'startup',
    text: 'Start at login',
    checked: false,
    action: () => options.onToggleStartup(),
  });

  const quit = await MenuItem.new({
    id: 'quit',
    text: 'Quit Wisp',
    action: () => options.onQuit(),
  });

  const menu = await Menu.new({
    items: [
      settingsItem,
      belowSettings,
      remindMenu,
      doMenu,
      aboveColours,
      ...personalities.map((entry) => entry.item),
      ...colours.map((entry) => entry.item),
      aboveSizes,
      sizeMenu,
      startup,
      aboveQuit,
      quit,
    ],
  });

  return {
    async open(state: MenuState): Promise<void> {
      const checks = [
        ...personalities.map((entry) => entry.item.setChecked(entry.id === state.personality)),
        ...colours.map((entry) => entry.item.setChecked(entry.id === state.colour)),
        ...sizes.map((entry) => entry.item.setChecked(entry.id === state.size)),
      ];
      // An unreadable setting leaves the check alone rather than claiming the
      // entry is off while the system may still be starting Wisp.
      if (state.startsAtLogin !== null) checks.push(startup.setChecked(state.startsAtLogin));
      await Promise.all(checks);
      await menu.popup();
    },
    async dispose(): Promise<void> {
      await menu.close();
    },
  };
}
