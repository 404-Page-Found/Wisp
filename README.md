# Wisp

Wisp is a small desktop companion built with Tauri 2 and TypeScript, for Windows, macOS and Linux. It is a frameless, transparent, always-on-top window that holds nothing but the wisp itself: a round orb that breathes, blinks, hops, strolls, watches the cursor and trails four drifting embers. He speaks from a bubble above his head, and everything about how he looks and behaves lives in a settings window of its own.

The character is drawn in code (inline SVG plus CSS animation), so it changes colour instantly and never reloads an image. The seven illustrations in `assets/mascot/` are the source art the vector character was matched to.

Where it is going is in [ROADMAP.md](ROADMAP.md).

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
- **Right-click** for the quick path: Settings…, Remind me (5, 15 or 30 minutes, or an hour), how lively he is (Calm or Lively), the colourways (red, orange, yellow, green, blue, purple, pink), his size (Small, Medium, Large), whether he starts with your computer, and Quit. In a plain browser there is no native menu, so the browser's own menu is left alone.
- **Settings…** opens a normal window with the same choices plus the things that need more room: the three bubble styles, the theme, and a live preview of the character with a sample bubble. Every change applies immediately, without a restart.
- **The tray icon** is the way back to him when he is not where you left him, and the only way to quit him without Task Manager. Right-click it for Settings…, What Wisp knows, Reminders and Quit Wisp; a left click opens the settings window. Its second tab, **What Wisp knows**, is the record of what he has noticed and the switches that decide how much he may notice.
- **First run** asks one question, in cards: Lively or Calm. The window grows for the question and shrinks back to his size afterwards.
- The chosen colour, personality, size, bubble style and theme are remembered between launches, and so is the spot you dragged him to.

## What he does

Lively is the default. On top of the breathing, the blinking and the four drifting embers:

- **Little hops.** Every 9 to 22 seconds he hops twice, a few pixels each time, with a pause between.
- **Short strolls.** Every 24 to 58 seconds he shuffles 9 to 18 pixels to one side, leans into it, stays there for a few seconds and walks back.
- **Strolling across the desktop.** Every minute or so he picks up and walks 24 to 72 pixels in some direction, sideways more often than up or down, and the window goes with him. He stays on the monitor he is on and stops at its edge rather than stepping onto another screen. A press, a drag, reduce-motion or Calm all stop it.
- **Walking into the edge.** Every 38 to 82 seconds he walks until he is pressed against the window's edge, squashes flat against it, and wanders back. The edge he bumps is his own window's side, so nothing moves on screen while he does it.
- **Walking along a screen edge.** Every minute and a half to three minutes, if he is already sitting against the top or bottom of a screen, he walks 40 to 130 pixels along it, leaning into the step, and stops. His window moves with him, which is the one time it moves on its own: he only walks an edge he is already on, never across the middle of the screen, and he bumps and turns back when he runs out of edge. A press on him, a drag, reduce-motion or Calm all stop it.
- **Curious glances.** His pupils follow the cursor, from wherever it is on screen, and drift back to the middle when it is close enough to be on his face. Every 14 to 30 seconds he looks at something else for a moment, then back.
- **Noticing the app you are in.** When you switch to a different app he hops, swings his eyes over and lets the embers flare. He reads the app's process name only, never a window title or a file name, and on a platform where that cannot be read he simply does not react.
- **A spin when poked.** A still click turns him a full circle, once, with a slight lean into the turn.
- **Embers flaring when excited.** A poke or a colour change brightens the embers, throws a few sparks and brings up the soft glow behind him for about a second.
- **A sleepy droop when nobody is around.** After five minutes with the cursor still, he sags, his eyelids come down, the embers dim and he stops hopping and strolling. The next cursor movement wakes him with a small stretch.

**Calm** keeps the breathing, the blinking, the embers, an occasional slow glance and the sleepy droop (he wakes from it without the stretch). Hops, strolls, the edge walk, following the cursor and the spin are off; a poke gets a small squash instead of a spin, and an app switch gets the glance alone.

With the system's reduce-motion setting on, none of it runs: no timers, no cursor polling and no animations, so he holds still. The fade-in and the colour cross-fade stay, because they are what makes the first frame and a colour change look right.

