// The languages someone can name themselves: the ones the large model wrote down well in our own test of 87 recordings
// (Dec 24 2026: 3 to 17 wrong words in 100) and the ones OpenAI's own table puts in the same class. Every other of
// Whisper's 99 languages is still found by itself.
export const SPOKEN = ['en', 'de', 'fr', 'nl', 'es', 'it', 'pt', 'pl', 'cs', 'da', 'sv', 'no', 'fi', 'hu', 'ro', 'uk', 'ru', 'tr', 'id', 'vi', 'ca', 'ja', 'ko', 'zh'];
export function called(code: string, language: string): string {
  try { return new Intl.DisplayNames([language, 'en'], { type: 'language' }).of(code) ?? code; } catch { return code; }
}
