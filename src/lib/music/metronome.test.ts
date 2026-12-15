import { describe, expect, it } from "vitest";

import {
  calculateTapTempoBpm,
  clampBpm,
  getBeatsPerBar,
  isAccentBeat,
  MAX_METRONOME_BPM,
  MIN_METRONOME_BPM,
} from "@/lib/music/metronome";

describe("metronome domain helpers", () => {
  it("returns beats per bar for standard and compound signatures", () => {
    expect(getBeatsPerBar("2/4")).toBe(2);
    expect(getBeatsPerBar("3/4")).toBe(3);
    expect(getBeatsPerBar("4/4")).toBe(4);
    expect(getBeatsPerBar("5/4")).toBe(5);
    expect(getBeatsPerBar("6/8")).toBe(6);
    expect(getBeatsPerBar("7/8")).toBe(7);
    expect(getBeatsPerBar("9/8")).toBe(9);
    expect(getBeatsPerBar("12/8")).toBe(12);
  });

  it("identifies primary and compound accent beats", () => {
    expect(isAccentBeat(0, "4/4")).toBe(true);
    expect(isAccentBeat(2, "4/4")).toBe(false);
    expect(isAccentBeat(3, "6/8")).toBe(true);
    expect(isAccentBeat(2, "7/8")).toBe(true);
    expect(isAccentBeat(4, "7/8")).toBe(true);
    expect(isAccentBeat(6, "9/8")).toBe(true);
    expect(isAccentBeat(9, "12/8")).toBe(true);
  });

  it("computes and clamps tap tempo BPM", () => {
    expect(calculateTapTempoBpm([])).toBeNull();
    expect(calculateTapTempoBpm([1000])).toBeNull();
    expect(calculateTapTempoBpm([0, 500, 1000, 1500])).toBe(120);
    expect(calculateTapTempoBpm([0, 100, 200])).toBe(MAX_METRONOME_BPM);
    expect(clampBpm(10)).toBe(MIN_METRONOME_BPM);
    expect(clampBpm(300)).toBe(MAX_METRONOME_BPM);
  });
});
