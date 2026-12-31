/**
 * Wisp's right-click menu: how lively he is, the seven colourways, how big he
 * is, whether he opens when Page signs in, and Quit. Native menus come from
 * Tauri's core menu API, so they can extend past the small window.
 */
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu } from '@tauri-apps/api/menu';
import { COLOURWAYS, type ColourId } from './colours';
import { PERSONALITIES, type Personality } from './personality';
import { SIZE_OPTIONS, type WispSize } from './size';

export interface WispMenuOptions {
  readonly onColour: (colour: ColourId) => void;
  readonly onPersonality: (personality: Personality) => void;
  readonly onSize: (size: WispSize) => void;
  readonly onToggleStartup: () => void;
  readonly onQuit: () => void;
}

export interface MenuState {
  readonly colour: ColourId;
  readonly personality: Personality;
  readonly size: WispSize;
  readonly startsAtLogin: boolean;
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
      ...personalities.map((entry) => entry.item),
      aboveColours,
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
      await Promise.all([
        ...personalities.map((entry) => entry.item.setChecked(entry.id === state.personality)),
        ...colours.map((entry) => entry.item.setChecked(entry.id === state.colour)),
        ...sizes.map((entry) => entry.item.setChecked(entry.id === state.size)),
        startup.setChecked(state.startsAtLogin),
      ]);
      await menu.popup();
    },
    async dispose(): Promise<void> {
      await menu.close();
    },
  };
}
