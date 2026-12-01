// Browser-side media processing: screenshots from the video, and 16 kHz mono audio for Whisper.

const FRAME_EVERY_SECONDS = 30;
const MAX_FRAMES = 16;
const FRAME_WIDTH = 1280;

function loadVideo(url) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    video.onloadedmetadata = () => resolve(video);
    video.onerror = () => reject(new Error('This browser cannot read that video file. Try an .mp4 (H.264) recording in Chrome.'));
  });
}

function seek(video, time) {
  return new Promise((resolve, reject) => {
    const done = () => { video.removeEventListener('seeked', done); resolve(); };
    video.addEventListener('seeked', done);
    video.onerror = () => reject(new Error('Could not read a frame from the video.'));
    video.currentTime = time;
  });
}

export async function extractFrames(file, onProgress) {
  const url = URL.createObjectURL(file);
  try {
    const video = await loadVideo(url);
    const duration = video.duration;
    if (!isFinite(duration) || duration <= 0) throw new Error('Could not read the video length.');
    const count = Math.max(1, Math.min(MAX_FRAMES, Math.ceil(duration / FRAME_EVERY_SECONDS)));
    const scale = Math.min(1, FRAME_WIDTH / (video.videoWidth || FRAME_WIDTH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round((video.videoWidth || FRAME_WIDTH) * scale);
    canvas.height = Math.round((video.videoHeight || 720) * scale);
    const ctx = canvas.getContext('2d');
    const frames = [];
    for (let i = 0; i < count; i++) {
      const t = ((i + 0.5) * duration) / count;
      await seek(video, t);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.7).split(',')[1];
      const mm = Math.floor(t / 60), ss = String(Math.floor(t % 60)).padStart(2, '0');
      frames.push({ label: `${i + 1} (at ${mm}:${ss})`, data });
      onProgress?.((i + 1) / count);
    }
    return { frames, duration };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function extractAudio(file) {
  const buffer = await file.arrayBuffer();
  const ctx = new AudioContext();
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(buffer);
  } catch {
    throw new Error('Could not read the audio track. Make sure the recording has sound and is an .mp4, .webm, .mov or audio file.');
  } finally {
    ctx.close();
  }
  const rate = 16000;
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

// Split 16 kHz mono audio into WAV chunks (base64) small enough for Apps Script and OpenAI.
export const AUDIO_CHUNK_SECONDS = 240;

function toWavBase64(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  str(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function audioChunks(samples, rate = 16000) {
  const size = AUDIO_CHUNK_SECONDS * rate;
  const chunks = [];
  for (let i = 0; i < samples.length; i += size) chunks.push(toWavBase64(samples.subarray(i, i + size), rate));
  return chunks;
}
