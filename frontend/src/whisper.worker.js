// Runs Whisper speech-to-text inside the browser (no server). Model downloads once, then is cached.
import { pipeline } from '@huggingface/transformers';

const MODEL = 'onnx-community/whisper-base.en';
const RATE = 16000;
const CHUNK_SECONDS = 30;
let transcriber = null;

async function load() {
  if (transcriber) return transcriber;
  const webgpu = typeof navigator !== 'undefined' && 'gpu' in navigator && (await navigator.gpu.requestAdapter().catch(() => null));
  const opts = webgpu
    ? { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' } }
    : { device: 'wasm', dtype: 'q8' };
  transcriber = await pipeline('automatic-speech-recognition', MODEL, {
    ...opts,
    progress_callback: (p) => {
      if (p.status === 'progress' && p.total) self.postMessage({ type: 'download', file: p.file, loaded: p.loaded, total: p.total });
    },
  });
  return transcriber;
}

self.onmessage = async (event) => {
  try {
    const audio = event.data.audio;
    const asr = await load();
    self.postMessage({ type: 'ready' });
    const size = CHUNK_SECONDS * RATE;
    const total = Math.ceil(audio.length / size);
    const parts = [];
    for (let i = 0; i < total; i++) {
      const out = await asr(audio.subarray(i * size, Math.min(audio.length, (i + 1) * size)));
      parts.push((out.text || '').trim());
      self.postMessage({ type: 'progress', done: i + 1, total });
    }
    self.postMessage({ type: 'done', text: parts.filter(Boolean).join(' ') });
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