Every hop and stroll happens inside his own window, so the animations never carry him anywhere. The window itself moves only when you drag him or change his size, and it opens where you left it.

## The bubble

He says things from a balloon above his head: a hello when he starts, and the occasional line when he is poked. While a bubble is up the character shifts down nine pixels to make room for it, so a line never covers his face and the window never has to grow.

Every line comes with the face that says it, and the face comes down with the line. There are five: a resting face, happy (a wide grin and fuller eyes), curious (a tilt of the crest), surprised (a round mouth and wide eyes) and sleepy (his shut-eye droop and a flat mouth).

There are three styles, chosen in the settings window and previewed there on a little desktop:

- **Soft cream.** Warm paper with a small tail and a soft shadow. The default.
- **Comic ink.** A hard outline and a hard shadow, the way a comic balloon sits.
- **Thought dots.** A round balloon with a trail of dots instead of a tail. A style, not a meaning: it is not reserved for thinking.

All three come in a light and a dark skin. Dark is warm charcoal rather than neutral grey, so a bubble at night belongs with the art, and it carries a faint rim so it does not vanish into a dark desktop. The theme setting is Light, Dark or Follow system, and Follow system keeps following while the app runs.

## The settings window

A second Tauri window, with normal window chrome, opened from the right-click menu. Colour swatches, size, the three bubble styles as cards with a sample of each, theme and the startup toggle on the left; the personality cards and a live preview on the right, with the version and Quit underneath.

The preview is the character itself, in the chosen colourway, with a sample bubble in the chosen style, so a choice is visible before the window is closed. The settings window and the pet talk over one Tauri event: a change in either one reaches the other immediately, and neither writes a change the other has to undo.

A second tab, **What Wisp knows**, is described under what he remembers, and a third, **Reminders**, under what he holds for you.

## What he remembers

Two facts and no more: when, and the app that was in front. A change is written to `observations.jsonl` in the app's own data directory, pruned to thirty days, and never sent anywhere, because the app still has no network code at all.

The **What Wisp knows** tab shows it back: the hours he has seen you working, the apps you live in with the time spent in each, and how much is being kept. Two switches sit next to it. **Window titles** is off by default and adds the title bar's text to the record when it changes apps. **What is in your files** is the deeper rung, off by default, and there is nothing behind it yet. **Forget everything** deletes the file, in two presses so a stray click cannot do it.

He uses it for small things, and only small things: if you were working within the last ten minutes he says nothing when he opens, and otherwise he greets you with the app he last saw you in ("Back to Code."). No model reads the file, and nothing he does with it interrupts what you are doing.

## What he holds for you

Three kinds of small thing, kept in `tasks.json` beside the settings file, so they survive a restart:

- **Reminders.** A line of your own, said at a time you pick: 5, 15 or 30 minutes, an hour, or a clock time. The bubble stays up until you click him, capped at five minutes, because a reminder that fades while you are looking away is not a reminder.
- **Timers.** The same wait with nothing to say, so he says "Time is up." instead. The right-click menu's **Remind me** submenu sets one in two clicks and never opens a window.
- **Watch this.** A file or a folder he looks at every thirty seconds. When it changes he says so with the curious face. He compares the size and the modification time, so he knows that something changed without reading what is inside, and a path that is not there is left alone rather than reported.

Every kind lands with its own face: a reminder is happy, a timer finishing is surprised, a changed file is curious. The **Reminders** tab lists what is running with a cancel on each row, and adds the two kinds that need typing: a reminder with your own words, and a path to watch.

## What he can do

A small, fixed catalogue of things he can do for Page, off until switched on in the **What he can do** tab. Every one is an operation the operating system already has, named in advance: nothing takes a coordinate, reads the screen or decides anything.

- **Open an app, a file or a folder.** The path Page types. He opens exactly that and does not go looking.
- **Play and pause.** The media key your keyboard sends, so it plays whatever is playing.
- **Volume up, down and mute.** The system volume keys, one step at a time.
- **A screenshot**, saved to Pictures and never sent anywhere. This one he asks about first: he says what he is about to do and waits to be clicked, and anything that is not a click - Esc, twenty seconds, a second question - is a no.

