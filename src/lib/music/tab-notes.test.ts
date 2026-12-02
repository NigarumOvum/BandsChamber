import { importer, Settings } from "@coderline/alphatab";
import { describe, expect, it } from "vitest";

import { alphaTabScoreToAscii } from "@/lib/music/alphatab-ascii";
import { tabNotesToAlphaTex, tabTitleToAlphaTexFileName } from "@/lib/music/tab-notes";

describe("tab note notation", () => {
  it("builds AlphaTex with the given title and bar separators", () => {
    expect(tabNotesToAlphaTex("0.6 3.6 | 2.5 |", "Song Name")).toBe(
      '\\title "Song Name"\n.\n:4 0.6 3.6 | 2.5',
    );
  });

  it("renders a low E open string as tablature in the named score", () => {
    const parser = new importer.AlphaTexImporter();
    parser.initFromString(tabNotesToAlphaTex("0.6", "Song Name"), new Settings());
    const score = parser.readScore();
    const staff = score.tracks[0].staves[0];
    const note = staff.bars[0].voices[0].beats[0].notes[0];

    expect(score.title).toBe("Song Name");
    expect(staff.showTablature).toBe(true);
    expect(note.isStringed).toBe(true);
    expect(note.fret).toBe(0);
    expect(note.string).toBe(1);
    expect(alphaTabScoreToAscii(score)).toContain("E  |0|");
  });

  it("rejects malformed or out-of-range fret.string notes", () => {
    expect(() => tabNotesToAlphaTex("0.6 4.x", "Song")).toThrow("Invalid note");
    expect(() => tabNotesToAlphaTex("37.6", "Song")).toThrow("Invalid note");
    expect(() => tabNotesToAlphaTex("0.7", "Song")).toThrow("Invalid note");
  });

  it("creates a safe AlphaTex filename from a song title", () => {
    expect(tabTitleToAlphaTexFileName("My / Song?")).toBe("My - Song-.atex");
  });
});
