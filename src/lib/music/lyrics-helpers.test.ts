import { describe, expect, it } from "vitest";
import { countLineSyllables, transposeLyricsChords } from "./lyrics-helpers";

describe("lyrics-helpers", () => {
  it("counts syllables ignoring chord brackets", () => {
    expect(countLineSyllables("[C] Yesterday, all my troubles seemed so far away")).toBe(13);
    expect(countLineSyllables("[Am] [G] [F]")).toBe(0);
    expect(countLineSyllables("Hello world")).toBe(3);
  });

  it("transposes chord tags in lyrics up and down", () => {
    const input = "[C] Here comes the [G] sun, and I say [Am7] it's all [F/A] right";

    // Transpose +2 semitones: C->D, G->A, Am7->Bm7, F/A->G/B
    const upTwo = transposeLyricsChords(input, 2);
    expect(upTwo).toBe("[D] Here comes the [A] sun, and I say [Bm7] it's all [G/B] right");

    // Transpose -1 semitone: C->B, G->F#, Am7->G#m7
    const downOne = transposeLyricsChords(input, -1);
    expect(downOne).toBe("[B] Here comes the [F#] sun, and I say [G#m7] it's all [E/G#] right");
  });
});
