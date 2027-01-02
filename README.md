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

## Tape: replay and edit a session

A **take** keeps your gestures, not the sound: where every control was, then everything that moved, and when. The instrument plays it again for real, so you can step in at any time.

**Record.** Press Record and play. If the sound is off, Record waits: pick a scene or press Power, and the take begins with the first note. Press it again and you get two things: the WAV file, and a take on the Tape page. Press **Replay** to hear the take; the controls move by themselves.

**Step in.** While a take plays, whatever you touch is yours and the rest goes on. **Return** gives it back to the take, softly. With **Overdub** on, what you touch replaces what the take did, in a copy: the original never changes. Overdub works on a single take, not in a playlist.

**Chain takes.** Under Tape > Playlists, choose what happens after each take, and over how many seconds:

| After a take | What happens |
|---|---|
| Morph | It melts into the next one, in time if both have a beat |
| Wait | Its last sound holds until you press Next |
| Stop | It fades out, and the next one waits for Next |

After the last take, the sound holds or stops.

**Edit.** On a large screen, Tape > Takes > Edit opens the take on a timeline. Only what moved is shown; click the name of a track to unfold its curves.

- Drag across the tracks to select, then drag the selection to move it, or hold Alt to copy it. Clicking a scene selects everything that moved while it came in.
- Copy, paste, erase, smooth or stretch the selection, or cut that time out of every track.
- Draw on an unfolded curve, or raise and lower the selected ones with the up and down arrows.
- Set the grid to a quarter of a beat, a beat or a bar, and **Align hits** brings throws and strikes onto it.
- Change the tempo: what was struck stays on its beat, and fades last as long as before.

Space plays the edited version. Nothing is written before **Save**, which also changes the take in its playlists; **Save a copy** keeps the original. The drum grid can be moved and copied here, but its steps cannot be edited.

**Share.** Export gives a `.bourdon` file, for one take or a playlist with all its takes; Import opens it on any computer or phone. WAV makes a sound file without playing the take.

Takes stay in your browser, and clearing the site's data removes them: export the ones you care about. A replay is the same performance, not the same file to the last bit. The WAV is the exact record.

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
| R | Record; with the sound off, wait for it to begin |
| L | Replay the last take or playlist |
| N | Next take of the playlist |
| C | Give back to the take what you have touched |
| O | Overdub |
| X | Full screen |

**Silence** fades everything out and mutes the voices. **Reset** goes further: every control as it came and every level at zero, echo and reverb included. Your volume and your scenes stay, and pressing it again within twelve seconds brings everything back.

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
