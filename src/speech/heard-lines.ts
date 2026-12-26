// A stretch of a recording as the speech model hears it: lines with their own times, for the website's transcriber
// (useFileTranscription) and the browser extension's panel (transcriber-extension/). No React, no network: the caller
// owns the engine and hands in `hear`.
//
// The model reads half a minute at once, whatever it is given, so a stretch is as long as it can take: twice as fast as
// pieces of 3 to 10 seconds (Dec 23 2026, 233 s of a book: 20.9 s instead of 42.9), and a sentence is heard whole
// instead of in two halves that each got a capital and a full stop. The lines' times are the model's own, set on the
// quiet moment beside them (transcript-file.ts).
import { polish } from "./polish";
import { endsSentence, lineCuts, soundBetween, speechPieces, whenSaid, type Cue, type Loudness, type Sound } from "./transcript-file";

/** What the engine gives back; `chunks` when it was asked for times, in seconds from the start of the sound. */
export type Heard = { text: string; chunks?: { timestamp: [number, number | null]; text: string }[] };
/** One request to the engine; nothing when a newer recording took over. */
export type Hear = (sound: () => Float32Array, times: boolean) => Promise<Heard | null | undefined>;

/** A model that loses its way (music, people talking through each other) says the same thing over and over. */
function loops(text: string, lines: string[]): boolean {
  if (/([\s\S]{6,160}?)(?:[\s,.;]*\1){2,}/u.test(text)) return true;
  const times = new Map<string, number>();
  return lines.some(line => { const said = line.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""), n = (times.get(said) ?? 0) + 1; times.set(said, n); return !!said && n > 2; });
}

/** `begins` and `ends`: whether the stretch starts a new sentence and whether it is the last stretch of the recording. */
export async function linesHeard(hear: Hear, audio: Sound, level: Loudness, piece: { start: number; end: number }, { language, begins, ends }: { language: string; begins: boolean; ends: boolean }): Promise<Cue[] | null> {
  const finish = (text: string, first: boolean, last: boolean) => polish(text, { language, continued: !first, autoPunctuate: last }).trim();
  const heard = await hear(() => soundBetween(audio, piece.start, piece.end, level.gain), true);
  if (!heard) return null;
  const chunks = (heard.chunks ?? []).filter(chunk => chunk.text.trim());
  if (!chunks.length && !heard.text.trim()) return [];
  if (chunks.length && !loops(heard.text, chunks.map(chunk => chunk.text))) {
    const edges = [piece.start, ...lineCuts(level, piece, chunks.map(chunk => chunk.timestamp)), piece.end];
    const lines: Cue[] = [];
    let atStart = begins;
    for (const [index, chunk] of chunks.entries()) {
      const text = finish(chunk.text, atStart, false);
      if (!text) continue;
      lines.push({ ...whenSaid(level, { start: edges[index], end: edges[index + 1] }), text });
      atStart = endsSentence(text);
    }
    if (ends && lines.length) {
      const last = lines[lines.length - 1];
      last.text = finish(last.text, false, true);
    }
    return lines;
  }
  // Heard again a few seconds at a time, where there is no room to go round in circles.
  const within = { ...level, energy: level.energy.subarray(Math.round(piece.start * 50), Math.round(piece.end * 50)) };
  const parts = speechPieces(within).map(part => ({ start: piece.start + part.start, end: piece.start + part.end })), lines: Cue[] = [];
  let atStart = begins;
  for (const part of parts) {
    const said = await hear(() => soundBetween(audio, part.start, part.end, level.gain), false);
    if (!said) return null;
    const text = finish(said.text, atStart, false);
    if (!text) continue;
    lines.push({ ...whenSaid(level, part), text });
    atStart = endsSentence(text);
  }
  if (ends && lines.length) {
    const last = lines[lines.length - 1];
    last.text = finish(last.text, false, true);
  }
  return lines;
}
