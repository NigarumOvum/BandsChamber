/**
 * Server-side helpers for the alphaTab.net renderer (replacement for the
 * ASCII tab grid). Provides the "alphaTab" partiture format and converts the
 * interactive fretboard grid into alphaTex source that alphaTab can render.
 *
 * alphaTab is a browser-only SDK; the player component (`alpha-tab-player.tsx`)
 * lazy-loads it on the client. This module only runs on the server route/api.
 */

import type { TabFretboardTrack, TimeSignature, NoteDivision } from "./music/tab-grid";
import { InstrumentFamily } from "./music/instruments";

/** alphaTab beat unit: steps per beat (pure copy of the grid helper). */
export function stepsPerBar(timeSignature: TimeSignature, noteDivision: NoteDivision): number {
  return (timeSignature.numerator * noteDivision) / timeSignature.denominator;
}

// ---------------------------------------------------------------------------
// markup / partiture format descriptors (shared with the partiture route)
// ---------------------------------------------------------------------------

export interface PartitureFormat {
  id: string;
  label: string;
  description: string;
  ext: string;
  /** true when this format needs a client-side SDK (browser-only). */
  needsClient: boolean;
}

export const PARTITURE_FORMATS: Record<string, PartitureFormat> = {
  alphatab: {
    id: "alphatab",
    label: "♪ alphaTab.net",
    description: "Interactive alphaTab.net notation (tab + staff + percussion)",
    ext: "txt",
    needsClient: true,
  },
  ascii: {
    id: "ascii",
    label: "ASCII Grid",
    description: "Text grid (current Tab Studio export)",
    ext: "txt",
    needsClient: false,
  },
  midi: {
    id: "midi",
    label: "MIDI",
    description: "Standard MIDI (SMF) audio data",
    ext: "mid",
    needsClient: false,
  },
  gp: {
    id: "gp7",
    label: "Guitar Pro",
    description: "Guitar Pro 7/8 partiture",
    ext: "gp7",
    needsClient: false,
  },
};

/** Returns the display label for a partiture format id. */
export function formatLabel(format: string): string {
  return PARTITURE_FORMATS[format as keyof typeof PARTITURE_FORMATS]?.label ?? format;
}

/** Returns the description for a partiture format id. */
export function formatDescription(format: string): string {
  return PARTITURE_FORMATS[format as keyof typeof PARTITURE_FORMATS]?.description ?? format;
}

/** Whether the given format id resolves to the alphaTab renderer. */
export function isAlphaTabFormat(format: string): boolean {
  return format === "alphatab";
}

/** Whether the format needs client-side JS (alphaTab SDK loads dynamically). */
export function needsClientSide(format: string): boolean {
  return PARTITURE_FORMATS[format as keyof typeof PARTITURE_FORMATS]?.needsClient ?? false;
}

// ---------------------------------------------------------------------------
// alphaTex generation: grid -> alphaTab source
// alphaTex note syntax for fretted instruments:
//   `fret.string.duration`  (duration is optional; 1 = current note division,
//                            2 = 2×, 4 = 4×, i.e. units of the active division)
//   e.g. `3.1.1` = fret 3, string 1, duration 1 (current division = 16th note)
//   e.g. `r.6.1` = rest on string 6, duration 1
// ---------------------------------------------------------------------------

// alphaTab expects the tuning listed from TOP (highest pitch) to BOTTOM.
const STANDARD_TUNINGS: Record<string, string[] | null> = {
  "guitar-standard": ["E4", "B3", "G3", "D3", "A2", "E2"],
  "guitar-dropd": ["D4", "A3", "D3", "G3", "B2", "E2"],
  "bass-standard": ["E2", "A1", "D1", "G1"],
  "bass-5string": ["B0", "E1", "A1", "D1", "G1"],
  "ukulele": ["G4", "C4", "E4", "A4"],
  "piano": null, // not used for pitched staff; alphaTab falls back to note names
};

