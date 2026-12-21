/** Client-side media preparation and the rule for putting a suggestion into the form. */
import type { PartDraft } from "@/lib/ai/part-draft";

export const AUDIO_RATE = 16_000;
export const MAX_RECORD_SECONDS = 30;
const MAX_PHOTO_SIDE = 1280;

/** 16-bit mono PCM WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const tag = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  tag(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => {
    const s = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  });
  return new Blob([view.buffer], { type: "audio/wav" });
}

/** Changes the sample rate: averages each window going down, interpolates going up. */
export function downsample(samples: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return samples.slice();
  const ratio = from / to;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = i * ratio;
    if (ratio < 1) {
      const at = Math.floor(start);
      const next = samples[Math.min(at + 1, samples.length - 1)];
      out[i] = samples[at] + (next - samples[at]) * (start - at);
      continue;
    }
    const first = Math.floor(start);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = first; j < end; j++) sum += samples[j];
    out[i] = sum / (end - first);
  }
  return out;
}

/** Decoded channels to what the server accepts: mono, 16 kHz, at most 30 s. */
export function recordingToSamples(channels: Float32Array[], sampleRate: number): Float32Array {
  const mono = new Float32Array(channels[0]?.length ?? 0);
  for (const channel of channels) channel.forEach((s, i) => (mono[i] += s / channels.length));
  return downsample(mono, sampleRate, AUDIO_RATE).subarray(0, MAX_RECORD_SECONDS * AUDIO_RATE);
}

/** Turns a MediaRecorder result (webm, mp4, ogg) into WAV. Browser only. */
export async function recordingToWav(recording: Blob): Promise<Blob> {
  const context = new AudioContext();
  try {
    const audio = await context.decodeAudioData(await recording.arrayBuffer());
    const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
    const samples = recordingToSamples(channels, audio.sampleRate);
    if (samples.length === 0) throw new Error("empty recording");
    return encodeWav(samples, AUDIO_RATE);
  } finally {
    void context.close();
  }
}

export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Re-encodes to a JPEG of at most 1280 px, which also drops EXIF data. Browser only. */
export async function shrinkImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const canvas = document.createElement("canvas");
  const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_PHOTO_SIDE);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  context.fillStyle = "#fff"; // JPEG has no transparency
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("encoding failed");
  return new File([blob], "photo.jpg", { type: "image/jpeg" });
}

type TextFields = { partName: string; notes: string };

/** True when a suggestion would overwrite something, so the customer must confirm. */
export function hasTypedContent({ partName, notes }: TextFields): boolean {
  return Boolean(partName.trim() || notes.trim());
}

/** An empty suggested note never erases what the customer wrote. */
export function applyDraft<T extends TextFields>(fields: T, draft: PartDraft): T {
  return { ...fields, partName: draft.partName, notes: draft.notes || fields.notes };
}
