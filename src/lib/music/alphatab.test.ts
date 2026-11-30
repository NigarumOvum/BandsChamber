import { describe, expect, it } from "vitest";
import { toAlphaTex } from "../alphatab";
import type { TabFretboardTrack } from "./tab-grid";
import type { TimeSignature, NoteDivision } from "./tab-grid";

function makeTrack(partial: Partial<TabFretboardTrack> & { name: string }): TabFretboardTrack {
  return {
    id: "test-1",
    instrument: "Steel",
    tuningId: "guitar-standard",
    tuningName: "Standard",
    grid: [
      { label: "e", cells: ["0", "1", "0", "-", "0"] },
      { label: "B", cells: ["0", "0", "1", "1", "1"] },
      { label: "G", cells: ["1", "1", "0", "0", "0"] },
      { label: "D", cells: ["0", "0", "0", "1", "1"] },
      { label: "A", cells: ["0", "1", "1", "0", "0"] },
      { label: "E", cells: ["1", "1", "0", "0", "0"] },
    ],
    ...partial,
  };
}

describe("toAlphaTex", () => {
  it("emits metadata, one track and a per-bar note line", () => {
    const out = toAlphaTex([makeTrack({ name: "Guitar" })], 120, { numerator: 4, denominator: 4 } as TimeSignature, 16 as NoteDivision, 5);
    expect(out.source).toContain("\\title");
    expect(out.source).toContain("\\track \"Guitar\"");
    expect(out.source).toContain(":16");
    expect(out.source).toMatch(/\d+\.\d+\.\d+/);
    expect(out.source).toContain("\\time 4/4");
    expect(out.source).toContain("\\tempo { value 120 }");
  });

  it("emits a bar separator '|' between bars", () => {
    const out = toAlphaTex([makeTrack({ name: "Bass" })], 90, { numerator: 4, denominator: 4 } as TimeSignature, 8 as NoteDivision, 16);
    const bars = out.source.split("|");
    expect(bars.length).toBeGreaterThan(1);
    for (const b of bars) {
      expect(b).toMatch(/^\s*[^|]*$/);
    }
  });

  it("converts rest cells ('-') to alphaTab rests", () => {
    const track: TabFretboardTrack = {
      id: "guitar-1",
      name: "Guitar",
      instrument: "Steel",
      tuningId: "guitar-standard",
      tuningName: "Standard",
      grid: [
        { label: "e", cells: ["-", "-", "-", "-", "-"] },
        { label: "B", cells: ["0", "0", "0", "0", "0"] },
        { label: "G", cells: ["-", "-", "-", "-", "-"] },
        { label: "D", cells: ["-", "-", "-", "-", "-"] },
        { label: "A", cells: ["-", "-", "-", "-", "-"] },
        { label: "E", cells: ["-", "-", "-", "-", "-"] },
      ],
    };
    const out = toAlphaTex([track], 100, { numerator: 4, denominator: 4 } as TimeSignature, 16 as NoteDivision, 5);
    expect(out.source).toContain("r.");
    expect(out.source).toContain("r.1");
  });

  it("uses the supplied bpm and time signature in the header", () => {
    const out = toAlphaTex([makeTrack({ name: "Drums" })], 140, { numerator: 6, denominator: 8 } as TimeSignature, 16 as NoteDivision, 8);
    expect(out.source).toContain("\\tempo { value 140 }");
    expect(out.source).toContain("\\time 6/8");
  });

  it("tolerates an unknown tuningId (no \\tuning line emitted)", () => {
    const track: TabFretboardTrack = {
      id: "guitar-1",
      name: "Guitar",
      instrument: "Steel",
      tuningId: "unknown-tuning",
      tuningName: "Unknown",
      grid: [{ label: "e", cells: ["0"] }],
    };
    const out = toAlphaTex([track], 100, { numerator: 4, denominator: 4 } as TimeSignature, 16 as NoteDivision, 1);
    expect(out).not.toContain("\\tuning");
  });
});
