# Roadmap

Wisp's plan, agreed with Page on 31 December 2026. It is a shape rather than a
schedule: a phase is finished when everything in it works, not when a date
arrives.

## The stack

Tauri 2 and TypeScript, MIT licensed. Windows, macOS and Linux are the three
supported platforms, and all three are built by CI on every push. macOS and
Linux are build-verified only: CI compiles and packages them, and nobody has run
them on real hardware yet, so treat what they do there as untested until someone
does. The reaction to the app you switch to is implemented on all three: the
foreground process name on Windows, the frontmost application on macOS, and the
active window's class on Linux (X11; Wayland does not say). Window titles are on
Windows and X11.

## What Wisp is for

Three things, in the order they matter:

- **Aliveness.** It should feel like something is in there, without ever getting
  in the way.
- **Knowing you.** It notices how you work and remembers it, on your terms.
- **Handoff.** It carries the small things you would otherwise be holding: a
  reminder, a timer, something to watch.

It talks and emotes both. Every line it says arrives with a face to go with it.

## 1. Foundation

The body, and the plumbing that keeps it on screen.

- A Tauri scaffold and a transparent, frameless window that stays on top
- The character, drawn in code so it can change colour and size without reloading
- A bubble for it to speak from
- Dragging it where you want it
- Screen-edge behaviour: bumping the edges and walking along them

## 2. Aliveness

The difference between a picture and a pet.

- Idle wandering
- Reactions: to a poke, to the cursor, to the window you are working in
- Sleep and wake
- Thought bubbles, with an expression attached to every line
- Personality presets, chosen at first run

## 3. Knowing you

The part that makes it yours rather than a generic pet.

- A local memory of observed facts: your hours, the apps you live in, the things
  you come back to
- Tiered consent for what it may watch. Time and the active app are free; window
  titles and file names are opt-in; anything deeper is a deliberate toggle you
  can revoke
- A visible "what Wisp knows about you" page
- Rule-based behaviour, so it never misbehaves offline and never surprises you
- An LLM for the words and for the learning summaries, never for the behaviour
- A personality that starts from the preset you picked and shifts as it learns

## 4. Handoff tasks

The reason to leave it running.

- Reminders
- Timers
- Watch this: keep an eye on something and say when it changes
- Quick actions, all of it through the bubble

## 5. Creatures

- More pets
- Skins
- Customization

## AI

Bring your own key: the ten most common providers plus a custom endpoint, from
launch. Everything except the words works with no network at all, just quieter.

## Where this stands

A reading of `main` on 2 January 2027. The README is the living record of what
exists; this table is only a summary of it.

| Phase | State |
| --- | --- |
| 1. Foundation | Done. Scaffold, character, drag and poke, the bubble with three styles and two skins, and a window he moves himself: a short stroll across the desktop every minute or so, staying on his monitor, and a walk along the top or bottom edge when he is already parked on one. |
| 2. Aliveness | Done. Wandering, reactions to a poke, the cursor and the app you are in, sleep and wake, the bubble, the first-run personality picker, and a face for every line. The app reaction reads the process name only. |
| 3. Knowing you | Partial. A local record of when and which app was in front, thirty days of it, with the page that shows it back and the two switches that decide whether titles and file names join it. No file contents behind the deeper switch yet, no LLM, and the personality does not shift as it learns. |
| 4. Handoff tasks | In two halves. The first is done: reminders, timers and Watch this, from the right-click menu and the Reminders tab. The second is computer use, redefined by Page on 2 January: doing the work, not just holding it. Layer 1 (his own windows) and layer 2 (named actions in named apps: open, media keys, volume, screenshot) are in on all three platforms, with the master switch, the ask-first question, the driving look and the action log. Layer 3, free-form computer use, is in progress. |
| 5. Creatures | Partial. Seven colourways and three sizes. No other pets, no skins. |
| AI | Not started. Offline works because there is no AI yet. |
