// Yap's page in Nextcloud: a recording from Files or this computer, or what someone says into the microphone, becomes
// text on this computer. The recording comes from the person's own Nextcloud, the text goes back there when they save
// it, and neither goes anywhere else.
import { getRequestToken } from '@nextcloud/auth';
import { getCanonicalLocale, getLanguage, t } from '@nextcloud/l10n';
import { generateUrl } from '@nextcloud/router';
import { formatFileSize } from '@nextcloud/files';
import { newest, read, save, type Found } from './dav';
import { h } from './dom';
import { bestWay, Engine, megabytes, SMALL, type Way } from './engine';
import { called, SPOKEN } from './languages';
import { linesHeard } from './speech/heard-lines';
import { openRecording } from './speech/recording';
import { clockTime, cuesToSrt, cuesToText, cuesToVtt, endsSentence, HALF_MINUTE, loudness, SAMPLE_RATE, soundBetween, speechPieces, type Cue } from './speech/transcript-file';

const FREE_MINUTES = 10, PRO_MINUTES = 240;
const page = document.getElementById('yap')!, engineAddress = page.dataset.engine!;
const say = (text: string, values: Record<string, string | number> = {}) => t('yap', text, values, undefined, { escape: false, sanitize: false });
const shop = (content: string) => `https://yapapp.cc/${/^de/.test(getLanguage()) ? 'de/' : ''}nextcloud?utm_source=nextcloud&utm_medium=app&utm_campaign=yap-nextcloud&utm_content=${content}`;

type Account = { email: string; pro: boolean; until: number | null };
type Job = { name: string; folder: string | null; source: { path?: string; file?: File }; seconds: number };
let account: Account = { email: '', pro: false, until: null };
let run = 0, busy = false, dictating: (() => void) | null = null;
let job: Job | null = null, cues: Cue[] = [], spoken = '', reached = 0, limited = false, unsaved = false;
let engine: Engine | null = null, way: Way | null = null, stopReading: AbortController | null = null;
let media: HTMLAudioElement | null = null, mediaAddress = '';
const limit = () => (account.pro ? PRO_MINUTES : FREE_MINUTES) * 60;

