// Writes resources/models.json: the speech models' files, pinned to one revision each, with their sizes and SHA-256.
// The app serves these files and no others. Run it only to move to another model or revision.
import { createHash } from 'node:crypto'; import { writeFile } from 'node:fs/promises';
const models = {
  // OpenAI's Whisper large-v3-turbo, for a computer whose browser can use the graphics chip.
  'turbo-1': { repo: 'onnx-community/whisper-large-v3-turbo', revision: '360ebcde2559d60bb474678be3c1de9ef347d01a', weights: ['encoder_model_q4f16', 'decoder_model_merged_q4f16'] },
  // OpenAI's Whisper small, for every other browser: it runs on the processor.
  'small-1': { repo: 'onnx-community/whisper-small', revision: '36050c46d777d46dc4b5f43f6d90574fc38f8732', weights: ['encoder_model_quantized', 'decoder_model_merged_quantized'] },
};
const out = {};
for (const [name, { repo, revision, weights }] of Object.entries(models)) {
  const listed = await (await fetch(`https://huggingface.co/api/models/${repo}/tree/${revision}?recursive=true`)).json();
  const files = {};
  for (const path of ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json', ...weights.map(part => `onnx/${part}.onnx`)]) {
    const entry = listed.find(file => file.path === path);
    if (!entry) throw new Error(`${repo} has no ${path}`);
    const sha256 = entry.lfs?.oid ?? createHash('sha256').update(Buffer.from(await (await fetch(`https://huggingface.co/${repo}/resolve/${revision}/${path}`)).arrayBuffer())).digest('hex');
    files[path] = { size: entry.size, sha256 };
  }
  out[name] = { repo, revision, files };
  console.log(name, Math.round(Object.values(files).reduce((sum, file) => sum + file.size, 0) / 1e6), 'MB');
}
await writeFile(new URL('../resources/models.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
