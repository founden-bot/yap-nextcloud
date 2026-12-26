/**
 * The sound of an audio or video file as 16 kHz mono, read a few seconds at a time.
 *
 * decodeAudioData unpacks a whole file at its own rate first. Measured Dec 22 2026 in Chrome: 2.5 GB of memory for 30
 * minutes of stereo and 5.5 GB for 70, and a phone with 4 GB lost the page while it read the file. One in three of
 * the files on /audio-to-text that never finished were followed by the page loading itself again. So mediabunny takes
 * the file apart and the browser's own decoder (WebCodecs) unpacks it block by block; only the 16 kHz result is kept,
 * at 2 bytes a sample. A browser or format that cannot do that still gets decodeAudioData (Safari's writes 16 kHz
 * straight away, so it was never the problem there).
 */
import { resampler } from "./resample";
import { SAMPLE_RATE } from "./transcript-file";

export type Recording = {
  /** How long the whole file is, in seconds. */
  seconds: number;
  /** The sound between two moments, in seconds from the start. `reached` hears how far it is, every half minute of sound. */
  read: (from: number, to: number, reached?: (seconds: number) => void) => Promise<Int16Array>;
  close: () => void;
};

export async function openRecording(file: File): Promise<Recording> {
  const streamed = await openStreamed(file).catch(() => null);
  if (!streamed) return openWhole(file);
  let whole: Promise<Recording> | null = null;
  return {
    seconds: streamed.seconds,
    // A file the block-by-block way trips over may still be one the browser reads whole.
    read: async (from, to, reached) => {
      if (!whole) try { return await streamed.read(from, to, reached); } catch { streamed.close(); whole = openWhole(file); }
      return (await whole).read(from, to);
    },
    close: streamed.close,
  };
}

async function openStreamed(file: File): Promise<Recording | null> {
  const { ALL_FORMATS, AudioSampleSink, BlobSource, Input } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack().catch(() => null);
  if (!track || !(await track.canDecode())) { input.dispose(); return null; }
  const seconds = await track.computeDuration();
  if (!(seconds > 0)) { input.dispose(); return null; }
  return {
    seconds,
    close: () => input.dispose(),
    read: async (from, to, reached) => {
      const out = new Int16Array(Math.max(0, Math.round((Math.min(to, seconds) - from) * SAMPLE_RATE)));
      let run: ReturnType<typeof resampler> | null = null, rate = 0, next = 0, told = from;
      let mono = new Float32Array(0), plane = new Float32Array(0);
      // A decoder that starts in the middle needs a moment to settle, so it starts early; the resampler drops that part.
      for await (const sample of new AudioSampleSink(track).samples(Math.max(0, from - 0.25), to)) {
        try {
          const frames = sample.numberOfFrames, channels = sample.numberOfChannels;
          // A new run where the sound starts, changes its rate or jumps (a gap in the recording stays silent).
          if (!run || sample.sampleRate !== rate || Math.abs(sample.timestamp - next) > 0.05) {
            run?.end(); rate = sample.sampleRate;
            run = resampler(rate, out, Math.round((sample.timestamp - from) * SAMPLE_RATE));
          }
          next = sample.timestamp + frames / rate;
          if (mono.length !== frames) { mono = new Float32Array(frames); plane = new Float32Array(frames); }
          sample.copyTo(mono, { planeIndex: 0, format: "f32-planar" });
          if (channels > 1) {
            for (let channel = 1; channel < channels; channel++) {
              sample.copyTo(plane, { planeIndex: channel, format: "f32-planar" });
              for (let i = 0; i < frames; i++) mono[i] += plane[i];
            }
            for (let i = 0; i < frames; i++) mono[i] /= channels;
          }
          run.push(mono);
          if (reached && next - told >= 30) { told = next; reached(Math.min(next, to)); }
        } finally { sample.close(); }
      }
      run?.end();
      return out;
    },
  };
}

async function openWhole(file: File): Promise<Recording> {
  const data = await file.arrayBuffer();
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    const buffer = await context.decodeAudioData(data);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel));
    const samples = new Int16Array(buffer.length);
    for (let i = 0; i < samples.length; i++) {
      let sum = 0;
      for (const channel of channels) sum += channel[i];
      samples[i] = Math.max(-32768, Math.min(32767, Math.round(sum / channels.length * 32767)));
    }
    return {
      seconds: samples.length / SAMPLE_RATE,
      read: async (from, to) => samples.slice(Math.round(from * SAMPLE_RATE), Math.round(to * SAMPLE_RATE)),
      close: () => {},
    };
  } finally { void context.close(); }
}