The catalogue is in the right-click menu too, under **Do something**. An action switched off is refused in his bubble rather than silently doing nothing. While he does one he looks different (the crest flattens, the embers come up bright), so it is never ambiguous that he is driving, and a click on him or Esc stops him at once.

Everything he does is written to `actions.jsonl` beside the other records, pruned to thirty days, and shown under **What he has done** on the What Wisp knows page. The deny list is absolute: password managers, banking, terminal or shell, system settings and his own vault. The always-ask list is passwords, card numbers, paying, deleting, sending, installing and security settings; none of those is wired up yet, and when they are they go through the same question.

## Comforts

- **He opens where you left him.** The window's spot is saved a moment after every drag and put back on the next launch. A spot that no longer exists, such as one on a monitor you have unplugged, is ignored and he starts centred instead.
- **Three sizes.** Small (92 px), Medium (120 px, the default) and Large (148 px), from the right-click menu or the settings window. The scale has come down twice, each time by one place: what used to be the middle size is now the largest, because even 176 took up more of the desktop than it should. He grows and shrinks around his middle, so he stays where he was on screen, and the character is drawn at any size rather than being scaled up as a picture.
- **Start at login.** A toggle in the settings window and a check item in the right-click menu, both writing the operating system's own autostart entry: a Run key on Windows, a LaunchAgent on macOS, a desktop autostart entry on Linux. The OS entry is the only record, so both surfaces always show what will actually happen.

In `npm run dev` in a plain browser the cursor is only visible while the pointer is over the window, because a page cannot read the global cursor position; the desktop app reads it from the window API. The foreground-app read is Windows, macOS and X11 Linux (Wayland does not let an app ask what has focus), so elsewhere he is quiet rather than wrong.

## Where things live

- `index.html` and `src/main.ts` wire the pet's window together: settings, bubble, picker, menu, drag, poke.
- `settings.html` and `src/settings-window.ts` are the settings window.
- `src/character.ts` is the character's markup, and `src/character.css` its paint and movement, so the pet, the picker and the preview are one drawing rather than three copies.
- `src/wisp.ts` is the living part: breathing, blinking, glances, hops, strolls, the edge walk, the spin, the flare, the droop and the reaction to a new app.
- `src/bubble.ts` and `src/bubble.css` are the balloon: the three styles, the two skins and how long a line stays up.
- `src/pack.ts` holds the character packs: a body (built-in SVG or a pack image) plus a face spec (eye positions and sizes, mouth anchor) in the 200-unit character box. `src/face.ts` draws the one live face (gaze, blink, moods, mouths, z's) from that spec, so a new pack is a body image and a face spec, not new animation code.
- `src/theme.ts` resolves Light, Dark and Follow system, and keeps following the system while the app runs.
- `src/picker.ts` is the first-run question.
- `src/focus.ts` asks which app is in front, and stays quiet where that cannot be read.
- `src/edges.ts` moves his window: a short stroll in any direction, and the walk along the screen edge he is sitting on.
- `src/memory.ts` is what he notices and what it adds up to: the record, the arithmetic behind the hours strip and the apps list, and forgetting it.
- `src/tasks.ts` is what he is holding: reminders, timers, the watches, and the arithmetic behind "in 12 min".
- `src/actions.ts` is the catalogue of things he can do, the record of what he has done, and the rule for which switch governs which action.
- `src/gaze.ts` is where the cursor is, from the window API or from pointer events in a browser.
- `src/colours.ts` holds the seven palettes, sampled from the mascot art.
- `src/personality.ts` holds Calm and Lively.
- `src/size.ts` holds the three window sizes.
- `src/placement.ts` saves and restores where the window sits, and resizes it around its middle.
- `src/startup.ts` reads and writes the operating system's start-at-login entry.
- `src/settings.ts` is the only place settings are read or written.
- `src-tauri/src/lib.rs` stores colour, personality, size, bubble style, theme, whether the first-run question has been answered, the two consent switches and the window position as `settings.json` in the platform app-data directory (`%APPDATA%\com.pagefound.wisp` on Windows), keeps the thirty days of observations in `observations.jsonl` beside it, opens the settings window, reads the foreground app's process name and title on Windows, and registers the autostart plugin.

## License

MIT. See [LICENSE](LICENSE).
