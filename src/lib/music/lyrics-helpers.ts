import { CHROMATIC } from "./notes";

/**
 * Counts syllables in a line of lyrics, ignoring bracketed chord markers [Am], [G], etc.
 */
export function countLineSyllables(line: string): number {
  // Remove bracketed chord tags e.g. [C], [Am7], [G/B]
  const clean = line.replace(/\[[^\]]*\]/g, "").trim().toLowerCase();
  if (!clean) return 0;

  // Match vowel sequences including common accented vowels
  const matches = clean.match(/[aeiouyáéíóúüäöëïÿ]+/g);
  return matches ? matches.length : 0;
}

const CHORD_REGEX = /\[([A-G][b#]?)([^/\]]*)(\/[A-G][b#]?)?\]/g;

function transposeNoteName(note: string, semitones: number): string {
  // Normalize flats to sharps for lookup
  const flatToSharp: Record<string, string> = {
    Db: "C#",
    Eb: "D#",
    Gb: "F#",
    Ab: "G#",
    Bb: "A#",
  };
  const normalized = flatToSharp[note] || note;
  const idx = CHROMATIC.indexOf(normalized as (typeof CHROMATIC)[number]);
  if (idx === -1) return note;

  const targetIdx = (idx + semitones + 120) % 12;
  return CHROMATIC[targetIdx];
}

/**
 * Transposes all bracketed chords in a lyrics text by the given number of semitones.
 * Preserves qualities, extensions, and slash bass notes.
 * e.g. "[C] Hello [Am7] [G/B]" transposed by +2 -> "[D] Hello [Bm7] [A/C#]"
 */
export function transposeLyricsChords(lyrics: string, semitones: number): string {
  if (semitones === 0) return lyrics;

  return lyrics.replace(CHORD_REGEX, (_match, root, quality, bass) => {
    const newRoot = transposeNoteName(root, semitones);
    let newBass = "";
    if (bass) {
      const bassNote = bass.slice(1); // remove leading slash '/'
      const transposedBass = transposeNoteName(bassNote, semitones);
      newBass = `/${transposedBass}`;
    }
    return `[${newRoot}${quality}${newBass}]`;
  });
}
