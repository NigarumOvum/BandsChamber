import { importer, Settings } from "@coderline/alphatab";
import { describe, expect, it } from "vitest";

import { alphaTabScoreToAscii } from "@/lib/music/alphatab-ascii";
import {
  tabNotesToAlphaTex,
  tabTitleToAlphaTexFileName,
  visualTabGridToNotes,
  visualTabTracksToAlphaTex,
} from "@/lib/music/tab-notes";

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
    expect(alphaTabScoreToAscii(score)).toContain("E  |0[q]|");
  });

  it("supports chord groups, rests, and per-beat durations in the compact editor", () => {
    const source = tabNotesToAlphaTex(":8 (0.6 2.5) :4 r | :16 4.1", "Rhythm");
    expect(source).toBe('\\title "Rhythm"\n.\n:8 (0.6 2.5) :4 r | :16 4.1');

    const parser = new importer.AlphaTexImporter();
    parser.initFromString(source, new Settings());
    const score = parser.readScore();
    const firstBarBeats = score.tracks[0].staves[0].bars[0].voices[0].beats;
    expect(firstBarBeats[0]?.notes).toHaveLength(2);
    expect(firstBarBeats[0]?.duration).toBe(8);
    expect(firstBarBeats[1]?.isRest).toBe(true);
    expect(firstBarBeats[1]?.duration).toBe(4);
    expect(score.tracks[0].staves[0].bars[1].voices[0].beats[0]?.duration).toBe(16);
  });

  it("converts the six-string visual grid into AlphaTex with chords, rests, and bars", () => {
    const grid = Array.from({ length: 6 }, () => Array.from({ length: 17 }, () => ""));
    grid[0]![0] = "0";
    grid[5]![0] = "3";
    grid[2]![16] = "2";

    const notes = visualTabGridToNotes(grid);

    expect(notes.startsWith(":16 (0.1 3.6) :16 r")).toBe(true);
    expect(notes.split(" | ")).toHaveLength(2);
    expect(notes.endsWith(":16 2.3")).toBe(true);

    const parser = new importer.AlphaTexImporter();
    parser.initFromString(tabNotesToAlphaTex(notes, "Visual tab"), new Settings());
    const score = parser.readScore();
    const firstBar = score.tracks[0].staves[0].bars[0].voices[0].beats;
    const secondBar = score.tracks[0].staves[0].bars[1].voices[0].beats[0];

    expect(firstBar[0]?.notes.map((note) => [note.fret, note.string])).toEqual([[0, 6], [3, 1]]);
    expect(firstBar).toHaveLength(16);
    expect(secondBar?.notes[0]).toMatchObject({ fret: 2, string: 4 });
  });

  it("writes visual meter, tempo, and bar names into the AlphaTex score", () => {
    const grid = Array.from({ length: 6 }, () => Array.from({ length: 24 }, () => ""));
    grid[0]![0] = "3";
    grid[1]![12] = "5";

    const notes = visualTabGridToNotes(grid, 12);
    const source = tabNotesToAlphaTex(notes, "Named bars", {
      bpm: 132,
      timeSignature: { numerator: 3, denominator: 4 },
      barNames: ["Verse", "Chorus"],
    });

    expect(source).toContain("\\tempo 132");
    expect(source).toContain("\\ts (3 4)");
    expect(source).toContain('\\section "Verse"');
    expect(source).toContain('\\section "Chorus"');

    const parser = new importer.AlphaTexImporter();
    parser.initFromString(source, new Settings());
    const score = parser.readScore();

    expect(score.tempo).toBe(132);
    expect(score.masterBars[0]?.timeSignatureNumerator).toBe(3);
    expect(score.masterBars[0]?.timeSignatureDenominator).toBe(4);
    expect(score.masterBars[0]?.section?.text).toBe("Verse");
    expect(score.masterBars[1]?.section?.text).toBe("Chorus");
    expect(score.masterBars).toHaveLength(2);
  });

  it("leaves an empty visual grid blank and rejects out-of-range frets", () => {
    const grid = Array.from({ length: 6 }, () => Array.from({ length: 16 }, () => ""));
    expect(visualTabGridToNotes(grid)).toBe("");

    grid[0]![0] = "37";
    expect(() => visualTabGridToNotes(grid)).toThrow("Use a fret from 0 to 36");
  });

  it("rejects malformed or out-of-range fret.string notes", () => {
    expect(() => tabNotesToAlphaTex("0.6 4.x", "Song")).toThrow("Invalid note");
    expect(() => tabNotesToAlphaTex("37.6", "Song")).toThrow("Invalid note");
    expect(() => tabNotesToAlphaTex("0.7", "Song")).toThrow("Invalid note");
    expect(() => tabNotesToAlphaTex(":7 0.6", "Song")).toThrow("Invalid duration");
    expect(() => tabNotesToAlphaTex("(0.6 3.6)", "Song")).toThrow("string can only appear once");
  });

  it("creates a safe AlphaTex filename from a song title", () => {
    expect(tabTitleToAlphaTexFileName("My / Song?")).toBe("My - Song-.atex");
  });

  it("builds one playable AlphaTex score from guitar, bass, and drums tracks", () => {
    const guitar = Array.from({ length: 6 }, () => ({ label: "e", cells: Array.from({ length: 16 }, () => "-") }));
    const bass = Array.from({ length: 4 }, () => ({ label: "G", cells: Array.from({ length: 16 }, () => "-") }));
    const drums = [
      { label: "Kick", cells: Array.from({ length: 16 }, () => "-") },
      { label: "Snare", cells: Array.from({ length: 16 }, () => "-") },
    ];
    guitar[5]!.cells[0] = "3";
    bass[3]!.cells[0] = "5";
    drums[0]!.cells[0] = "x";
    drums[1]!.cells[4] = "x";

    const parser = new importer.AlphaTexImporter();
    parser.initFromString(visualTabTracksToAlphaTex([
      {
        name: "Steel Guitar",
        instrument: "Steel",
        tuning: ["E2", "A2", "D3", "G3", "B3", "E4"],
        grid: guitar,
      },
      {
        name: "Bass",
        instrument: "Bass",
        tuning: ["E1", "A1", "D2", "G2"],
        grid: bass,
      },
      {
        name: "Drums",
        instrument: "Drums",
        grid: drums,
        percussionNotes: [36, 38],
      },
    ], "Band"), new Settings());
    const score = parser.readScore();

    expect(score.tracks.map((track) => track.name)).toEqual(["Steel Guitar", "Bass", "Drums"]);
    expect(score.tracks[0]?.staves[0]?.showTablature).toBe(true);
    expect(score.tracks[1]?.playbackInfo.program).toBe(33);
    expect(score.tracks[2]?.isPercussion).toBe(true);
  });
});
