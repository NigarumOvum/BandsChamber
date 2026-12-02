const PITCH_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

type AlphaTabAsciiSource = {
  title: string;
  tempo: number;
  tracks: readonly {
    name: string;
    staves: readonly {
      tuning: readonly number[];
      bars: readonly {
        voices: readonly {
          beats: readonly {
            notes: readonly {
              isStringed: boolean;
              isDead: boolean;
              string: number;
              fret: number;
            }[];
          }[];
        }[];
      }[];
    }[];
  }[];
};

function pitchName(midiNote: number | undefined, stringNumber: number): string {
  if (midiNote === undefined || !Number.isFinite(midiNote)) return `S${stringNumber}`;
  return PITCH_NAMES[((midiNote % 12) + 12) % 12];
}

export function alphaTabScoreToAscii(score: AlphaTabAsciiSource): string {
  const sections = score.tracks.map((track) => {
    const staves = track.staves.map((staff, staffIndex) => {
      const stringCount = staff.tuning.length;
      if (stringCount === 0) return `Staff ${staffIndex + 1}: no tablature strings`;

      const rows = Array.from({ length: stringCount }, (_, rowIndex) => {
        const stringNumber = stringCount - rowIndex;
        const label = pitchName(staff.tuning[rowIndex], stringNumber);
        const bars = staff.bars.map((bar) => {
          const beats = bar.voices.flatMap((voice) => voice.beats);
          const cells = beats.map((beat) => {
            const frets = beat.notes
              .filter((note) => note.isStringed && note.string === stringNumber)
              .map((note) => (note.isDead ? "x" : String(note.fret)));
            return frets.length > 0 ? frets.join("/") : "-";
          });
          return cells.join("-");
        });
        return `${label.padEnd(2, " ")} |${bars.join("|")}|`;
      });

      return [`${track.name}${track.staves.length > 1 ? ` · Staff ${staffIndex + 1}` : ""}`, ...rows].join("\n");
    });

    return staves.join("\n\n");
  });

  return [
    "Tab Preview · AlphaTab",
    score.title || "Untitled score",
    `Tempo: ${score.tempo} BPM`,
    "",
    ...sections,
    "",
  ].join("\n");
}