// ---------------------------------------------------------------- what the page is made of
const status = h('p', { class: 'yap-status', attr: { role: 'status' } });
const bar = h('div', { class: 'yap-bar', attr: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' } }, h('span'));
const stop = h('button', { type: 'button', on: { click: () => halt() } }, say('Stop'));
const goOn = h('button', { type: 'button', class: 'primary', on: { click: () => void transcribe(true) } });
const heading = h('h2');
const lines = h('ol', { class: 'yap-lines' });
const note = h('p', { class: 'yap-note', attr: { role: 'status' } });
const plan = h('section', { class: 'yap-plan' });
const player = h('div', { class: 'yap-player' });
const tools = h('div', { class: 'yap-tools' },
  h('button', { type: 'button', class: 'primary', on: { click: () => void keep('txt') } }, say('Save as text')),
  h('button', { type: 'button', on: { click: () => void keep('srt') } }, say('Save as SRT')),
  h('button', { type: 'button', on: { click: () => void keep('vtt') } }, say('Save as VTT')),
  h('button', { type: 'button', on: { click: event => void copy(event.currentTarget as HTMLButtonElement) } }, say('Copy')));
const work = h('section', { class: 'yap-work', hidden: true },
  h('button', { type: 'button', class: 'yap-back tertiary', on: { click: () => leave() } }, '‹ ' + say('All recordings')),
  heading, h('div', { class: 'yap-progress' }, status, bar, h('div', { class: 'yap-tools' }, stop, goOn)), plan, lines, h('div', { class: 'yap-dock' }, player, tools, note));

const picker = h('input', { type: 'file', accept: 'audio/*,video/*,.m4a,.mp3,.wav,.ogg,.opus,.flac,.aac,.mp4,.mov,.mkv,.webm', on: { change: event => {
  const input = event.currentTarget as HTMLInputElement, file = input.files?.[0];
  input.value = '';
  if (file) begin({ name: file.name, folder: null, source: { file }, seconds: 0 });
} } });
const drop = h('label', { class: 'yap-way' }, picker, h('strong', {}, say('Choose a recording')), h('span', {}, say('From this computer, or drop it here. It is not uploaded.')));
const dictate = h('button', { type: 'button', class: 'yap-way', on: { click: () => void listen() } }, h('strong', {}, say('Dictate')), h('span', {}, say('Speak, and read it as text')));
const languageOptions = SPOKEN.map(code => [code, called(code, getCanonicalLocale())]).sort((a, b) => a[1].localeCompare(b[1], getCanonicalLocale()));
const language = h('select', { id: 'yap-language', on: { change: () => { try { localStorage.setItem('yap-language', language.value); } catch { /* asked again next time */ } } } },
  h('option', { value: '' }, say('Find out by itself')), ...languageOptions.map(([value, name]) => h('option', { value }, name)));
try { language.value = localStorage.getItem('yap-language') ?? ''; } catch { /* the default */ }
if (language.selectedIndex < 0) language.value = '';
const recent = h('div', { class: 'yap-recent' });
const who = h('div', { class: 'yap-who' });
const start = h('section', { class: 'yap-start' },
  h('h2', {}, say('Turn speech into text')),
  h('div', { class: 'yap-ways' }, drop, dictate),
  h('p', { class: 'yap-language' }, h('label', { htmlFor: 'yap-language' }, say('Spoken language')), language),
  recent);
page.append(start, work, h('footer', { class: 'yap-foot' }, h('p', {}, say('Recordings are read in this browser, on this computer. They go to no AI service.')), who));

function show() {
  start.hidden = !!job; work.hidden = !job; who.hidden = !!job && limited;
  bar.hidden = !busy; stop.hidden = !busy;
  stop.textContent = dictating ? say('Done') : say('Stop'); stop.classList.toggle('primary', !!dictating);
  goOn.hidden = busy || limited || !job || !(job.source.path || job.source.file) || !reached || reached >= Math.min(job.seconds, limit()) - 1;
  goOn.textContent = say('Continue from {time}', { time: clockTime(reached) });
  tools.hidden = busy || !cues.length; player.hidden = !media || !cues.length;
  plan.hidden = busy || !limited;
}
function tell(text: string, part?: number) {
  status.textContent = text;
  bar.classList.toggle('waiting', part === undefined);
  (bar.firstElementChild as HTMLElement).style.width = part === undefined ? '' : `${Math.round(part * 100)}%`;
  if (part === undefined) bar.removeAttribute('aria-valuenow'); else bar.setAttribute('aria-valuenow', String(Math.round(part * 100)));
  show();
}
const words = () => cues.reduce((sum, { text }) => sum + text.split(/\s+/).filter(Boolean).length, 0);

function add(more: Cue[]) {
  const atEnd = window.innerHeight + scroller().scrollTop >= scroller().scrollHeight - 240;
  for (const cue of more) {
    cues.push(cue);
    const text = h('span', { class: 'yap-text', textContent: cue.text, spellcheck: false, lang: spoken, attr: { contenteditable: 'plaintext-only', role: 'textbox', 'aria-label': say('Text at {time}', { time: clockTime(cue.start) }) }, on: { input: () => { cue.text = (text.textContent ?? '').replace(/\s+/g, ' ').trim(); unsaved = true; remember(); } } });
    const when = h('button', { type: 'button', class: 'yap-time tertiary', title: say('Listen from here'), on: { click: () => listenFrom(cue.start) } }, clockTime(cue.start));
    lines.append(h('li', {}, when, text));
  }
  if (more.length) { unsaved = true; remember(); }
  if (atEnd && busy) lines.lastElementChild?.scrollIntoView({ block: 'nearest' });
}
const scroller = () => document.getElementById('content') ?? document.documentElement;

/** The text survives a reload of this tab, in this tab only. */
function remember() {
  try { sessionStorage.setItem('yap-text', JSON.stringify({ job: job && { ...job, source: { path: job.source.path } }, cues, spoken, reached, limited })); } catch { /* no room: the page still holds it */ }
}
function forget() { try { sessionStorage.removeItem('yap-text'); } catch { /* nothing kept */ } }

// ---------------------------------------------------------------- the speech engine
/** A step that needs the engine. A failure starts the engine again, the second time with the small model. */
async function steady<T>(id: number, act: (engine: Engine) => Promise<T>): Promise<T | null> {
  for (let tries = 0; ; tries++) {
    try {
      way ??= await bestWay();
      if (id !== run) return null;
      engine ??= new Engine(engineAddress, way, bytes => {
        if (id !== run && !busy) return;
        tell(say('Loading the speech model, once: {done} of {all} MB', { done: Math.round(bytes / 1e6), all: megabytes(way!) }), Math.min(1, bytes / 1e6 / megabytes(way!)));
      });
      const done = await act(engine);
      return id === run ? done : null;
    } catch (error) {
      if (id !== run) return null;
      console.warn('Yap: the speech engine failed', way, error);
      engine?.dispose(); engine = null;
      if (tries >= 2) throw error;
      if (tries && way !== SMALL) way = SMALL;
    }
  }
}
const ready = (id: number) => steady(id, async client => { await client.prepare(); return true; });
const detected = (id: number, sound: () => Float32Array) => steady(id, client => client.language(sound()));

function end(text: string, id: number) {
  if (id !== run) return;
  busy = false; dictating = null; tell(text);
}
const done = () => (cues.length ? say('Done: {words} words. Read it through, then save or copy it.', { words: words() }) + (way === SMALL ? ' ' + say('This browser used the small speech model, which makes more mistakes. Chrome or Edge on a computer with 8 GB of memory uses the large one.') : '') : say('No speech was found.'));

// ---------------------------------------------------------------- a recording
function begin(next: Job) {
  run++; job = next; cues = []; spoken = language.value; reached = 0; limited = false; lines.replaceChildren(); note.replaceChildren(); heading.textContent = next.name;
  endMedia(); void transcribe(false);
}
async function fileOf({ source }: Job, id: number): Promise<File | null> {
  if (source.file) return source.file;
  stopReading = new AbortController();
  const file = await read(source.path!, (bytes, all) => { if (id === run) tell(say('Opening the recording'), all ? bytes / all : undefined); }, stopReading.signal);
  if (id !== run) return null;
  source.file = file;
  return file;
}
async function transcribe(resume: boolean) {
  if (!job) return;
  const id = ++run, mine = job; busy = true; limited = false; note.replaceChildren();
  tell(say('Opening the recording'));
  let recording: Awaited<ReturnType<typeof openRecording>> | null = null;
  const awake = keepAwake(() => busy && id === run);
  try {
    let file: File | null;
    try { file = await fileOf(mine, id); } catch { return end(say('The recording could not be opened. Is it still in your Files?'), id); }
    if (!file || id !== run) return;
    try { recording = await openRecording(file); } catch { return end(say('This browser cannot read that file. Try an MP3, M4A, WAV or MP4 file.'), id); }
    if (id !== run) return;
    startMedia(file); mine.seconds = recording.seconds;
    const from = resume ? reached : 0, to = Math.min(recording.seconds, limit());
    let audio;
    try { audio = await recording.read(from, to, now => { if (id === run) tell(say('Reading the sound'), (now - from) / (to - from)); }); }
    catch { return end(say('This browser cannot read that file. Try an MP3, M4A, WAV or MP4 file.'), id); }
    if (id !== run) return;
    const level = loudness(audio), pieces = speechPieces(level, HALF_MINUTE);
    if (pieces.length) {
      try { tell(say('Getting ready')); if (!await ready(id)) return; } catch { return end(say('The speech model could not be loaded. Try again in a moment, or ask your administrator to look in the Nextcloud log.'), id); }
      if (!spoken) spoken = await detected(id, () => soundBetween(audio, pieces[0].start, pieces[0].start + 30, level.gain)) ?? '';
      if (id !== run) return;
      let worked = 0;
      for (const [index, piece] of pieces.entries()) {
        const left = piece.start > 0 && worked > 5000 ? Math.ceil((to - from - piece.start) / piece.start * worked / 60_000) : 0;
        tell([say('{language}: {now} of {all}', { language: called(spoken, getCanonicalLocale()), now: clockTime(from + piece.start), all: clockTime(to) }), left > 1 ? say('about {minutes} min left', { minutes: left }) : ''].filter(Boolean).join(', '), piece.start / (to - from));
        const heard = await linesHeard((sound, times) => steady(id, async client => {
          const began = performance.now(), result = await client.hear(sound(), spoken, times);
          worked += performance.now() - began;
          return result;
        }), audio, level, piece, { language: spoken, begins: !cues.length || endsSentence(cues[cues.length - 1].text), ends: index === pieces.length - 1 });
        if (!heard || id !== run) return;
        reached = Math.min(to, from + piece.end);
        add(heard.map(line => ({ start: from + line.start, end: Math.min(to, from + line.end), text: line.text })));
      }
    }
    reached = to; limited = to < recording.seconds - 1; remember();
    if (limited) offer();
    end(done(), id);
  } catch (error) { console.error('Yap', error); end(say('It stopped part way. The text so far is kept.'), id); }
  finally { recording?.close(); awake(); }
}
function halt() {
  if (dictating) return dictating(); // what was said so far is still written down
  run++; busy = false; stopReading?.abort(); engine?.dispose(); engine = null;
  tell(cues.length ? say('Stopped. The text so far is kept.') : say('Stopped.'));
}
function leave() {
  if (unsaved && cues.length && !window.confirm(say('This text is not saved. Leave it?'))) return;
  if (dictating) dictating();
  run++; busy = false; stopReading?.abort(); if (engine && !cues.length) { engine.dispose(); engine = null; }
  job = null; cues = []; unsaved = false; endMedia(); forget(); lines.replaceChildren(); note.replaceChildren(); show();
  window.history.replaceState(null, '', generateUrl('/apps/yap/')); void list();
}
/** Keeps the computer awake while a long recording is read; the browser lets go of it when the tab is hidden. */
function keepAwake(working: () => boolean): () => void {
  let lock: WakeLockSentinel | null = null, over = false;
  const ask = async () => {
    if (over || !working() || document.visibilityState !== 'visible') return;
    try { const next = await navigator.wakeLock?.request('screen'); if (over) void next?.release().catch(() => {}); else lock = next ?? null; } catch { /* a battery saver: the recording is still read */ }
  };
  document.addEventListener('visibilitychange', ask); void ask();
  return () => { over = true; document.removeEventListener('visibilitychange', ask); void lock?.release().catch(() => {}); };
}

// ---------------------------------------------------------------- listening again
function startMedia(file: File) {
  if (media) return;
  mediaAddress = URL.createObjectURL(file);
  media = h('audio', { controls: true, preload: 'metadata', src: mediaAddress });
  player.replaceChildren(media); work.classList.add('hears');
}
function endMedia() { media?.pause(); media = null; if (mediaAddress) URL.revokeObjectURL(mediaAddress); mediaAddress = ''; player.replaceChildren(); work.classList.remove('hears'); }
function listenFrom(seconds: number) { if (!media) return; media.currentTime = Math.max(0, seconds - 0.2); void media.play().catch(() => {}); }

// ---------------------------------------------------------------- the microphone
async function listen() {
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
  catch { recent.prepend(h('p', { class: 'yap-note' }, say('The microphone is closed for this page. Allow it in the browser’s address bar, then press Dictate again.'))); return; }
  const now = new Date(), id = ++run, two = (value: number) => String(value).padStart(2, '0');
  busy = true; cues = []; spoken = language.value; reached = 0; limited = false; lines.replaceChildren(); note.replaceChildren(); endMedia();
  job = { name: `${say('Dictation')} ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}.wav`, folder: null, source: {}, seconds: 0 };
  heading.textContent = job.name.replace(/\.wav$/, '');
  const context = new AudioContext({ sampleRate: SAMPLE_RATE }), longest = Math.round(limit() * SAMPLE_RATE);
  let heard = new Int16Array(SAMPLE_RATE * 30), length = 0, given = 0, ended = false, wake = () => {}, clock = 0;
  const finish = () => { if (ended) return; ended = true; clearInterval(clock); stream.getTracks().forEach(track => track.stop()); void context.close(); wake(); };
  dictating = finish;
  const awake = keepAwake(() => busy && id === run), total = () => given + length / SAMPLE_RATE;
  try {
    await context.audioWorklet.addModule(new URL('microphone', new URL(engineAddress, location.href)).href);
    const node = new AudioWorkletNode(context, 'pcm-recorder', { channelCount: 1, channelCountMode: 'explicit', numberOfInputs: 1, numberOfOutputs: 1, processorOptions: { maxSamples: longest, counting: true } });
    node.port.onmessage = ({ data }) => {
      if (data.samples && !ended) {
        const samples = data.samples as Float32Array;
        if (length + samples.length > heard.length) { const more = new Int16Array(heard.length * 2); more.set(heard.subarray(0, length)); heard = more; }
        for (const sample of samples) heard[length++] = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
        wake();
      }
      if (data.stopped) finish();
    };
    context.createMediaStreamSource(stream).connect(node); node.connect(context.destination); // the processor's output is silence
    stream.getAudioTracks()[0]?.addEventListener('ended', finish);
    const clocked = () => { if (id === run && !ended) tell(`${say('Listening')} ${clockTime(total())}`); };
    clock = window.setInterval(clocked, 1000); clocked();
    if (!await ready(id)) return;
    while (id === run) {
      // One piece at a time, cut at the quietest moment of the first ten seconds, so the text follows the speaker.
      if (length < 10.2 * SAMPLE_RATE && !ended) { await new Promise<void>(resolve => { wake = resolve; }); continue; }
      if (!length) break;
      const audio = heard.slice(0, Math.min(length, 60 * SAMPLE_RATE)), level = loudness(audio), first = speechPieces(level)[0], seconds = audio.length / SAMPLE_RATE;
      const until = first ? (first.start === 0 ? first.end : first.start) : ended ? seconds : Math.max(1, seconds - 1);
      if (first?.start === 0) {
        if (ended) tell(say('Writing down the rest'));
        const sound = () => soundBetween(audio, 0, first.end, level.gain);
        if (!spoken) spoken = await detected(id, sound) ?? '';
        const said = await linesHeard((piece, times) => steady(id, client => client.hear(piece(), spoken, times)), audio, level, first, { language: spoken, begins: !cues.length || endsSentence(cues[cues.length - 1].text), ends: ended && first.end >= seconds });
        if (!said || id !== run) return;
        add(said.map(line => ({ start: given + line.start, end: given + line.end, text: line.text })));
      }
      const taken = Math.min(length, Math.ceil(until * SAMPLE_RATE));
      heard.copyWithin(0, taken, length); length -= taken; given += taken / SAMPLE_RATE;
    }
    end(done(), id);
  } catch (error) { console.error('Yap', error); end(cues.length ? say('It stopped part way. The text so far is kept.') : say('The speech model could not be loaded. Try again in a moment, or ask your administrator to look in the Nextcloud log.'), id); }
  finally { finish(); awake(); }
}

// ---------------------------------------------------------------- saving and copying
const content = (kind: string) => (kind === 'srt' ? cuesToSrt(filled()) : kind === 'vtt' ? cuesToVtt(filled()) : cuesToText(filled()) + '\n');
const filled = () => cues.filter(({ text }) => text);
async function keep(kind: 'txt' | 'srt' | 'vtt') {
  if (!job) return;
  try {
    const saved = await save(job.folder, job.name.replace(/\.[^.]{1,5}$/, ''), kind, content(kind));
    unsaved = false;
    note.replaceChildren(say('Saved as {name}.', { name: saved.path.slice(1) }) + ' ', saved.id ? h('a', { href: generateUrl('/f/{id}', { id: saved.id }) }, say('Show it in Files')) : '');
  } catch (error) { console.error('Yap', error); note.textContent = say('It could not be saved. Copy the text, so nothing is lost.'); }
}
async function copy(button: HTMLButtonElement) {
  try { await navigator.clipboard.writeText(content('txt').trimEnd()); } catch { note.textContent = say('The browser did not allow copying.'); return; }
  unsaved = false; button.textContent = say('Copied'); setTimeout(() => { button.textContent = say('Copy'); }, 1600);
}

// ---------------------------------------------------------------- Yap Pro
const REASONS: Record<string, string> = {
  wrong: say('That code is not right.'), locked: say('Too many wrong tries. Ask for a new code.'), expired: say('This code has expired. Ask for a new one.'),
  invalid: say('Enter a valid email address.'), temporary: say('Use a permanent email address.'), email_limit: say('Too many codes for now. Wait a few minutes.'), network_limit: say('Too many codes for now. Wait a few minutes.'), email_locked: say('Too many codes for now. Wait a few minutes.'),
  offline: say('Your Nextcloud could not reach yapapp.cc.'),
};
async function api(method: string, path: string, body?: unknown): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  const reply = await fetch(generateUrl(`/apps/yap${path}`), { method, credentials: 'same-origin', headers: { requesttoken: getRequestToken() ?? '', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { ok: reply.ok, body: await reply.json().catch(() => ({})) };
}
function signIn(place: HTMLElement) {
  const email = h('input', { type: 'email', required: true, autocomplete: 'email', placeholder: say('Email address of your Yap account'), attr: { 'aria-label': say('Email address of your Yap account') } });
  const problem = h('p', { class: 'yap-note', attr: { role: 'alert' } }), send = h('button', { type: 'submit', class: 'primary' }, say('Send me a code'));
  const form = h('form', { class: 'yap-form', on: { submit: (event: Event) => { event.preventDefault(); void (async () => {
    send.disabled = true; problem.textContent = '';
    const { ok, body } = await api('POST', '/account/code', { email: email.value });
    send.disabled = false;
    if (!ok) { problem.textContent = REASONS[String(body.reason)] ?? REASONS.offline; return; }
    const code = h('input', { type: 'text', inputMode: 'numeric', autocomplete: 'one-time-code', required: true, maxLength: 6, placeholder: say('Code from the email'), attr: { 'aria-label': say('Code from the email') } });
    const go = h('button', { type: 'submit', class: 'primary' }, say('Sign in'));
    const second = h('form', { class: 'yap-form', on: { submit: (next: Event) => { next.preventDefault(); void (async () => {
      go.disabled = true; problem.textContent = '';
      const answer = await api('POST', '/account/sign-in', { email: email.value, code: code.value });
      go.disabled = false;
      if (!answer.ok) { problem.textContent = REASONS[String(answer.body.reason)] ?? REASONS.offline; return; }
      account = answer.body as unknown as Account; changed();
    })(); } } }, h('p', {}, say('We sent a code to {email}.', { email: email.value })), code, go, problem);
    form.replaceWith(second); code.focus();
  })(); } } }, email, send, problem);
  place.replaceChildren(form); email.focus();
}
/** The plan changed: the offer goes away, and a recording that waited at the free limit goes on. */
function changed() {
  person();
  if (account.pro && limited && job && (job.source.path || job.source.file) && !busy) void transcribe(true); else if (limited) offer();
}
function offer() {
  const place = h('div', {}), all = job ? clockTime(job.seconds) : '';
  plan.replaceChildren(...(account.pro ? [h('h3', {}, say('{hours} hours is the longest Yap reads at once', { hours: PRO_MINUTES / 60 }))] : [
    h('h3', {}, say('The first {minutes} minutes of each recording are free', { minutes: FREE_MINUTES })),
    h('p', {}, say('This one is {all} long. Yap Pro writes down recordings of up to {hours} hours here, and types what you say in every app on your Mac, PC and phone.', { all, hours: PRO_MINUTES / 60 })),
    h('div', { class: 'yap-tools' },
      h('a', { class: 'button primary', href: shop('limit'), target: '_blank', rel: 'noopener' }, say('See Yap Pro')),
      account.email ? h('button', { type: 'button', on: { click: () => void refresh() } }, say('I have it now')) : h('button', { type: 'button', on: { click: () => signIn(place) } }, say('I have Yap Pro'))),
    account.email ? h('p', { class: 'yap-note' }, say('{email} has no running plan.', { email: account.email })) : '', place].filter(Boolean) as Node[]));
}
async function refresh() { const { ok, body } = await api('GET', '/account?now=1'); if (ok) { account = body as unknown as Account; changed(); } }
function person() {
  const place = h('div', {});
  who.replaceChildren(...(account.email ? [
    h('span', {}, account.pro ? say('Yap Pro: {email}', { email: account.email }) : say('{email} has no running plan.', { email: account.email })),
    account.pro ? '' : h('a', { href: shop('foot'), target: '_blank', rel: 'noopener' }, say('See Yap Pro')),
    h('button', { type: 'button', class: 'tertiary', on: { click: () => void api('DELETE', '/account').then(() => { account = { email: '', pro: false, until: null }; person(); }) } }, say('Sign out')),
  ] : [
    h('span', {}, say('Free: the first {minutes} minutes of each recording.', { minutes: FREE_MINUTES })),
    h('a', { href: shop('foot'), target: '_blank', rel: 'noopener' }, say('See Yap Pro')),
    h('button', { type: 'button', class: 'tertiary', on: { click: () => signIn(place) } }, say('I have Yap Pro')), place,
  ]).filter(Boolean));
}

// ---------------------------------------------------------------- the newest recordings
async function list() {
  let found: Found[] = [];
  try { found = await newest(); } catch (error) { console.warn('Yap', error); }
  const day = new Intl.DateTimeFormat(getCanonicalLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  recent.replaceChildren(h('h3', {}, say('Newest recordings in your Files')), found.length ? h('ul', {}, ...found.map(file => h('li', {},
    h('button', { type: 'button', on: { click: () => open(file.path) } },
      h('strong', {}, file.name), h('span', {}, [file.folder === '/' ? '' : file.folder.slice(1), day.format(file.changed), formatFileSize(file.size)].filter(Boolean).join(' · ')))))) : h('p', { class: 'yap-note' }, say('No audio or video files yet. Put one in Files, or choose one from this computer.')));
}
function open(path: string) {
  window.history.replaceState(null, '', `${generateUrl('/apps/yap/')}?file=${encodeURIComponent(path)}`);
  begin({ name: path.slice(path.lastIndexOf('/') + 1), folder: path.slice(0, path.lastIndexOf('/')) || '/', source: { path }, seconds: 0 });
}

// ---------------------------------------------------------------- opening
page.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('over'); });
page.addEventListener('dragleave', () => drop.classList.remove('over'));
page.addEventListener('drop', event => {
  event.preventDefault(); drop.classList.remove('over');
  const file = event.dataTransfer?.files[0];
  if (file && !job) begin({ name: file.name, folder: null, source: { file }, seconds: 0 });
});
window.addEventListener('beforeunload', event => { if (busy && cues.length) event.preventDefault(); });

void (async () => {
  person(); show();
  const answer = await api('GET', '/account').catch(() => null);
  if (answer?.ok) { account = answer.body as unknown as Account; person(); }
  const wanted = new URLSearchParams(location.search).get('file');
  let last: { job: Job; cues: Cue[]; spoken: string; reached: number; limited: boolean } | null = null;
  try { last = JSON.parse(sessionStorage.getItem('yap-text') ?? 'null'); } catch { /* none */ }
  if (last?.job && last.cues.length && (wanted ?? undefined) === last.job.source.path) {
    ({ job, spoken, reached, limited } = last); heading.textContent = job.name; add(last.cues); if (limited) offer();
    tell(done());
  } else if (wanted) open(wanted.startsWith('/') ? wanted : `/${wanted}`);
  void list();
})();
