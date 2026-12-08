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
              isTieDestination?: boolean;
              isHammerPullOrigin?: boolean;
              isHammerPullDestination?: boolean;
              isGhost?: boolean;
              isStaccato?: boolean;
              hasBend?: boolean;
              slideOutType?: number;
              vibrato?: number;
            }[];
            duration?: number;
            dots?: number;
            isRest?: boolean;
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

function durationLabel(duration: number | undefined, dots: number | undefined): string {
  const labels: Record<number, string> = {
    [-4]: "4w",
    [-2]: "2w",
    1: "w",
    2: "h",
    4: "q",
    8: "e",
    16: "s",
    32: "t",
    64: "x",
    128: "o",
    256: "d",
  };
  const label = duration === undefined ? "" : labels[duration] ?? "";
  return label ? `${label}${".".repeat(Math.min(Math.max(dots ?? 0, 0), 3))}` : "";
}

function noteToken(note: AlphaTabAsciiSource["tracks"][number]["staves"][number]["bars"][number]["voices"][number]["beats"][number]["notes"][number]): string {
  let token = note.isDead ? "x" : String(note.fret);
  if (note.isGhost) token = `(${token})`;
  if (note.isTieDestination) token += "~";
  if (note.isHammerPullOrigin) token += "h";
  if (note.isHammerPullDestination) token += "p";
  if (note.hasBend) token += "b";
  if (note.slideOutType) token += "/";
  if (note.vibrato) token += "v";
  if (note.isStaccato) token += ".";
  return token;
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
              .map(noteToken);
            const duration = durationLabel(beat.duration, beat.dots);
            if (frets.length > 0) return `${frets.join("/")}${duration ? `[${duration}]` : ""}`;
            if (beat.isRest) return `R${duration ? `[${duration}]` : ""}`;
            return "-";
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
