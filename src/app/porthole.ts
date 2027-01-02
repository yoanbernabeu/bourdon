// Six rings around a sun, one per voice. A ring's waves follow its note (an octave up, twice as many); its two
// strands slide over each other at the speed of the voice's beating, so what you see is what you hear.
import { MOVES, VOICES, type EngineSettings, type Meters } from '../engine/settings.ts';

// The rhythm shows too: the kick swells the sun, the sub girds it, the tom sends a ring out, metal throws rays, noise sparks, the skanks flash on the rim.
const COLORS = ['#e4572e', '#e96f31', '#ee8a35', '#f2a93b', '#f5c566', '#f3e2b0'];

export function porthole(canvas: HTMLCanvasElement, settings: () => EngineSettings, meters: () => Meters, on: () => boolean) {
  const g = canvas.getContext('2d')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const slide = new Float64Array(VOICES), spin = new Float64Array(VOICES), swell = new Float64Array(VOICES);
  const beat = new Float64Array(5), before = new Float64Array(5);
  const dust = Array.from({ length: 90 }, () => ({ a: 7 * Math.random(), d: 0.16 + 0.8 * Math.sqrt(Math.random()), s: 0.5 + Math.random(), p: 7 * Math.random() }));
  let ring = 1, crown = 0, turn = 0, lamp = 0, time = 0;
  let last = performance.now(), ripple = 0, sun = 0, echo = 0;

  const frame = (now: number) => {
    if (!canvas.isConnected) return;   // the page has been replaced
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const size = Math.round(canvas.getBoundingClientRect().width * devicePixelRatio);
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const s = settings(), m = meters(), R = size / 2, lit = on(), px = devicePixelRatio;
    g.setTransform(1, 0, 0, 1, R, R);
    g.clearRect(-R, -R, size, size);

    lamp += ((lit ? 1 : 0) - lamp) * Math.min(1, 2 * dt); if (!still.matches) time += dt;
    for (const x of dust) {   // stars, further away than the rings: they turn more slowly
      const a = x.a + time * 0.006;
      g.fillStyle = `rgba(239,230,210,${(0.05 + 0.24 * lamp) * x.s * (0.65 + 0.35 * Math.sin(x.p + time * 0.7 * x.s))})`;
      g.beginPath(); g.arc(R * x.d * Math.cos(a), R * x.d * Math.sin(a), 0.75 * px * x.s, 0, 7); g.fill();
    }

    // The reverb is the sun's glow, the echo its ripples, one per repeat.
    sun += ((lit ? Math.min(1, m.space * 7) : 0) - sun) * 0.1;
    echo += ((lit ? Math.min(1, m.echo * 9) : 0) - echo) * 0.1;
    if (!still.matches) ripple = (ripple + dt / Math.max(0.25, s.echo.time * (s.echo.double ? 0.5 : 1))) % 1;
    const glow = g.createRadialGradient(0, 0, R * 0.06, 0, 0, R * (0.25 + 0.7 * sun));
    glow.addColorStop(0, `rgba(242,169,59,${0.12 + 0.5 * sun})`); glow.addColorStop(1, 'rgba(242,169,59,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    g.lineWidth = 2 * px;
    for (let i = 0; i < 3; i++) {
      const d = (i + ripple) / 3;
      g.strokeStyle = `rgba(90,169,184,${echo * (1 - d) * 0.8})`;
      g.beginPath(); g.arc(0, 0, R * (0.1 + 0.85 * d), 0, 7); g.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const x = lit ? Math.min(1, m.beats[i]! * 2) : 0;
      if (i === 2 && x > before[i]! + 0.06) ring = 0;
      if (i === 3 && x > before[i]! + 0.06) turn += 0.5;
      before[i] = x;
      beat[i] = Math.max(x, beat[i]! * Math.exp(-dt / 0.15));
    }
    crown = Math.max(lit ? Math.min(1, 2.2 * Math.max(...m.skanks)) : 0, crown * Math.exp(-dt / 0.1));
    if (crown > 0.01) {
      g.strokeStyle = `rgba(255,227,166,${0.9 * crown})`; g.lineWidth = 2.5 * px;
      g.beginPath();
      for (let i = 0; i < 32; i++) { const a = (i * Math.PI) / 16, x = Math.cos(a), y = Math.sin(a), d = 0.97 - 0.1 * crown; g.moveTo(R * 0.97 * x, R * 0.97 * y); g.lineTo(R * d * x, R * d * y); }
      g.stroke();
    }
    const [low, kick, , metal, hiss] = beat;
    if (low! > 0.01) {
      g.strokeStyle = `rgba(228,87,46,${0.25 + 0.65 * low!})`; g.lineWidth = R * (0.01 + 0.035 * low!);
      g.beginPath(); g.arc(0, 0, R * 0.155, 0, 7); g.stroke();
    }
    if (ring < 1) {
      ring = Math.min(1, ring + dt / 0.9);
      g.strokeStyle = `rgba(239,230,210,${0.6 * (1 - ring)})`; g.lineWidth = 3 * px * (1 - ring) + px;
      g.beginPath(); g.arc(0, 0, R * (0.12 + 0.83 * ring), 0, 7); g.stroke();
    }
    if (metal! > 0.01) {
      g.strokeStyle = `rgba(90,169,184,${0.9 * metal!})`; g.lineWidth = 1.5 * px;
      g.beginPath();
      for (let i = 0; i < 12; i++) { const a = turn + (i * Math.PI) / 6; g.moveTo(R * 0.2 * Math.cos(a), R * 0.2 * Math.sin(a)); g.lineTo(R * (0.22 + 0.6 * metal!) * Math.cos(a), R * (0.22 + 0.6 * metal!) * Math.sin(a)); }
      g.stroke();
    }
    if (hiss! > 0.01 && !still.matches) {
      g.fillStyle = `rgba(239,230,210,${0.7 * hiss!})`;
      for (let i = 0; i < 40; i++) { const a = 7 * Math.random(), d = R * (0.2 + 0.72 * Math.random()); g.fillRect(d * Math.cos(a), d * Math.sin(a), 1.5 * px, 1.5 * px); }
    }
    const body = R * (0.085 + 0.05 * kick!), heat = g.createRadialGradient(-0.3 * body, -0.3 * body, 0, 0, 0, body);
    heat.addColorStop(0, lit ? '#ffe3a6' : '#6d5a38'); heat.addColorStop(0.55, lit ? '#f2a93b' : '#5b4a2c'); heat.addColorStop(1, lit ? '#e98a2f' : '#4a3b22');
    g.fillStyle = heat; g.beginPath(); g.arc(0, 0, body, 0, 7); g.fill();

    for (let i = 0; i < VOICES; i++) {
      const v = s.voices[i]!, radius = R * (0.88 - 0.13 * i), waves = Math.max(1, Math.round(4 * 2 ** (v.semis / 12)));
      swell[i]! += ((lit ? Math.min(1, (m.voices[i]! * 5) ** 0.7) : 0) - swell[i]!) * 0.15;
      if (!still.matches) { slide[i] = (slide[i]! + dt * v.beat * 2 * Math.PI) % (2 * Math.PI); spin[i]! += dt * (0.05 + 0.25 * v.motion) * (i & 1 ? -1 : 1); }
      const a = swell[i]!, move = lit ? v.depth * m.moves[i]! * Math.min(1, 3 * a) : 0, what = MOVES[v.moves], height = R * 0.055 * a * (what === 'Pan' ? 1 : 1 + 0.6 * move);
      const aside = what === 'Pan' ? 0.05 * R * move : 0, breath = what === 'Level' || what === 'Pitch' ? 0.022 * R * move : 0;
      g.strokeStyle = COLORS[i]!;
      for (let strand = 0; strand < (a > 0.01 ? 2 : 1); strand++) {
        g.beginPath();
        const points = a > 0.01 ? Math.max(120, waves * 14) : 90;
        for (let p = 0; p <= points; p++) {
          const t = (p / points) * 2 * Math.PI, w = waves * t + strand * slide[i]!, r = radius + breath + height * (Math.sin(w) + (what === 'Fold' ? 0.35 * v.depth * (0.5 + 0.5 * m.moves[i]!) * Math.sin(3 * w) : 0));
          g.lineTo(aside + r * Math.cos(t + spin[i]!), r * Math.sin(t + spin[i]!));
        }
        if (a > 0.03) { g.globalAlpha = 0.13 * a; g.lineWidth = 8 * px; g.stroke(); }   // the glow of the wire, then the wire
        g.globalAlpha = 0.22 + 0.78 * a; g.lineWidth = (1 + 1.2 * a) * px; g.stroke();
      }
      g.globalAlpha = 1;
    }
  };
  requestAnimationFrame(frame);
}
