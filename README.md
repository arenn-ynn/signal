# THE SIGNAL
### AN EXPERIMENT IN RECEPTION

A small, strange, atmospheric browser game. Five chapters, one facility, one question: *who is sending the signal?*

Built with plain HTML5, CSS3, vanilla JavaScript and the Canvas API. No frameworks, no build step, no external assets or libraries. All sound is synthesised at runtime with the Web Audio API.

---

## 1. Personalize it (the only file you need to edit)

Open **`config.js`** in any text editor:

```js
export const CONFIG = {
    recipientName: "RECIPIENT",
    personalMessage: `
Your message here.

Paragraphs, line breaks and blank lines are kept exactly as typed.
    `,
    finalSignature: "SENDER",
    relationshipDate: "",
    additionalMessage: ""
};
```

| Field | What it does |
|---|---|
| `recipientName` | Shown on its own line above the message in the final transmission. `""` hides it. |
| `personalMessage` | The message. Shown word for word, typed out like an incoming transmission. Paragraph breaks and line spacing are preserved. Use a backtick template string (as above) so you can write several lines. |
| `finalSignature` | Shown after the message. `""` hides it. |
| `relationshipDate` | Optional. Shown exactly as you write it, under the signature (for example `"12.03.2023"`). `""` hides it. |
| `additionalMessage` | Optional. Shown exactly as written, after the main message and before the signature. `""` hides it. |

Notes

- Nothing else in the project contains personal text. You never need to touch `game.js`, `index.html` or `style.css`.
- The text is read from `config.js` when the final transmission starts. It is **not** stored in localStorage, and restarting the game never resets `config.js`.
- Leave a backtick (`` ` ``) or `${` out of your message, or write them as `\`` and `\${`.
- Until you edit it, the game shows a neutral placeholder.
- After editing, save the file and reload the page (use a hard refresh, Ctrl/Cmd + Shift + R, if you see the old text).
- You can jump straight to the ending to check your text: play the game once through, or open the game with `?debug` in the address bar and run this in the browser console:
  `__SIGNAL__.loadLevel(4); __SIGNAL__.S.mode='play'; __SIGNAL__.G.cutscene('ending')`

---

## 2. Run it locally

The game uses ES modules, which browsers refuse to load from a `file://` address. Serve the folder over HTTP instead:

```bash
cd THE-SIGNAL
python3 -m http.server 8000      # then open http://localhost:8000
# or:  npx serve .
```

Any static server works.

## 3. Deploy it

It is a fully static site: no build command, no server code.

**Vercel**
1. Put the folder in a Git repository and push it to GitHub, or run `npx vercel` inside the folder.
2. Framework preset: **Other**. Build command: *(none)*. Output directory: `.` (the project root).

**GitHub Pages**
1. Push the folder contents (with `index.html` at the repository root) to a GitHub repository.
2. Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.

**Netlify / Cloudflare Pages / any static host**: upload the folder as it is.

To change the message later, edit `config.js` and redeploy.

---

## 4. Controls

| Key | Action |
|---|---|
| `W A S D` / arrow keys | Move |
| `SPACE` | Emit signal |
| `E` | Interact |
| `ESC` | Pause (audio, reduced effects, restart) |

On touch devices an on-screen pad, a signal button and an interact button appear.
Terminals: `E` / `Enter` completes the text, then closes it. `↑ ↓ ← →` and `E` operate puzzle terminals.

The **FX** button (top right, also in the pause menu and on the title screen) turns on *reduced effects*: no per-pixel fisheye, dither or grain pass, no camera shake. Use it on weak devices. The **AUDIO** button mutes everything.

Progress is saved automatically at each chapter in `localStorage`. Refreshing keeps your chapter. *Pause → Restart* asks for confirmation and then erases progress (never `config.js`).

---

## 5. How it is built

```
THE-SIGNAL/
├── index.html        page shell and all UI markup
├── style.css         interface styling
├── game.js           main loop, simulation, flow, cutscenes
├── config.js         YOUR personal content (only file to edit)
├── src/
│   ├── levels.js     five chapters: maps, objects, puzzle logic
│   ├── render.js     procedural textures, pixel helpers, fisheye/dither/grain pass
│   ├── draw.js       scene drawing (darkness, reveals, objects, entity)
│   ├── audio.js      procedural Web Audio sound design
│   ├── ui.js         in-game terminal (typewriter, ordering puzzle, keypad)
│   └── ending.js     the final transmission (the only reader of config.js)
├── assets/
│   ├── textures/     (empty: all textures are generated at runtime)
│   └── audio/        (empty: all audio is synthesised at runtime)
└── README.md
```

- **Two clocks.** Game logic and input run on a fixed 60 Hz step. The visible world is redrawn at 15 Hz into a 384×216 buffer, so the stepped look is deliberate and input never lags.
- **Fisheye.** Every world frame goes through a per-pixel radial remap whose strength changes with movement, signals, nearby machinery and story events, then nearest-neighbour dither and grain. The buffer is scaled with `image-rendering: pixelated`. Text and interface stay crisp DOM.
- **The 17-second rule is real.** Every position is recorded 30 times a second. The entity is placed where you stood 17 seconds earlier. It presses plates. Every signal you emit returns as a second pulse, 17 seconds later, from the same spot.

---

## 6. Spoiler-free hints

If you are stuck, the game will quietly offer a hint after a while. If you want to check the solutions: stop reading here. Spoilers follow.

<details>
<summary>Walkthrough (spoilers)</summary>

1. **I — Initialization.** Emit near the walls to open hidden alcoves; touch the three symbols (E). Go east through the hidden corridor to the receiver, emit next to it and wait: it only answers the *returning* pulse (17 s later). Read the terminal, take the hatch.
2. **II — The Echo.** The entity repeats your path 17 s late. Step on the first plate, walk to the door, wait: the entity will hold the plate. For the two-plate gate, stand on one plate, walk to the other and wait until the entity reaches the first.
3. **III — The Archive.** Emit along the aisles to find four fragments (stamps 17, 34, 51, 85). At the index, put the lines in order. The stamps rise by 17: the missing one is **68**, entered on the vault keypad.
4. **IV — The Source.** Emit in the chamber: a ring of glyphs appears on the floor. Read one turn clockwise from the top (triangle, square, circle) and touch the pedestals in that order, then use the machine.
5. **V — Reception.** Read the terminal, arm the receiver, emit beside it and wait for the answer.

</details>
