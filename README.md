# Bourdon

**Hold one note. Stay a while.** A drone instrument that runs in your browser.

![Bourdon, a drone instrument with a worn dark front between two walnut cheeks](public/preview.jpg)

Six voices tuned around one root, an echo, a reverb, a drum grid, and no hurry at all. The sound is computed live on your device: only the piano of the skanks is recorded, and nothing is sent to a server.

- **Eight sound sources**: saw, organ, string, air, bowl, reed, choir, hum
- **Pure or equal tuning**, with beating you can set between voices
- **Eight scenes** that cross into each other over up to three minutes, and that you can share as a link
- **Six skanks** for dub and steppers: grand piano, tonewheel organ with its turning cabinet, and four synth stabs, in time with the drums, each one with its own phaser, flanger, chorus, pan or wah, and a dub echo and a spring reverb of their own
- **Autopilot**, which lets the sound wander by itself for hours
- **WAV recording**, 24-bit stereo
- **Tape**: every recording also keeps your gestures. Replay it on the instrument, take a control back while it plays, overdub it, chain takes into a playlist, edit its gestures on a timeline, export it as a file, or turn it into a WAV without playing it
- **Akai MIDImix** support with its factory settings (Chrome or Edge), and mouse, touch or keyboard everywhere else

## Drone meets dub

The drone holds the room, the skanks strike on top of it, in the same tuning. **[Open the steppers scene](https://bourdon.yoandev.co/play/#s=BApTdGVwcGEgZHVifVYUszZmB1BEABM1MKgAHmoUYAJmQiacmaTNDUYABlaMyzO_8ImqTMkzBToAAZWgAzMzMqjacABM2PezME1lwszGZqrOhAATMGaQAA6-Znmb_-rWuGZkzBwEAAx6MzCAAAAHMwAAYxjHFzOMyE9azMNmUzYDNbMw2ZMzZM2ZnZkr_3MwoAX_2ZvMyM0BiOzMABozEAANM2ZgAG5mTMBw6zMABIAGZgPB2Zz1gzNmYNZmZlSjyPX_xmTM2ZuZjAABIQyogBQcKC7sZoAAzN0WMyWqmZ7IzPUiMyRWqIilikFCkUBSCgFCYpBQpFAUgoBQmUikUikcApAACkEoAUgABSCUAAHJxOJxOE4nE43CcTicThOJxONwK8c)** to hear it, or build your own:

1. Pick a scene, for instance Ritual, and set Tempo to 140. Do this first: a factory scene turns the skanks off.
2. On the **Skank** page, raise Piano on the Backbeat rhythm, then Organ on Bubble, which plays an octave lower. Chord and Length are in the wooden bar.
3. Turn **Tone**: it opens the filter, gives the piano its bite and speeds up the organ's turning cabinet.
4. On the **Dub** page, set Mod to Phaser on the piano, then adjust Rate and Depth.
5. Press **Throw** to send one chord into the echo. Hold keeps the repeats going round.
6. Press **Crash** to bang on the spring reverb.

On these two pages, strips 7 and 8 are the echo and the spring of the skanks alone. Everywhere else, they are the echo and the reverb of the drones.

## Run it

You need Node.js 24.

```sh
npm install
npm run dev      # http://localhost:4321 (home page), /play (instrument)
npm test         # sound engine, scenes, autopilot, MIDImix
npm run build    # static site in dist/
```

Browsers only allow the sound engine on `localhost` or over https.

## Keyboard

| Key | What it does |
|---|---|
| Space | Start or stop the sound |
| A W S E D F T G Y H U J | Root note, as on a piano (by position, whatever the layout) |
| 1 to 6 | Mute a voice |
| Shift + 1 to 8 | Go to a scene |
| B | Tap the tempo |
| P | Autopilot |
| R | Record |
| L | Replay the last take or playlist |
| N | Next take of the playlist |
| C | Give back to the take what you have touched |
| O | Overdub |
| X | Full screen |

## How it is made

| Folder | Contents |
|---|---|
| `src/engine/` | The sound engine: plain TypeScript in an AudioWorklet, no audio library |
| `src/app/` | The instrument: values, scenes, autopilot, takes, MIDI, sharing |
| `src/pages/`, `src/components/` | The two pages, in Astro and Tailwind |
| `tests/` | Tests that also listen to the engine: levels, tuning, silence |
| `art/` | Python and Blender scripts that draw the front and photograph it |

`PRD.md` holds the full design, in French.

To host your own copy, set its address in the `SITE` variable when you build: links and preview images depend on it.

## License

The code is under the [MIT license](LICENSE). Some images in `src/assets/` were made with an image generator (Google's Nano Banana), then reworked; the others are drawn or rendered by the scripts in `art/`. The piano of the skanks, `src/assets/piano.flac`, is cut from the [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm, under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/): thirteen notes, shortened and levelled by `art/piano.mjs`. The fonts (Jost, Michroma, Covered By Your Grace) come from npm under the SIL Open Font License.

Bourdon is an independent project, not affiliated with Akai Professional. Made by [YoanDev](https://yoandev.co).
