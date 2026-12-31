# Wisp

Wisp is a small desktop companion built with Tauri 2 and TypeScript. It is a frameless, transparent, always-on-top window that holds nothing but the wisp itself: a round orb that breathes, blinks, glances around, and trails four drifting embers.

The character is drawn in code (inline SVG plus CSS animation), so it changes colour instantly and never reloads an image. The seven illustrations in `assets/mascot/` are the source art the vector character was matched to.

## Requirements

Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system, including Rust and the platform's desktop dependencies. Node.js and npm are also required.

## Run locally

```sh
npm install
npm run tauri dev
```

To build the frontend only, run `npm run build`. To create a desktop bundle, run `npm run tauri build`.

## Using it

- **Drag** the wisp anywhere on screen.
- **Right-click** it for the colourways (red, orange, yellow, green, blue, purple, pink) and Quit.
- The chosen colour is remembered between launches.

## Where things live

- `src/main.ts` wires the window together: settings, menu, drag.
- `src/wisp.ts` is the character: breathing, blinking, glances, embers.
- `src/colours.ts` holds the seven palettes, sampled from the mascot art.
- `src/settings.ts` is the only place settings are read or written.
- `src-tauri/src/lib.rs` stores them as `settings.json` in the platform app-data directory (`%APPDATA%\com.pagefound.wisp` on Windows).

## License

MIT. See [LICENSE](LICENSE).
