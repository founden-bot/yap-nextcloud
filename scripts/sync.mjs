// The parts of Yap this app shares with yapapp.cc: how a recording is read, cut into pieces and written down, and the
// speech library. They are made in Yap's own workspace and copied here, so a fix there is a fix here.
import { copyFile, mkdir } from 'node:fs/promises'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url)), app = path.join(root, '../apps/app');
await mkdir(path.join(root, 'src/speech'), { recursive: true }); await mkdir(path.join(root, 'vendor'), { recursive: true });
for (const name of ['transcript-file.ts', 'heard-lines.ts', 'recording.ts', 'resample.ts', 'polish.ts']) await copyFile(path.join(app, 'src/lib/verba', name), path.join(root, 'src/speech', name));
for (const name of ['speech-language.mjs', 'pcm-worklet.mjs']) await copyFile(path.join(app, 'public/dictation', name), path.join(root, 'src/speech', name));
const vendor = path.join(app, 'public/dictation/vendor');
for (const [from, to] of [
  ['transformers/transformers.min.js', 'transformers.min.js'], ['transformers/LICENSE', 'LICENSE-transformers'], ['ort/LICENSE', 'LICENSE-onnxruntime'],
  ['ort/ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.mjs'], ['ort/ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.wasm'],
  ['ort/ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.mjs'], ['ort/ort-wasm-simd-threaded.asyncify.wasm', 'ort-wasm-simd-threaded.asyncify.wasm'],
]) await copyFile(path.join(vendor, from), path.join(root, 'vendor', to));
