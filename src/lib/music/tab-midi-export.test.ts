import { describe, expect, it } from "vitest";
import { exportTabToMidiBytes, noteNameToMidiNumber, type TabExportTrack } from "./tab-midi-export";
import { parseMidiFile } from "./midi-parser";

describe("tab-midi-export", () => {
  it("converts note names to standard MIDI numbers correctly", () => {
    expect(noteNameToMidiNumber("C4")).toBe(60);
    expect(noteNameToMidiNumber("A4")).toBe(69);
    expect(noteNameToMidiNumber("E2")).toBe(40);
    expect(noteNameToMidiNumber("E4")).toBe(64);
    expect(noteNameToMidiNumber("G3")).toBe(55);
  });

  it("exports valid standard MIDI bytes parseable by midi-parser", () => {
    const sampleTrack: TabExportTrack = {
      id: "track-1",
      name: "Lead Guitar",
      instrument: "Steel",
      tuningId: "guitar-standard",
      grid: [
        { label: "e", cells: ["0", "-", "-", "3", "-", "-", "-", "-"] },
        { label: "B", cells: ["-", "1", "-", "-", "-", "-", "-", "-"] },
        { label: "G", cells: ["-", "-", "0", "-", "-", "-", "-", "-"] },
        { label: "D", cells: ["-", "-", "-", "-", "2", "-", "-", "-"] },
        { label: "A", cells: ["-", "-", "-", "-", "-", "3", "-", "-"] },
        { label: "E", cells: ["-", "-", "-", "-", "-", "-", "3", "-"] },
      ],
    };

    const midiBytes = exportTabToMidiBytes([sampleTrack], {
      bpm: 120,
      noteDivision: 16,
    });

    expect(midiBytes.length).toBeGreaterThan(50);
    // Header tag 'MThd'
    expect(String.fromCharCode(...midiBytes.slice(0, 4))).toBe("MThd");

    // Parse back using our MIDI parser
    const parsed = parseMidiFile(midiBytes.buffer as ArrayBuffer);
    expect(parsed.bpm).toBe(120);
    expect(parsed.tracks.length).toBeGreaterThanOrEqual(1);

    // Track notes exist
    const instrumentTrack = parsed.tracks.find((t) => t.name === "Lead Guitar");
    expect(instrumentTrack).toBeDefined();
    expect(instrumentTrack!.notes.length).toBe(7);
  });

  it("handles multi-fretboard tracks and honors mute/solo", () => {
    const tracks: TabExportTrack[] = [
      {
        id: "t1",
        name: "Rhythm",
        instrument: "Steel",
        tuningId: "guitar-standard",
        solo: true,
        grid: [{ label: "e", cells: ["0", "0"] }],
      },
      {
        id: "t2",
        name: "Muted Track",
        instrument: "Bass",
        tuningId: "bass-standard",
        muted: true,
        grid: [{ label: "G", cells: ["2", "2"] }],
      },
    ];

    const bytes = exportTabToMidiBytes(tracks, { bpm: 100 });
    const parsed = parseMidiFile(bytes.buffer as ArrayBuffer);
    // Since t1 has solo: true, only t1 should be exported
    expect(parsed.tracks.some((t) => t.name === "Rhythm")).toBe(true);
    expect(parsed.tracks.some((t) => t.name === "Muted Track")).toBe(false);
  });

  it("exports percussion hits on the MIDI drum channel", () => {
    const bytes = exportTabToMidiBytes([{
      id: "drums",
      name: "Drums",
      instrument: "Drums",
      tuningId: "drums-kit",
      grid: [
        { label: "Kick", cells: ["x", "-", "-", "-"] },
        { label: "Snare", cells: ["-", "-", "x", "-"] },
      ],
    }], { noteDivision: 16 });
    const parsed = parseMidiFile(bytes.buffer as ArrayBuffer);
    const drums = parsed.tracks.find((track) => track.name === "Drums");

    expect(drums?.notes.map((note) => note.note)).toEqual([36, 38]);
  });
});
