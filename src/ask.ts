/**
 * The request popover: a small bubble-shaped window that opens above Wisp when
 * he is clicked. Enter sends the request to the pet, Esc or losing focus puts
 * it away. It never widens his own window, so he stays the size he always is.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import './ask.css';
import { loadSettings } from './settings';
import { createTheme } from './theme';

const input = document.getElementById('ask-input') as HTMLInputElement;

void loadSettings().then((settings) => createTheme(settings.theme));

input.focus();

async function close(): Promise<void> {
  input.value = '';
  if (isTauri()) await invoke('hide_ask');
}

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    const text = input.value.trim();
    void close().then(() => {
      if (text.length > 0 && isTauri()) void emit('wisp:request', text);
    });
  } else if (event.key === 'Escape') {
    event.preventDefault();
    void close();
  }
});

if (isTauri()) {
  void getCurrentWindow().onFocusChanged(({ payload: focused }) => {
    if (!focused) void close();
  });
}
