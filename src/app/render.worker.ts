// Runs `render` away from the page, which goes on playing.
import type { Key } from '../engine/keys.ts';
import { render } from './render.ts';
import type { Part } from './reel.ts';

const port = self as unknown as { onmessage: (e: MessageEvent<{ parts: Part[]; piano: Key[] | null; hold: number }>) => void; postMessage(x: Rendered, transfer: Transferable[]): void };
export interface Rendered { pcm: Uint8Array<ArrayBuffer>; done: number }
port.onmessage = ({ data }) => render(data.parts, data.piano, (pcm, done) => port.postMessage({ pcm, done }, [pcm.buffer]), data.hold);
