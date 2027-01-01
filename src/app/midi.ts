// Browser MIDI: finds the MIDImix, listens to it and drives its lamps. Any other keyboard only moves the root.
export interface MidiHandlers { console(data: Uint8Array): void; note(note: number): void; connection(state: 'connected' | 'absent' | 'refused' | 'unsupported'): void; lamps(): Map<number, boolean> }

const isMidimix = (p: MIDIPort) => /midi ?mix/i.test(p.name ?? '');

export class Midi {
  private access: MIDIAccess | null = null;
  private output: MIDIOutput | null = null;
  private lit = new Map<number, boolean>();
  private on: MidiHandlers;
  constructor(handlers: MidiHandlers) { this.on = handlers; }

  async open() {
    if (this.access) return;
    if (!navigator.requestMIDIAccess) return this.on.connection('unsupported');
    try { this.access = await navigator.requestMIDIAccess(); } catch { return this.on.connection('refused'); }
    this.access.onstatechange = () => this.scan();
    this.scan();
  }

  private scan() {
    let found = false;
    for (const input of this.access!.inputs.values()) {
      if (input.state !== 'connected') continue;
      const console = isMidimix(input);
      found ||= console;
      input.onmidimessage = ({ data }) => {
        if (!data) return;
        if (console) { this.on.console(data); if ((data[0]! & 0xf0) !== 0xb0) this.refresh(true); }
        else if ((data[0]! & 0xf0) === 0x90 && data[2]! > 0) this.on.note(data[1]!);
      };
    }
    this.output = [...this.access!.outputs.values()].find((o) => isMidimix(o) && o.state === 'connected') ?? null;
    this.on.connection(found ? 'connected' : 'absent');
    this.refresh(true);
  }

  /** Sends the lamps that changed; all of them after a button, which may have touched its own lamp. */
  refresh(all = false) {
    if (!this.output) return;
    for (const [note, lit] of this.on.lamps()) {
      if (!all && this.lit.get(note) === lit) continue;
      this.lit.set(note, lit);
      this.output.send([0x90, note, lit ? 127 : 0]);
    }
  }
}
