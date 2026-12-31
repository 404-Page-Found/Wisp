/**
 * Wisp's right-click menu: the seven colourways and Quit. Native menus come
 * from Tauri's core menu API, so they can extend past the small window.
 */
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem } from '@tauri-apps/api/menu';
import { COLOURWAYS, type ColourId } from './colours';

export interface ColourMenuOptions {
  readonly onColour: (colour: ColourId) => void;
  readonly onQuit: () => void;
}

export interface ColourMenu {
  open(current: ColourId): Promise<void>;
  dispose(): Promise<void>;
}

export async function createColourMenu(options: ColourMenuOptions): Promise<ColourMenu> {
  const entries = await Promise.all(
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

  const separator = await PredefinedMenuItem.new({ item: 'Separator' });
  const quit = await MenuItem.new({
    id: 'quit',
    text: 'Quit Wisp',
    action: () => options.onQuit(),
  });

  const menu = await Menu.new({
    items: [...entries.map((entry) => entry.item), separator, quit],
  });

  return {
    async open(current: ColourId): Promise<void> {
      await Promise.all(entries.map((entry) => entry.item.setChecked(entry.id === current)));
      await menu.popup();
    },
    async dispose(): Promise<void> {
      await menu.close();
    },
  };
}
