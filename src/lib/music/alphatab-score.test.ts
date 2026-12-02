import { describe, expect, it } from "vitest";

import {
  decodeAlphaTabScore,
  encodeAlphaTabScore,
  MAX_ALPHATAB_SCORE_BYTES,
  parseStoredAlphaTabScore,
} from "@/lib/music/alphatab-score";

describe("AlphaTab score persistence", () => {
  it("round-trips binary score data and its filename", () => {
    const bytes = new Uint8Array([0, 1, 127, 128, 255]);
    const encoded = encodeAlphaTabScore("practice.gp5", bytes);

    expect(decodeAlphaTabScore(encoded)).toEqual({
      fileName: "practice.gp5",
      bytes,
    });
  });

  it("rejects unsupported, empty, oversized, and malformed score payloads", () => {
    expect(() => encodeAlphaTabScore("notes.txt", new Uint8Array([1]))).toThrow(
      "Unsupported score file format",
    );
    expect(() => encodeAlphaTabScore("empty.gp5", new Uint8Array())).toThrow(
      "Score files must be between 1 byte and 5 MB",
    );
    expect(() =>
      encodeAlphaTabScore("large.gp5", new Uint8Array(MAX_ALPHATAB_SCORE_BYTES + 1)),
    ).toThrow("Score files must be between 1 byte and 5 MB");
    expect(parseStoredAlphaTabScore("{invalid")).toBeNull();
    expect(
      decodeAlphaTabScore(JSON.stringify({ version: 1, fileName: "score.gp5", base64: "****" })),
    ).toBeNull();
  });
});
