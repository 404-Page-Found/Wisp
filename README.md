# Wisp

Wisp is a small desktop companion built with Tauri 2 and TypeScript. It is a frameless, transparent, always-on-top window that holds nothing but the wisp itself: a round orb that breathes, blinks, hops, strolls, watches the cursor and trails four drifting embers.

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
- **Click** him, without dragging, for a poke.
- **Right-click** in the desktop app for how lively he is (Calm or Lively), the colourways (red, orange, yellow, green, blue, purple, pink) and Quit. In a plain browser there is no native menu, so the browser's own menu is left alone.
- The chosen colour and personality are remembered between launches.

## What he does

Lively is the default. On top of the breathing, the blinking and the four drifting embers:

- **Little hops.** Every 9 to 22 seconds he hops twice, a few pixels each time, with a pause between.
- **Short strolls.** Every 24 to 58 seconds he shuffles 9 to 18 pixels to one side, leans into it, stays there for a few seconds and walks back.
- **Curious glances.** His pupils follow the cursor, from wherever it is on screen, and drift back to the middle when it is close enough to be on his face. Every 14 to 30 seconds he looks at something else for a moment, then back.
- **A spin when poked.** A still click turns him a full circle, once, with a slight lean into the turn.
- **Embers flaring when excited.** A poke or a colour change brightens the embers, throws a few sparks and brings up the soft glow behind him for about a second.
- **A sleepy droop when nobody is around.** After five minutes with the cursor still, he sags, his eyelids come down, the embers dim and he stops hopping and strolling. The next cursor movement wakes him with a small stretch.

**Calm** keeps the breathing, the blinking, the embers, an occasional slow glance and the sleepy droop (he wakes from it without the stretch). Hops, strolls, following the cursor and the spin are off, and a poke gets a small squash instead of a spin.

With the system's reduce-motion setting on, none of it runs: no timers, no cursor polling and no animations, so he holds still. The fade-in and the colour cross-fade stay, because they are what makes the first frame and a colour change look right.

Every hop and stroll happens inside his own 240×240 window, so the animations never carry him anywhere. The window itself stays where it was left (it starts centred) and never moves on its own; there is no size, position or startup behaviour here.

In `npm run dev` in a plain browser the cursor is only visible while the pointer is over the window, because a page cannot read the global cursor position; the desktop app reads it from the window API.

## Where things live

- `src/main.ts` wires the window together: settings, menu, drag, poke.
- `src/wisp.ts` is the character: breathing, blinking, glances, hops, strolls, the spin, the flare and the droop.
- `src/gaze.ts` is where the cursor is, from the window API or from pointer events in a browser.
- `src/colours.ts` holds the seven palettes, sampled from the mascot art.
- `src/personality.ts` holds Calm and Lively.
- `src/settings.ts` is the only place settings are read or written.
- `src-tauri/src/lib.rs` stores them as `settings.json` in the platform app-data directory (`%APPDATA%\com.pagefound.wisp` on Windows).

## License

MIT. See [LICENSE](LICENSE).
