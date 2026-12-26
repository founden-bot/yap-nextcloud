// Pure helpers for the free audio file transcriber: cutting its 16 kHz mono sound (recording.ts) into subtitle-sized
// pieces at its quietest moments, and writing the result as text, SRT or WebVTT.
// No React and no network: the hook (useFileTranscription) owns the engine and the progress.

export const SAMPLE_RATE = 16_000;

/** One recognized piece of the file: from when to when its words are said, in seconds from the file's start. */
export type Cue = { start: number; end: number; text: string };

const PER_SECOND = 50, FRAME = SAMPLE_RATE / PER_SECOND; // 20 ms
const MIN_PIECE = 3, MAX_PIECE = 10; // seconds: long enough for context, short enough for a subtitle
/** What the speech model reads at once, whatever it is given: as much as fits is fastest, and the sentences stay whole. */
export const HALF_MINUTE = { shortest: 18, longest: 29 };

/** Mono sound at 16 kHz: a file's as 16-bit samples, which take half the memory, a microphone's as it comes. */
export type Sound = Float32Array | Int16Array;
const unit = (audio: Sound) => (audio instanceof Int16Array ? 1 / 32768 : 1);

/** Energy of every 20 ms frame. */
function frameEnergy(audio: Sound): Float32Array {
  const frames = new Float32Array(Math.ceil(audio.length / FRAME)), scale = unit(audio);
  for (let f = 0; f < frames.length; f++) {
    let sum = 0; const from = f * FRAME, to = Math.min(audio.length, from + FRAME);
    for (let i = from; i < to; i++) sum += audio[i] * audio[i];
    frames[f] = Math.sqrt(sum / Math.max(1, to - from)) * scale;
  }
  return frames;
}

/** The 10th and 90th percentile of the frames' energy: the recording's noise floor and its loud (speech) level. */
function levels(energy: Float32Array): { floor: number; loud: number } {
  const sorted = Float32Array.from(energy).sort();
  return { floor: sorted[Math.floor(sorted.length * 0.1)], loud: sorted[Math.floor(sorted.length * 0.9)] };
}

const TARGET_LEVEL = 0.05, MAX_GAIN = 30;

/**
 * How loud the sound is, frame by frame, and by how much to raise it: a quiet recording (a far microphone, a recorded
 * call) is brought to a normal level, so its speech is found and recognized instead of being taken for silence. Only
 * when the loud part stands well clear of the recording's own noise: near-silence and steady hiss stay as they are,
 * because raising them makes Whisper invent words. The energy returned is the raised sound's, and `speech` the level a
 * frame of it reaches when someone speaks: well above the noise floor, with a fixed minimum so near-silence never passes.
 */
export type Loudness = { energy: Float32Array; gain: number; speech: number };
export function loudness(audio: Sound): Loudness {
  const energy = frameEnergy(audio);
  if (!energy.length) return { energy, gain: 1, speech: 0 };
  const { floor, loud } = levels(energy), raised = loud < TARGET_LEVEL && loud >= 0.0005 && loud >= floor * 3;
  const gain = raised ? Math.min(MAX_GAIN, TARGET_LEVEL / loud) : 1;
  return { energy: raised ? energy.map(value => Math.min(1, value * gain)) : energy, gain, speech: Math.max(0.01, (floor + (loud - floor) * 0.15) * gain) };
}

/** The sound from `start` to `end` seconds, raised by `gain`, as the speech model takes it. A copy: the engine keeps it. */
export function soundBetween(audio: Sound, start: number, end: number, gain: number): Float32Array {
  const from = Math.floor(start * SAMPLE_RATE), piece = new Float32Array(Math.max(0, Math.min(audio.length, Math.ceil(end * SAMPLE_RATE)) - from));
  const scale = unit(audio) * gain;
  for (let i = 0; i < piece.length; i++) piece[i] = Math.max(-1, Math.min(1, audio[from + i] * scale));
  return piece;
}

const SMOOTH = 10, PAUSE = 1; // frames; seconds

/** The best frame to cut at between two frames: in the longest pause of a second or more, just before the next words, or
 *  else at the quietest 200 ms. */
function quietest({ energy, speech }: Loudness, from: number, to: number): number {
  const limit = Math.min(to, energy.length);
  let best = limit, bestValue = Infinity, pause = PAUSE * PER_SECOND, quiet = 0, after = 0;
  for (let f = from; f <= limit && f < energy.length; f++) {
    quiet = energy[f] < speech ? quiet + 1 : 0;
    if (quiet >= pause) { pause = quiet; after = f; }
    if (f > limit - SMOOTH) continue;
    let value = 0; for (let k = 0; k < SMOOTH; k++) value += energy[f + k];
    if (value <= bestValue) { bestValue = value; best = f + SMOOTH / 2; }
  }
  return after ? after - PER_SECOND / 5 : best;
}

/**
 * Cut the sound into pieces of 3 to 10 seconds that follow each other, each ending at the quietest moment in its window,
 * and drop pieces with no speech-level sound (Whisper invents words for silence). HALF_MINUTE makes longer ones.
 */
export function speechPieces(level: Loudness, { shortest = MIN_PIECE, longest = MAX_PIECE } = {}): { start: number; end: number }[] {
  const { energy, speech } = level, pieces: { start: number; end: number }[] = [];
  let start = 0;
  while (start < energy.length) {
    const until = start + longest * PER_SECOND, end = until < energy.length ? quietest(level, start + shortest * PER_SECOND, until) : energy.length;
    let voiced = 0; for (let f = start; f < end; f++) if (energy[f] >= speech) voiced++;
    if (voiced >= 15) pieces.push({ start: start / PER_SECOND, end: end / PER_SECOND }); // 300 ms of speech
    start = end;
  }
  return pieces;
}

