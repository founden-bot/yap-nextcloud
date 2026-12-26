// Sound at any rate into 16 kHz mono, one small block after the other: a windowed-sinc low-pass read at the output's
// own positions, so a long recording never has to be held at its own rate (recording.ts). No browser objects here.

import { SAMPLE_RATE } from "./transcript-file";

const CROSSINGS = 12; // zero crossings each side of the sinc: speech up to 7.5 kHz passes, what would fold back does not

const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a);

type Filter = { step: number; phases: number; half: number; table: Float32Array };
const filters = new Map<number, Filter>();

/** The filter for one rate: `phases` output positions between two input samples, each with its own 2 × half weights. */
function filterFor(rate: number): Filter {
  const known = filters.get(rate);
  if (known) return known;
  const common = divisor(rate, SAMPLE_RATE), phases = SAMPLE_RATE / common, step = rate / common;
  const band = Math.min(1, SAMPLE_RATE / rate) * 0.94; // of the input's own band
  const half = Math.ceil(CROSSINGS / band), table = new Float32Array(phases * half * 2);
  for (let phase = 0; phase < phases; phase++) {
    let sum = 0;
    for (let k = 0; k < half * 2; k++) {
      const t = k - half + 1 - phase / phases, x = Math.PI * band * t;
      const value = (x ? Math.sin(x) / x : 1) * (Math.abs(t) < half ? 0.5 + 0.5 * Math.cos(Math.PI * t / half) : 0);
      table[phase * half * 2 + k] = value; sum += value;
    }
    for (let k = 0; k < half * 2; k++) table[phase * half * 2 + k] /= sum;
  }
  const filter = { step, phases, half, table };
  filters.set(rate, filter);
  return filter;
}

/** Writes blocks of mono sound at `rate` into `out` (16 kHz, 16 bit) from position `at` on. What falls outside is left out. */
export function resampler(rate: number, out: Int16Array, at: number) {
  const { step, phases, half, table } = filterFor(rate);
  const taps = half * 2;
  let kept = new Float32Array(half), first = -half, done = 0;
  const push = (block: Float32Array) => {
    const data = new Float32Array(kept.length + block.length);
    data.set(kept); data.set(block, kept.length);
    const last = first + data.length;
    let center = Math.floor(done * step / phases);
    while (center + half < last) {
      const row = (done * step % phases) * taps, from = center - half + 1 - first;
      let value = 0;
      for (let k = 0; k < taps; k++) value += data[from + k] * table[row + k];
      const place = at + done;
      if (place >= 0 && place < out.length) out[place] = Math.max(-32768, Math.min(32767, Math.round(value * 32767)));
      done++;
      center = Math.floor(done * step / phases);
    }
    const drop = Math.max(0, Math.min(data.length, center - half + 1 - first));
    kept = data.slice(drop); first += drop;
  };
  return { push, /** The last samples, which were waiting for what follows them. */ end: () => push(new Float32Array(half)) };
}