function tuningString(tuningId: string): string | null {
  const t = STANDARD_TUNINGS[tuningId];
  if (!t) return null;
  return t.join(" ");
}

/** Map our instrument type to an alphaTab instrument name. */
function instrumentAlphaTab(instrument: string): string {
  switch (instrument) {
    case "Steel":
      return "E-Guitar";
    case "Nylon":
      return "Nylon-Guitar";
    case "Bass":
      return "Bass";
    case "Overdrive":
      return "E-Guitar";
    case "Percussion":
      return "Drums";
    default:
      return "E-Guitar";
  }
}

function escapeAlphaTex(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export interface AlphaTexResult {
  /** The alphaTex source text (one `\track` per fretboard). */
  source: string;
  /** Short summary of the rendered score (title + bars + tracks). */
  summary: string;
}

/** Convert the interactive fretboard grid to alphaTab.net source markup. */
export function toAlphaTex(
  fretboards: readonly TabFretboardTrack[],
  bpm: number,
  timeSignature: TimeSignature,
  noteDivision: NoteDivision,
  columnCount: number,
): AlphaTexResult {
  const lines: string[] = [];

  // Metadata
  const title = fretboards
    .map((f) => f.name)
    .filter(Boolean)
    .join(", ") || "Fretboard composition";
  lines.push(`\\title "${escapeAlphaTex(title)}"`);
  lines.push(`\\subtitle "${escapeAlphaTex("Interactive Fretboard Grid · alphaTab")}"`);
  lines.push(`\\artist "BandsChamber"`);
  lines.push(`\\measureCount ${Math.max(1, Math.ceil(columnCount / stepsPerBar(timeSignature, noteDivision)))}`);
  lines.push(`\\tempo { value ${bpm} }`);
  lines.push(`\\time ${timeSignature.numerator}/${timeSignature.denominator}`);
  lines.push(`\\swing 0`);
  lines.push(`\\beatdiv 4`);
  lines.push("");

  // Per-track (`\track`), each a separate staff.
  for (let t = 0; t < fretboards.length; t++) {
    const track = fretboards[t];
    const inst = instrumentAlphaTab(track.instrument);
    const tuning = tuningString(track.tuningId);
    if (tuning) {
      lines.push(`\\track "${escapeAlphaTex(track.name)}" { instrument "${inst}" \\tuning (${tuning}) }`);
    } else {
      lines.push(`\\track "${escapeAlphaTex(track.name)}" { instrument "${inst}" }`);
    }
  }

  lines.push("");

  // Note division (alphaTex beat unit). Each step is one unit of the current
  // division, so every step is duration `1` of that division.
  lines.push(`:${noteDivision}`);

  // Per-bar content. For each bar emit all columns × all strings; the alphaTab
  // beat counter places them at the correct beat positions.
  const barSteps = stepsPerBar(timeSignature, noteDivision);
  const numBars = Math.max(1, Math.ceil(columnCount / barSteps));
  for (let bar = 0; bar < numBars; bar++) {
    const barEnd = Math.min(bar * barSteps + barSteps, columnCount);
    const notes: string[] = [];
    for (let col = 0; col < barSteps && col < columnCount; col++) {
      for (let t = 0; t < fretboards.length; t++) {
        const track = fretboards[t];
        const strings = track.grid.length;
        for (let r = 0; r < strings; r++) {
          const cell = track.grid[r].cells[col] ?? "-";
          const fret = cell === "-" || cell === "" ? "r" : cell;
          notes.push(`${fret}.${r + 1}.1`);
        }
      }
    }
    lines.push(notes.join(" "));
    if (bar < numBars - 1) {
      lines.push("|");
    }
  }

  return { source: lines.join("\n"), summary: `${title} (${fretboards.length} track(s), ${numBars} bar(s), ${noteDivision}-th notes)` };
}
