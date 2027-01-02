// What Bourdon says of itself to search engines, answer engines and social networks. One place, so that they all tell the same story.
import { FACTORY } from './scenes.ts';

export const TITLE = 'Bourdon, a drone instrument in your browser';
export const ABOUT = 'Play slow, endless drone music in your browser: six voices, eight scenes, an autopilot and MIDImix control. Free, with nothing to install.';
export const PLAY_TITLE = 'Play Bourdon: drone music, live in your browser';
export const PLAY_ABOUT = 'Open it, click once, and a drone begins. Six voices to shape with the mouse, a finger or an Akai MIDImix. Nothing to install.';

export const MAKER = { '@type': 'Organization', '@id': 'https://yoandev.co/#maker', name: 'YoanDev', url: 'https://yoandev.co' };
/** Shown on the home page as well: search engines only accept answers that visitors can read. */
export const QUESTIONS = [
  ['What is drone music?', 'Music made of notes that are held for a very long time. Little seems to happen, until you hear how much moves inside the sound: voices that beat against each other, a tone that opens, a room that fills. The tanpura, the hurdy-gurdy and the organ have all been used this way.'],
  ['What does “bourdon” mean?', 'It is the French word for a drone: the low note that goes on under a melody, as on a hurdy-gurdy or a bagpipe.'],
  ['Do I need a MIDI controller?', 'No. The mouse, a finger or the computer keyboard play everything. If you own an Akai MIDImix, Bourdon follows its layout and works with its factory settings, in Chrome or Edge.'],
  ['Does it work on a phone?', 'Yes. The same instrument folds into three views, and the porthole becomes a pad for your finger.'],
  ['Can it play by itself?', 'Yes. Autopilot turns the controls slowly, a few at a time, for as long as you leave it on. What you touch stays yours for a few minutes before it moves on.'],
  ['Can I mix drone and dub?', 'Yes. The Skank page strikes chords over the drone, in time with the drums, and the Dub page adds a phaser, an echo on the beat and a spring. Piano on Backbeat at 140 BPM is a good start.'],
  ['Can I record what I play?', 'Yes. Press Record and you get a 24-bit stereo WAV file, up to about four hours long. It is made on your own device.'],
  ['Can I replay or edit a session?', 'Yes. A recording also keeps your gestures, as a take on the Tape page. Replay it on the instrument and take a control back while it plays, chain takes into a playlist, or edit the gestures on a timeline, on a large screen. A take can be saved as a file that someone else can open and play.'],
  ['Is anything sent to a server?', 'No sound and no settings. The engine runs on your device and your scenes stay in your browser. When you share one, the whole scene is written in the link itself.'],
] as const;

/** Structured data for the home page. */
export const graph = (site: URL) => {
  const at = (path: string) => new URL(path, site).href;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': at('/#site'), name: 'Bourdon', url: at('/'), description: ABOUT, inLanguage: 'en', publisher: MAKER },
      app(site),
      { '@type': 'FAQPage', '@id': at('/#questions'), isPartOf: { '@id': at('/#site') }, mainEntity: QUESTIONS.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })) },
    ],
  };
};
export const app = (site: URL) => ({
  '@type': 'WebApplication', '@id': new URL('/#app', site).href, name: 'Bourdon', url: new URL('/play/', site).href, description: ABOUT,
  applicationCategory: 'MultimediaApplication', applicationSubCategory: 'Drone synthesizer', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript and Web Audio. MIDI control requires Chrome or Edge.',
  author: MAKER, inLanguage: 'en', isAccessibleForFree: true, offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' },
  image: new URL('/preview.jpg', site).href, screenshot: new URL('/preview-play.jpg', site).href,
  featureList: ['Six drone voices with eight sound sources: saw, organ, string, air, bowl, reed, choir and hum', 'Pure or equal tuning, with adjustable beating between voices', 'Eight scenes that cross into each other over up to three minutes', 'Autopilot that evolves the sound by itself', 'Echo, reverb with freeze and shimmer, drums and sub bass', 'Six skank stabs for dub, from a grand piano to a tonewheel organ with its turning cabinet, struck in time and thrown into the echo', 'Phaser, flanger, chorus, pan or wah on each skank, with a tempo-synced dub echo and a spring reverb', 'WAV recording, 24-bit stereo', 'Takes that keep the gestures of a session, to replay, overdub, chain into playlists, edit on a timeline and share as files', 'Scenes shared as links, with no upload', 'Akai MIDImix control with its factory settings'],
});

/** The same in plain text, for language models: /llms.txt. */
export const plain = (site: URL) => `# Bourdon

> ${ABOUT}

Bourdon is a web instrument for drone music, played live: the sound is computed on the visitor's device, and the only recording in it is the piano of the skanks (Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0). It runs in a browser on a computer or a phone.

## Pages

- [Home](${new URL('/', site).href}): what it is, with the eight scenes playing live
- [The instrument](${new URL('/play/', site).href}): the full instrument, ready to play

## Features

${app(site).featureList.map((x) => `- ${x}`).join('\n')}

## Scenes

${FACTORY.map((s) => `- ${s.name}: ${s.about}`).join('\n')}

## Questions

${QUESTIONS.map(([q, a]) => `### ${q}\n\n${a}`).join('\n\n')}

Made by YoanDev (https://yoandev.co). Bourdon is an independent project, not affiliated with Akai Professional.
`;
