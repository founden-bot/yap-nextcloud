// The speech engine, in a worker of the person's own browser. The model files come from this Nextcloud (never from
// another site) and stay in the browser's cache. Sound comes in, text goes out, both only between this page and here.
//
//   { id, op: 'prepare', model, device }     download, load and try the model
//   { id, op: 'language', audio }            which language is spoken
//   { id, op: 'hear', audio, language }      what is said in up to 30 seconds, in lines with their times
// Every message is answered with { id, result } or { id, error }; { loaded } (bytes of the model) comes in between.
import { detectSpeechLanguage } from './speech/speech-language.mjs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const at = (name: string) => new URL(name, self.location.href).href;
const post = (message: unknown) => (self as unknown as Worker).postMessage(message);
let library: Any = null, recognizer: Any = null, queue = Promise.resolve();

async function prepare({ model, device }: { model: string; device: 'webgpu' | 'wasm' }) {
  library = await import(/* the engine's own file on this server */ at('library'));
  const { env } = library, wasm = env.backends.onnx.wasm, part = device === 'webgpu' ? 'graphics' : 'processor';
  env.allowLocalModels = false; env.useWasmCache = false;
  env.remoteHost = at('../../model/'); env.remotePathTemplate = '{model}/';
  wasm.wasmPaths = { mjs: at(part), wasm: at(`${part}-binary`) };
  // Several cores where the browser lets the page share memory between them, and never all of them.
  wasm.numThreads = device === 'webgpu' || !self.crossOriginIsolated ? 1 : Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
  const files = new Map<string, number>();
  recognizer = await library.pipeline('automatic-speech-recognition', model, {
    device, dtype: device === 'webgpu' ? 'q4f16' : 'q8',
    progress_callback: (event: Any) => {
      if (event.status !== 'progress' || !/onnx/.test(event.file ?? '') || !Number.isFinite(event.loaded)) return;
      files.set(event.file, event.loaded);
      post({ loaded: [...files.values()].reduce((sum, bytes) => sum + bytes, 0) });
    },
  });
  // The first run compiles the model for this computer: a second of silence, thrown away.
  await recognizer(new Float32Array(16_000), { language: 'en', task: 'transcribe', max_new_tokens: 1 });
  return true;
}
const work: Record<string, (data: Any) => Promise<unknown>> = {
  prepare,
  language: ({ audio }) => detectSpeechLanguage(recognizer, audio, undefined, library.LogitsProcessorList),
  hear: ({ audio, language, times }) => recognizer(audio, { language, task: 'transcribe', ...(times ? { return_timestamps: true } : {}) }),
};
self.onmessage = ({ data }: MessageEvent) => {
  queue = queue.then(async () => {
    try { post({ id: data.id, result: await work[data.op](data) }); }
    catch (error) { post({ id: data.id, error: String((error as Error)?.message ?? error).slice(0, 300) }); }
  });
};
