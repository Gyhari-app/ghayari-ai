import { describe, expect, it } from "vitest";
import { applyDraft, downsample, encodeWav, fitWithin, hasTypedContent, recordingToSamples } from "@/lib/ai/media";
import { hasValidSignature } from "@/lib/ai/part-draft";

const ascii = (view: DataView, at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));
const draft = { partName: "صدام أمامي", notes: "جهة السائق", question: null };

describe("encodeWav", () => {
  it("writes a 16-bit mono PCM header and clamped samples", async () => {
    const blob = encodeWav(new Float32Array([0, 1, -1, 2, -2]), 16_000);
    const view = new DataView(await blob.arrayBuffer());
    expect(blob.type).toBe("audio/wav");
    expect([ascii(view, 0), ascii(view, 8), ascii(view, 12), ascii(view, 36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(view.getUint32(4, true)).toBe(36 + 10);
    expect([view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint16(34, true)]).toEqual([1, 1, 16_000, 16]);
    expect(view.getUint32(28, true)).toBe(32_000);
    expect(view.getUint32(40, true)).toBe(10);
    expect([0, 1, 2, 3, 4].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767, -32768]);
  });

  it("is accepted by the server's WAV check at exactly 30 seconds", async () => {
    const file = new File([encodeWav(new Float32Array(30 * 16_000), 16_000)], "a.wav", { type: "audio/wav" });
    expect(await hasValidSignature(file)).toBe(true);
  });
});

describe("downsample", () => {
  it("averages each window when lowering the rate", () => {
    expect(Array.from(downsample(new Float32Array([1, 1, 1, 0, 0, 0]), 48_000, 16_000))).toEqual([1, 0]);
  });
  it("keeps the duration for 44.1 kHz input", () => {
    expect(downsample(new Float32Array(44_100), 44_100, 16_000).length).toBe(16_000);
  });
  it("returns the same samples at the same rate, and interpolates upwards", () => {
    expect(Array.from(downsample(new Float32Array([0.5, -0.5]), 16_000, 16_000))).toEqual([0.5, -0.5]);
    expect(Array.from(downsample(new Float32Array([0, 1]), 8_000, 16_000))).toEqual([0, 0.5, 1, 1]);
  });
});

describe("recordingToSamples", () => {
  it("mixes to mono at 16 kHz and caps at 30 seconds", () => {
    const left = new Float32Array(31 * 32_000).fill(1);
    const right = new Float32Array(31 * 32_000).fill(0);
    const out = recordingToSamples([left, right], 32_000);
    expect(out.length).toBe(30 * 16_000);
    expect(out[0]).toBe(0.5);
  });
});

describe("fitWithin", () => {
  it("shrinks the longer side to the limit and never enlarges", () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(600, 800, 1280)).toEqual({ width: 600, height: 800 });
  });
});

describe("merge rule", () => {
  it("fills without asking only when both fields are empty", () => {
    expect(hasTypedContent({ partName: "  ", notes: "" })).toBe(false);
    expect(hasTypedContent({ partName: "صدام", notes: "" })).toBe(true);
    expect(hasTypedContent({ partName: "", notes: "يسار" })).toBe(true);
  });
  it("replaces name and notes and keeps the other fields", () => {
    expect(applyDraft({ partName: "قديم", notes: "قديم", phone: "050" }, draft)).toEqual({ partName: draft.partName, notes: draft.notes, phone: "050" });
  });
  it("does not erase typed notes with an empty suggestion", () => {
    expect(applyDraft({ partName: "", notes: "ملاحظتي" }, { ...draft, notes: "" }).notes).toBe("ملاحظتي");
  });
});
