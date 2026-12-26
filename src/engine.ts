// The page's side of the speech engine (worker.ts): which model this browser can run, and a worker that never hangs.
import models from '../resources/models.json';
import type { Heard } from './speech/heard-lines';

export type Way = { model: 'turbo-1' | 'small-1'; device: 'webgpu' | 'wasm' };
export const LARGE: Way = { model: 'turbo-1', device: 'webgpu' };
export const SMALL: Way = { model: 'small-1', device: 'wasm' };
export const megabytes = ({ model }: Way) => Math.round(Object.entries(models[model].files).reduce((sum, [name, { size }]) => sum + (name.endsWith('.onnx') ? size : 0), 0) / 1e6);

/** The large model needs the graphics chip and room for it. Phones and Safari report one and then close the page. */
export async function bestWay(): Promise<Way> {
  const agent = navigator.userAgent, memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (/Android|iPhone|iPad|iPod/i.test(agent) || (/AppleWebKit/.test(agent) && !/Chrom(e|ium)\//.test(agent)) || memory < 8) return SMALL;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const adapter = await (navigator as any).gpu?.requestAdapter().catch(() => null);
  return adapter?.features.has('shader-f16') && adapter.limits.maxBufferSize >= 256_000_000 && adapter.limits.maxStorageBufferBindingSize >= 128_000_000 ? LARGE : SMALL;
}

const STALLED = 180_000, PIECE = 300_000; // a download without a byte, and one piece of sound: longer than any slow computer takes

export class Engine {
  private worker: Worker;
  private waiting = new Map<number, { done: (value: unknown) => void; fail: (error: Error) => void; timer: number; limit: number }>();
  private next = 0;
  private ready: Promise<unknown> | null = null;

  constructor(address: string, readonly way: Way, private loaded: (bytes: number) => void) {
    this.worker = new Worker(address, { type: 'module' });
    this.worker.onmessage = ({ data }) => {
      if ('loaded' in data) { this.loaded(data.loaded); for (const job of this.waiting.values()) this.time(job); return; }
      const job = this.waiting.get(data.id);
      if (!job) return;
      this.waiting.delete(data.id); clearTimeout(job.timer);
      if ('error' in data) job.fail(new Error(data.error)); else job.done(data.result);
    };
    this.worker.onerror = event => this.dispose(event.message || 'The speech engine stopped');
  }
  private time(job: { timer: number; limit: number }) {
    clearTimeout(job.timer);
    job.timer = window.setTimeout(() => this.dispose('The speech engine does not answer'), job.limit);
  }
  private ask<T>(op: string, data: Record<string, unknown>, limit: number, move: Transferable[] = []): Promise<T> {
    return new Promise<T>((done, fail) => {
      const id = ++this.next, job = { done: done as (value: unknown) => void, fail, timer: 0, limit };
      this.waiting.set(id, job); this.time(job);
      this.worker.postMessage({ id, op, ...data }, move);
    });
  }
  prepare() { return this.ready ??= this.ask('prepare', { ...this.way }, STALLED); }
  async language(audio: Float32Array) { await this.prepare(); return this.ask<string>('language', { audio }, PIECE, [audio.buffer]); }
  async hear(audio: Float32Array, language: string, times: boolean) { await this.prepare(); return this.ask<Heard>('hear', { audio, language, times }, PIECE, [audio.buffer]); }
  dispose(why = 'The speech engine was stopped') {
    this.worker.terminate();
    for (const job of this.waiting.values()) { clearTimeout(job.timer); job.fail(new Error(why)); }
    this.waiting.clear();
  }
}