/** Where a piece's lines part, in seconds of the recording. The model's own times are right to about half a second, so
 *  each cut goes to the quietest moment around them, and a pause between two lines falls between them. */
export function lineCuts(level: Loudness, piece: { start: number; end: number }, times: [number, number | null][]): number[] {
  const frame = (seconds: number) => Math.round((piece.start + seconds) * PER_SECOND), first = frame(0), last = Math.round(piece.end * PER_SECOND);
  let before = first;
  return times.slice(1).map(([next], index) => {
    const prevEnd = times[index][1];
    const startNext = Number.isFinite(next) ? next : (prevEnd !== null && Number.isFinite(prevEnd) ? prevEnd : piece.end - piece.start);
    const end = prevEnd !== null && Number.isFinite(prevEnd) ? prevEnd : startNext;
    const from = Math.max(before, frame(Math.min(end, startNext) - 0.5)), to = Math.min(last, Math.max(from, frame(Math.max(end, startNext) + 0.5)));
    return (before = to - from > SMOOTH ? quietest(level, from, to) : to) / PER_SECOND;
  });
}

/**
 * From when to when someone speaks in a piece, for the times of its words: the pieces themselves touch each other, so a
 * pause shows only here. A little is kept on both sides, for soft first and last sounds and a subtitle that can be read.
 */
export function whenSaid({ energy, speech }: Loudness, { start, end }: { start: number; end: number }): { start: number; end: number } {
  const from = Math.round(start * PER_SECOND), to = Math.min(energy.length, Math.round(end * PER_SECOND));
  const spoken = (f: number) => energy[f] >= speech && energy[f + 1] >= speech; // one loud frame is a click
  let first = from, last = to - 2;
  while (first < to - 1 && !spoken(first)) first++;
  while (last > first && !spoken(last)) last--;
  if (first >= to - 1) return { start, end };
  return { start: Math.max(start, first / PER_SECOND - 0.15), end: Math.min(end, (last + 2) / PER_SECOND + 0.25) };
}

/** The pieces cut once more at moments that matter (a new question was asked), so that none holds the end of one answer
 *  and the start of the next. A cut within a second of a piece's edge would leave a scrap of sound, so it is left out. */
export function cutAt<P extends { start: number; end: number }>(pieces: P[], moments: number[]): P[] {
  return pieces.flatMap(piece => {
    const edges = [piece.start, ...moments.filter(moment => moment > piece.start + 1 && moment < piece.end - 1).sort((a, b) => a - b), piece.end];
    return edges.slice(1).map((end, index) => ({ ...piece, start: edges[index], end }));
  });
}

/** What was heard piece by piece as one text. A sentence cut in two gets no dots at the seam: the speech model ends a
 *  piece that stops in the middle of one with "...". */
export function joined(texts: string[]): string {
  return texts.reduce((all, text) => !all ? text : /^\p{Ll}/u.test(text) ? `${all.replace(/\s*(?:\.{2,}|…)$/u, "")} ${text}` : `${all} ${text}`, "");
}

const BREATH = 1.5, SILENCE = 3; // seconds without a word: at the end of a sentence, and anywhere but inside one
const LONG = 500, LONGEST = 1200; // characters
const SENTENCE_END = /[.!?…。！？؟।]["'”’»」)\]]*$/;
export const endsSentence = (text: string): boolean => SENTENCE_END.test(text);

/**
 * The transcript as people read it, in paragraphs, each with when it begins: a new one after a pause at the end of a
 * sentence, or, where someone talks on without one, at the end of a sentence once the paragraph is long. The words are
 * the recording's, in its order. What stands never changes when more words come, so the text can be shown as it grows.
 */
export function paragraphsIn(cues: Cue[]): { start: number; text: string }[] {
  return cues.reduce<{ start: number; text: string }[]>((paragraphs, { start, text }, index) => {
    const last = paragraphs[paragraphs.length - 1], pause = index ? start - cues[index - 1].end : 0;
    const inside = /^\p{Ll}/u.test(text), finished = !!last && !inside && SENTENCE_END.test(last.text);
    const parts = !last || (finished && (pause >= BREATH || last.text.length >= LONG)) || (!inside && pause >= SILENCE) || last.text.length >= LONGEST;
    if (parts) paragraphs.push({ start, text }); else last.text = joined([last.text, text]);
    return paragraphs;
  }, []);
}

/** The transcript as plain text. */
export const cuesToText = (cues: Cue[]): string => paragraphsIn(cues).map(paragraph => paragraph.text).join("\n\n");

function stamp(seconds: number, separator: "," | ".") {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3_600_000), m = Math.floor(ms / 60_000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${separator}${String(ms % 1000).padStart(3, "0")}`;
}

export function cuesToSrt(cues: Cue[]): string {
  return cues.map((cue, index) => `${index + 1}\n${stamp(cue.start, ",")} --> ${stamp(cue.end, ",")}\n${cue.text}\n`).join("\n");
}

export function cuesToVtt(cues: Cue[]): string {
  return "WEBVTT\n\n" + cues.map(cue => `${stamp(cue.start, ".")} --> ${stamp(cue.end, ".")}\n${cue.text}\n`).join("\n");
}

/** "1:05" or "1:02:05". */
export function clockTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
