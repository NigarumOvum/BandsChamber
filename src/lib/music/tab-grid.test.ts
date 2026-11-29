import { describe, expect, it } from "vitest";

import {
  gridToAscii,
  multiFretboardToAscii,
  NOTE_DIVISIONS,
  reconcileTabGridRows,
  secondsPerStep,
  stepsPerBar,
  stepsPerBeat,
  type TabFretboardTrack,
} from "@/lib/music/tab-grid";

describe("reconcileTabGridRows", () => {
  it("uses the selected preset's exact string order and count", () => {
    const current = [
      { label: "E", cells: ["1", "-"] },
      { label: "A", cells: ["2", "-"] },
      { label: "D", cells: ["3", "-"] },
      { label: "G", cells: ["4", "-"] },
      { label: "B", cells: ["5", "-"] },
      { label: "e", cells: ["6", "-"] },
    ];

    expect(reconcileTabGridRows(current, ["e", "B", "G", "D", "A", "E"], 2)).toEqual([
      { label: "e", cells: ["1", "-"] },
      { label: "B", cells: ["2", "-"] },
      { label: "G", cells: ["3", "-"] },
      { label: "D", cells: ["4", "-"] },
      { label: "A", cells: ["5", "-"] },
      { label: "E", cells: ["6", "-"] },
    ]);
  });

  it("handles repeated labels and changing string counts without duplicating rows", () => {
    const current = [
      { label: "e", cells: ["1", "2"] },
      { label: "B", cells: ["3", "4"] },
      { label: "e", cells: ["5", "6"] },
    ];

    expect(reconcileTabGridRows(current, ["e", "B", "e", "A"], 3)).toEqual([
      { label: "e", cells: ["1", "2", "-"] },
      { label: "B", cells: ["3", "4", "-"] },
      { label: "e", cells: ["5", "6", "-"] },
      { label: "A", cells: ["-", "-", "-"] },
    ]);
    expect(reconcileTabGridRows(current, ["e", "B"], 1)).toEqual([
      { label: "e", cells: ["1"] },
      { label: "B", cells: ["3"] },
    ]);
  });

  it("calculates bar and beat divisions for common meters", () => {
    expect(stepsPerBar({ numerator: 4, denominator: 4 }, 16)).toBe(16);
    expect(stepsPerBar({ numerator: 6, denominator: 8 }, 16)).toBe(12);
    expect(stepsPerBar({ numerator: 7, denominator: 8 }, 8)).toBe(7);
    expect(stepsPerBeat({ numerator: 4, denominator: 4 }, 16)).toBe(4);
    expect(stepsPerBeat({ numerator: 6, denominator: 8 }, 16)).toBe(6);
    expect(stepsPerBeat({ numerator: 7, denominator: 8 }, 16)).toBe(2);
  });

  it("calculates note-step timing from tempo and note division", () => {
    expect(secondsPerStep(120, 8)).toBeCloseTo(0.25);
    expect(secondsPerStep(120, 16)).toBeCloseTo(0.125);
    expect(secondsPerStep(60, 32)).toBeCloseTo(0.125);
    expect(NOTE_DIVISIONS).toEqual([8, 16, 32]);
  });
});

describe("multiFretboardToAscii", () => {
  it("formats a single fretboard cleanly into ASCII tab", () => {
    const fretboard: TabFretboardTrack = {
      id: "fb-1",
      name: "Lead Guitar",
      instrument: "Steel",
      tuningId: "guitar-standard",
      tuningName: "Standard (E A D G B E)",
      grid: [
        { label: "e", cells: ["-", "3", "-", "-"] },
        { label: "B", cells: ["-", "-", "0", "-"] },
      ],
    };

    const ascii = multiFretboardToAscii(
      [fretboard],
      120,
      { numerator: 2, denominator: 4 },
      8,
      100,
    );

    expect(ascii).toContain("Tab Studio Export · Lead Guitar (Steel)");
    expect(ascii).toContain("Tuning: Standard (E A D G B E)");
    expect(ascii).toContain("e  |--3----|");
    expect(ascii).toContain("B  |----0--|");
  });

  it("formats multiple fretboards into ASCII tab separated by headers", () => {
    const fretboard1: TabFretboardTrack = {
      id: "fb-1",
      name: "Guitar 1",
      instrument: "Steel",
      tuningId: "guitar-standard",
      tuningName: "Standard (E A D G B E)",
      grid: [
        { label: "e", cells: ["1", "-"] },
        { label: "B", cells: ["-", "2"] },
      ],
    };

    const fretboard2: TabFretboardTrack = {
      id: "fb-2",
      name: "Bass 1",
      instrument: "Bass",
      tuningId: "bass-standard",
      tuningName: "Standard Bass (E A D G)",
      grid: [
        { label: "G", cells: ["3", "-"] },
        { label: "D", cells: ["-", "4"] },
      ],
    };

    const ascii = multiFretboardToAscii(
      [fretboard1, fretboard2],
      120,
      { numerator: 1, denominator: 4 },
      8,
      100,
    );

    expect(ascii).toContain("Tab Studio Export · Guitar 1 (Steel)");
    expect(ascii).toContain("e  |1--|");
    expect(ascii).toContain("Tab Studio Export · Bass 1 (Bass)");
    expect(ascii).toContain("G  |3--|");
  });
});
