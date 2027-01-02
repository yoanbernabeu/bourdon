// Runs `render` away from the page, which goes on playing.
import type { Key } from '../engine/keys.ts';
import { render } from './render.ts';
import type { Take } from './reel.ts';

const port = self as unknown as { onmessage: (e: MessageEvent<{ take: Take; piano: Key[] | null }>) => void; postMessage(x: Rendered, transfer: Transferable[]): void };
export interface Rendered { pcm: Uint8Array<ArrayBuffer>; done: number }
port.onmessage = ({ data }) => render(data.take, data.piano, (pcm, done) => port.postMessage({ pcm, done }, [pcm.buffer]));
