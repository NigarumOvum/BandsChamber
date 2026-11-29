import { CHROMATIC } from "./notes";

export interface ProgressionChordItem {
  root: string;
  quality: string;
}

// Standard 6-string guitar chord voicings: [e, B, G, D, A, E] (high e to low E)
// Numbers are fret indices; -1 represents muted string
const COMMON_GUITAR_VOICINGS: Record<string, number[]> = {
  // Major triads
  "C:Maj": [0, 1, 0, 2, 3, -1],
  "C#:Maj": [4, 6, 6, 6, 4, -1],
  "D:Maj": [2, 3, 2, 0, -1, -1],
  "D#:Maj": [3, 4, 3, 1, -1, -1],
  "E:Maj": [0, 0, 1, 2, 2, 0],
  "F:Maj": [1, 1, 2, 3, 3, 1],
  "F#:Maj": [2, 2, 3, 4, 4, 2],
  "G:Maj": [3, 0, 0, 0, 2, 3],
  "G#:Maj": [4, 4, 5, 6, 6, 4],
  "A:Maj": [0, 2, 2, 2, 0, -1],
  "A#:Maj": [1, 3, 3, 3, 1, -1],
  "B:Maj": [2, 4, 4, 4, 2, -1],

  // Minor triads
  "C:min": [3, 4, 5, 5, 3, -1],
  "C#:min": [4, 5, 6, 6, 4, -1],
  "D:min": [1, 3, 2, 0, -1, -1],
  "D#:min": [2, 4, 3, 1, -1, -1],
  "E:min": [0, 0, 0, 2, 2, 0],
  "F:min": [1, 1, 1, 3, 3, 1],
  "F#:min": [2, 2, 2, 4, 4, 2],
  "G:min": [3, 3, 3, 5, 5, 3],
  "G#:min": [4, 4, 4, 6, 6, 4],
  "A:min": [0, 1, 2, 2, 0, -1],
  "A#:min": [1, 2, 3, 3, 1, -1],
  "B:min": [2, 3, 4, 4, 2, -1],

  // Dominant 7th
  "C:7": [0, 1, 3, 2, 3, -1],
  "D:7": [2, 1, 2, 0, -1, -1],
  "E:7": [0, 0, 1, 0, 2, 0],
  "G:7": [1, 0, 0, 0, 2, 3],
  "A:7": [0, 2, 0, 2, 0, -1],
  "B:7": [2, 0, 2, 1, 2, -1],

  // Major 7th
  "C:maj7": [0, 0, 0, 2, 3, -1],
  "D:maj7": [2, 2, 2, 0, -1, -1],
  "F:maj7": [0, 1, 2, 3, -1, -1],
  "G:maj7": [2, 0, 0, 0, 2, 3],
  "A:maj7": [0, 2, 1, 2, 0, -1],

  // Minor 7th
  "D:min7": [1, 1, 2, 0, -1, -1],
  "E:min7": [0, 0, 0, 0, 2, 0],
  "A:min7": [0, 1, 0, 2, 0, -1],
  "B:min7": [2, 3, 2, 4, 2, -1],
};

const STANDARD_STRING_LABELS = ["e", "B", "G", "D", "A", "E"];

/**
 * Resolves finger frets for any root + quality on standard guitar tuning.
 * Returns array of 6 frets [-1 for mute, 0+ for fret number], ordered [e, B, G, D, A, E].
 */
export function getGuitarChordFingering(root: string, quality: string): number[] {
  const normalizedKey = `${root}:${quality}`;
  if (COMMON_GUITAR_VOICINGS[normalizedKey]) {
    return COMMON_GUITAR_VOICINGS[normalizedKey];
  }

  // Fallback: Barre chord from root on string 5 (A string) or string 6 (E string)
  const rootIndex = CHROMATIC.indexOf(root as (typeof CHROMATIC)[number]);
  if (rootIndex === -1) return [0, 0, 0, 0, 0, 0];

  const isMinor = quality.toLowerCase().startsWith("min") || quality === "dim";

  // E-form barre chord (fret = distance from E)
  // Low E is rootIndex 4 (E)
  const fretOnE = (rootIndex - 4 + 12) % 12;
  if (fretOnE <= 7) {
    return isMinor
      ? [fretOnE, fretOnE, fretOnE, fretOnE + 2, fretOnE + 2, fretOnE]
      : [fretOnE, fretOnE, fretOnE + 1, fretOnE + 2, fretOnE + 2, fretOnE];
  }

  // A-form barre chord (fret = distance from A)
  // A is rootIndex 9 (A)
  const fretOnA = (rootIndex - 9 + 12) % 12;
  return isMinor
    ? [fretOnA, fretOnA + 1, fretOnA + 2, fretOnA + 2, fretOnA, -1]
    : [fretOnA, fretOnA + 2, fretOnA + 2, fretOnA + 2, fretOnA, -1];
}

/**
 * Converts a progression chord list into tab grid rows (16 columns default).
 * Places chords rhythmically spaced across the grid.
 */
export function progressionToTabGrid(
  chords: ProgressionChordItem[],
  columnCount = 16,
): Array<{ label: string; cells: string[] }> {
  // Initialize 6 rows with empty dashes "-"
  const grid = STANDARD_STRING_LABELS.map((label) => ({
    label,
    cells: Array.from({ length: columnCount }, () => "-"),
  }));

  if (chords.length === 0) return grid;

  const chordSpacing = Math.max(1, Math.floor(columnCount / chords.length));

  chords.forEach((chord, chordIdx) => {
    const col = chordIdx * chordSpacing;
    if (col >= columnCount) return;

    const fingering = getGuitarChordFingering(chord.root, chord.quality);
    fingering.forEach((fret, stringIdx) => {
      if (stringIdx < grid.length && fret >= 0) {
        grid[stringIdx].cells[col] = String(fret);
      }
    });
  });

  return grid;
}
