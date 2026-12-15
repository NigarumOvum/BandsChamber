import { describe, expect, it } from "vitest";

import { detectPitchAutocorrelation, frequencyToNote } from "@/lib/music/pitch";

function makeSineBuffer(frequency: number, sampleRate: number, length: number, amplitude = 0.5, dcOffset = 0): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    buf[i] = dcOffset + amplitude * Math.sin((2 * Math.PI * frequency * i) / sampleRate);
  }
  return buf;
}

describe("pitch detection and note conversion", () => {
  it("converts frequencies to note names and cents accurately", () => {
    expect(frequencyToNote(440)).toEqual({ note: "A4", cents: 0 });
    expect(frequencyToNote(329.6275569128699)).toEqual({ note: "E4", cents: 0 });
    expect(frequencyToNote(82.4068892282175)).toEqual({ note: "E2", cents: 0 });
    expect(frequencyToNote(0)).toEqual({ note: "—", cents: 0 });
  });

  it("detects standard guitar frequencies accurately with parabolic interpolation", () => {
    const sampleRate = 48000;
    const result = detectPitchAutocorrelation(makeSineBuffer(329.63, sampleRate, 2048), sampleRate);
    expect(result).not.toBeNull();
    expect(result?.note).toBe("E4");
    expect(Math.abs(result?.cents ?? 99)).toBeLessThanOrEqual(2);
  });

  it("detects low bass frequencies (E1 and B0) with a 4096-sample buffer", () => {
    const sampleRate = 48000;
    const e1 = detectPitchAutocorrelation(makeSineBuffer(41.2, sampleRate, 4096), sampleRate);
    expect(e1).not.toBeNull();
    expect(e1?.note).toBe("E1");
    expect(Math.abs(e1?.cents ?? 99)).toBeLessThanOrEqual(3);

    const b0 = detectPitchAutocorrelation(makeSineBuffer(30.87, sampleRate, 4096), sampleRate);
    expect(b0).not.toBeNull();
    expect(b0?.note).toBe("B0");
    expect(Math.abs(b0?.cents ?? 99)).toBeLessThanOrEqual(4);
  });

  it("tolerates DC offset and quiet signals above the noise floor", () => {
    const sampleRate = 44100;
    const result = detectPitchAutocorrelation(makeSineBuffer(440, sampleRate, 2048, 0.02, 0.25), sampleRate);
    expect(result).not.toBeNull();
    expect(result?.note).toBe("A4");
    expect(Math.abs(result?.cents ?? 99)).toBeLessThanOrEqual(2);
  });

  it("returns null for silence or incoherent noise", () => {
    const sampleRate = 48000;
    expect(detectPitchAutocorrelation(new Float32Array(2048), sampleRate)).toBeNull();

    // Deterministic white noise via LCG
    const noise = new Float32Array(2048);
    let seed = 1337;
    for (let i = 0; i < noise.length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      noise[i] = ((seed / 0xffffffff) * 2 - 1) * 0.25;
    }
    expect(detectPitchAutocorrelation(noise, sampleRate)).toBeNull();
  });
});
