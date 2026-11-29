import { describe, expect, it } from "vitest";
import { getGuitarChordFingering, progressionToTabGrid } from "./progression-to-tab";

describe("progression-to-tab", () => {
  it("returns correct open voicings for standard chords", () => {
    // C Major: [e: 0, B: 1, G: 0, D: 2, A: 3, E: -1]
    expect(getGuitarChordFingering("C", "Maj")).toEqual([0, 1, 0, 2, 3, -1]);
    // G Major: [e: 3, B: 0, G: 0, D: 0, A: 2, E: 3]
    expect(getGuitarChordFingering("G", "Maj")).toEqual([3, 0, 0, 0, 2, 3]);
    // A Minor: [e: 0, B: 1, G: 2, D: 2, A: 0, E: -1]
    expect(getGuitarChordFingering("A", "min")).toEqual([0, 1, 2, 2, 0, -1]);
    // E Minor: [e: 0, B: 0, G: 0, D: 2, A: 2, E: 0]
    expect(getGuitarChordFingering("E", "min")).toEqual([0, 0, 0, 2, 2, 0]);
  });

  it("converts a 4-chord progression into evenly spaced tab columns", () => {
    const progression = [
      { root: "C", quality: "Maj" },
      { root: "G", quality: "Maj" },
      { root: "A", quality: "min" },
      { root: "F", quality: "Maj" },
    ];

    const grid = progressionToTabGrid(progression, 16);
    expect(grid.length).toBe(6);
    expect(grid[0].cells.length).toBe(16);

    // Chord 1 at col 0 (C: e is 0, B is 1)
    expect(grid[0].cells[0]).toBe("0"); // e
    expect(grid[1].cells[0]).toBe("1"); // B

    // Chord 2 at col 4 (G: e is 3, E is 3)
    expect(grid[0].cells[4]).toBe("3"); // e
    expect(grid[5].cells[4]).toBe("3"); // E

    // Intermediate columns remain "-"
    expect(grid[0].cells[1]).toBe("-");
    expect(grid[0].cells[2]).toBe("-");
  });
});
