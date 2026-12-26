// Builds the app into dist/yap (what goes on a Nextcloud server) and packs dist/yap-<version>.tar.gz.
// Needs only this repository and `npm ci`. The version is appinfo/info.xml's.
import { build } from 'esbuild'; import { cp, copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url)), out = path.join(root, 'dist/yap'), from = (...parts) => path.join(root, ...parts), to = (...parts) => path.join(out, ...parts);
const version = (await readFile(from('appinfo/info.xml'), 'utf8')).match(/<version>([^<]+)</)[1];

await rm(from('dist'), { recursive: true, force: true }); await mkdir(to('js/engine'), { recursive: true });
for (const folder of ['appinfo', 'lib', 'templates', 'css', 'img', 'resources']) await cp(from(folder), to(folder), { recursive: true });
for (const file of ['LICENSE', 'README.md', 'CHANGELOG.md']) await copyFile(from(file), to(file));

const common = { absWorkingDir: root, bundle: true, minify: true, target: ['chrome120', 'firefox128', 'safari17'], legalComments: 'eof', logLevel: 'warning', loader: { '.svg': 'text' }, define: { 'process.env.NODE_ENV': '"production"' } };
await build({ ...common, format: 'iife', entryPoints: { 'yap-main': 'src/main.ts', 'yap-files': 'src/files.ts' }, outdir: to('js') });
await build({ ...common, format: 'esm', entryPoints: { worker: 'src/worker.ts' }, outdir: to('js/engine') });
for (const [name, file] of [['transformers.js', 'transformers.min.js'], ['ort-graphics.js', 'ort-wasm-simd-threaded.asyncify.mjs'], ['ort-graphics.bin', 'ort-wasm-simd-threaded.asyncify.wasm'], ['ort-processor.js', 'ort-wasm-simd-threaded.mjs'], ['ort-processor.bin', 'ort-wasm-simd-threaded.wasm']]) await copyFile(from('vendor', file), to('js/engine', name));
await copyFile(from('src/speech/pcm-worklet.mjs'), to('js/engine/microphone.js'));
await mkdir(to('LICENSES'), { recursive: true });
for (const name of ['transformers', 'onnxruntime']) await copyFile(from('vendor', `LICENSE-${name}`), to('LICENSES', `${name}.txt`));
await copyFile(from('node_modules/mediabunny/LICENSE'), to('LICENSES/mediabunny.txt'));

// The texts: English is in the code, every other language in src/l10n/<language>.json.
const code = (await Promise.all(['main.ts', 'files.ts'].map(file => readFile(from('src', file), 'utf8')))).join('\n');
const used = new Set([...code.matchAll(/\b(?:say\(|t\('yap', )'((?:[^'\\]|\\.)*)'/g)].map(match => match[1].replace(/\\'/g, "'")));
await mkdir(to('l10n'), { recursive: true });
const problems = [];
for (const file of (await readdir(from('src/l10n'))).filter(name => name.endsWith('.json'))) {
  const language = file.slice(0, -5), translations = JSON.parse(await readFile(from('src/l10n', file), 'utf8'));
  for (const text of used) if (!translations[text]) problems.push(`${language} lacks: ${text}`);
  for (const [text, own] of Object.entries(translations)) {
    if (!used.has(text)) problems.push(`${language} has a text the app does not: ${text}`);
    const values = said => (said.match(/\{\w+\}/g) ?? []).sort().join();
    if (values(text) !== values(own)) problems.push(`${language}: other values in: ${own}`);
  }
  const pluralForm = /^fr/.test(language) ? 'nplurals=2; plural=(n > 1);' : 'nplurals=2; plural=(n != 1);';
  await writeFile(to('l10n', `${language}.json`), JSON.stringify({ translations, pluralForm }));
  await writeFile(to('l10n', `${language}.js`), `OC.L10N.register("yap", ${JSON.stringify(translations)}, ${JSON.stringify(pluralForm)});\n`);
}
if (process.argv.includes('--texts')) { console.log(JSON.stringify([...used], null, 1)); process.exit(); }
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

execFileSync('tar', ['--no-xattrs', '--no-mac-metadata', '--uid', '0', '--gid', '0', '--uname', 'root', '--gname', 'root', '-czf', from('dist', `yap-${version}.tar.gz`), '-C', from('dist'), 'yap'].filter(option => process.platform === 'darwin' || !/no-mac/.test(option)));
console.log(`yap ${version}`, execFileSync('du', ['-sh', from('dist', `yap-${version}.tar.gz`)]).toString().split('\t')[0].trim());
