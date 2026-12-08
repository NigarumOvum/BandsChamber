export const DEFAULT_TAB_NOTES = `0.6 1.6 3.6 0.5 2.5 3.5 0.4 2.4 |
3.4 0.3 2.3 0.2 1.2 3.2 0.1 1.1 |
3.1`;

export const VISUAL_TAB_STEPS_PER_BAR = 16;

const VALID_DURATIONS = new Set([1, 2, 4, 8, 16, 32, 64, 128, 256]);

export type TabScoreSettings = {
  bpm?: number;
  timeSignature?: {
    numerator: number;
    denominator: 4 | 8;
  };
  barNames?: readonly string[];
};

export type VisualTabScoreTrack = {
  name: string;
  instrument: string;
  grid: ReadonlyArray<{ label: string; cells: readonly string[] }>;
  tuning?: readonly string[];
  percussionNotes?: readonly number[];
  muted?: boolean;
  solo?: boolean;
  volume?: number;
};

function validateFretString(note: string): string {
  const match = /^(\d{1,2})\.([1-6])$/.exec(note);
  const fret = match ? Number(match[1]) : Number.NaN;
  if (!match || fret > 36) {
    throw new Error(`Invalid note "${note}". Use fret.string, such as 0.6.`);
  }
  return note;
}

function normalizeBeatToken(token: string): string {
  if (/^:\d+$/.test(token)) {
    const duration = Number(token.slice(1));
    if (VALID_DURATIONS.has(duration)) return token;
    throw new Error(`Invalid duration "${token}". Use :1, :2, :4, :8, :16, :32, :64, :128, or :256.`);
  }

  if (/^r$/i.test(token)) return "r";

  const chord = /^\((.*)\)$/.exec(token);
  if (chord) {
    const notes = chord[1]!.trim().split(/\s+/).filter(Boolean).map(validateFretString);
    if (notes.length < 2) throw new Error(`Invalid chord "${token}". Include at least two fret.string notes.`);
    const strings = notes.map((note) => Number(note.split(".")[1]));
    if (new Set(strings).size !== strings.length) {
      throw new Error(`Invalid chord "${token}". A string can only appear once per chord.`);
    }
    return `(${notes.join(" ")})`;
  }

  return validateFretString(token);
}

export function tabNotesToAlphaTex(
  notes: string,
  title: string,
  settings: TabScoreSettings = {},
): string {
  const bars = notes.split("|").map((bar) => bar.trim());
  if (bars.every((bar) => bar.length === 0)) {
    throw new Error("Enter at least one fret.string note, chord, or rest.");
  }

  const normalizedBars = bars
    .filter((bar) => bar.length > 0)
    .map((bar, index) => {
      const content = (bar.match(/\([^)]*\)|[^\s]+/g) ?? []).map(normalizeBeatToken).join(" ");
      const safeBarName = settings.barNames?.[index]?.replace(/[\r\n"\\]/g, " ").trim();
      return safeBarName ? `\\section "${safeBarName}"\n${content}` : content;
    });

  const safeTitle = title.replace(/[\r\n"\\]/g, " ").trim() || "New Tab";
  const firstBarContent = (normalizedBars[0] ?? "").replace(/^\\section "[^"]*"\n/, "");
  const firstBarStartsWithDuration = /^:\d+(?:\s|$)/.test(firstBarContent);
  const defaultDuration = firstBarStartsWithDuration ? "" : ":4 ";
  const metadata = [`\\title "${safeTitle}"`];

  if (settings.bpm !== undefined) {
    if (!Number.isInteger(settings.bpm) || settings.bpm < 20 || settings.bpm > 300) {
      throw new Error("BPM must be an integer from 20 to 300.");
    }
    metadata.push(`\\tempo ${settings.bpm}`);
  }

  if (settings.timeSignature) {
    const { numerator, denominator } = settings.timeSignature;
    if (!Number.isInteger(numerator) || numerator < 1 || numerator > 12) {
      throw new Error("Time signature numerator must be an integer from 1 to 12.");
    }
    metadata.push(`\\ts (${numerator} ${denominator})`);
  }

  return `${metadata.join("\n")}\n.\n${defaultDuration}${normalizedBars.join(" | ")}`;
}

export function visualTabGridToNotes(
  grid: ReadonlyArray<ReadonlyArray<string>>,
  stepsPerBar = VISUAL_TAB_STEPS_PER_BAR,
): string {
  if (
    grid.length !== 6 ||
    grid.some((row) => row.length === 0 || row.length !== grid[0]?.length)
  ) {
    throw new Error("Visual tab input must have six equally sized strings.");
  }
  if (!Number.isInteger(stepsPerBar) || stepsPerBar < 1) {
    throw new Error("Steps per bar must be a positive integer.");
  }

  const stepCount = grid[0]?.length ?? 0;
  const bars: string[] = [];

  for (let barStart = 0; barStart < stepCount; barStart += stepsPerBar) {
    const bar: string[] = [];
    const barEnd = Math.min(barStart + stepsPerBar, stepCount);

    for (let step = barStart; step < barEnd; step += 1) {
      const chord = grid.flatMap((row, stringIndex) => {
        const fret = row[step] ?? "";
        if (fret === "") return [];
        if (!/^\d{1,2}$/.test(fret) || Number(fret) > 36) {
          throw new Error(`Invalid fret "${fret}". Use a fret from 0 to 36.`);
        }
        return [`${Number(fret)}.${stringIndex + 1}`];
      });

      const beat = chord.length > 1 ? `(${chord.join(" ")})` : chord[0] ?? "r";
      bar.push(`:16 ${beat}`);
    }

    bars.push(bar.join(" "));
  }

  return grid.some((row) => row.some((fret) => fret !== "")) ? bars.join(" | ") : "";
}

function visualTrackToNotes(
  grid: ReadonlyArray<{ label: string; cells: readonly string[] }>,
  stepsPerBar: number,
  percussionNotes?: readonly number[],
): string {
  if (
    grid.length === 0 ||
    grid.some((row) => row.cells.length === 0 || row.cells.length !== grid[0]?.cells.length)
  ) {
    throw new Error("Visual tab tracks must have equally sized rows.");
  }
  if (!Number.isInteger(stepsPerBar) || stepsPerBar < 1) {
    throw new Error("Steps per bar must be a positive integer.");
  }

  const stepCount = grid[0]?.cells.length ?? 0;
  const bars: string[] = [];
  for (let barStart = 0; barStart < stepCount; barStart += stepsPerBar) {
    const bar: string[] = [];
    const barEnd = Math.min(barStart + stepsPerBar, stepCount);
    for (let step = barStart; step < barEnd; step += 1) {
      const notes = grid.flatMap((row, rowIndex) => {
        const cell = row.cells[step] ?? "";
        if (cell === "" || cell === "-") return [];
        if (percussionNotes) {
          if (cell.toLowerCase() !== "x") {
            throw new Error(`Invalid percussion hit "${cell}". Use an active hit or leave it empty.`);
          }
          const articulation = percussionNotes[rowIndex];
          return articulation === undefined ? [] : [String(articulation)];
        }
        if (!/^\d{1,2}$/.test(cell) || Number(cell) > 36) {
          throw new Error(`Invalid fret "${cell}". Use a fret from 0 to 36.`);
        }
        return [`${Number(cell)}.${rowIndex + 1}`];
      });
      bar.push(`:16 ${notes.length > 1 ? `(${notes.join(" ")})` : notes[0] ?? "r"}`);
    }
    bars.push(bar.join(" "));
  }
  return bars.join(" | ");
}

function instrumentProgram(instrument: string): string {
  switch (instrument) {
    case "Nylon":
      return "24";
    case "Overdrive":
      return "29";
    case "Bass":
      return "33";
    case "Drums":
      return "percussion";
    default:
      return "25";
  }
}

export function visualTabTracksToAlphaTex(
  tracks: readonly VisualTabScoreTrack[],
  title: string,
  settings: TabScoreSettings = {},
): string {
  if (tracks.length === 0) throw new Error("Add at least one instrument track.");
  const stepsPerBar =
    settings.timeSignature
      ? settings.timeSignature.numerator * (16 / settings.timeSignature.denominator)
      : VISUAL_TAB_STEPS_PER_BAR;
  if (!Number.isInteger(stepsPerBar) || stepsPerBar < 1) {
    throw new Error("Unsupported visual tab time signature.");
  }

  const safeTitle = title.replace(/[\r\n"\\]/g, " ").trim() || "New Tab";
  const metadata = [`\\title "${safeTitle}"`];
  if (settings.bpm !== undefined) {
    if (!Number.isInteger(settings.bpm) || settings.bpm < 20 || settings.bpm > 300) {
      throw new Error("BPM must be an integer from 20 to 300.");
    }
    metadata.push(`\\tempo ${settings.bpm}`);
  }
  if (settings.timeSignature) {
    metadata.push(`\\ts (${settings.timeSignature.numerator} ${settings.timeSignature.denominator})`);
  }

  const renderedTracks = tracks.map((track) => {
    const notes = visualTrackToNotes(track.grid, stepsPerBar, track.percussionNotes);
    const safeName = track.name.replace(/[\r\n"\\]/g, " ").trim() || track.instrument;
    const properties = [
      `instrument ${instrumentProgram(track.instrument)}`,
      `volume ${typeof track.volume === "number" ? track.volume : 1}`,
      ...(track.muted ? ["mute"] : []),
      ...(track.solo ? ["solo"] : []),
    ];
    const trackHeader = `\\track "${safeName}" { ${properties.join(" ")} }`;
    const staff = track.percussionNotes
      ? "\\staff { score }\n\\articulation defaults"
      : `\\staff { tabs score }\n\\tuning ${track.tuning?.join(" ") ?? "E2 A2 D3 G3 B3 E4"}`;
    const bars = notes.split(" | ").map((bar, index) => {
      const safeBarName = settings.barNames?.[index]?.replace(/[\r\n"\\]/g, " ").trim();
      return safeBarName ? `\\section "${safeBarName}"\n${bar}` : bar;
    });
    return `${trackHeader}\n${staff}\n.\n${bars.join(" | ")}`;
  });

  return `${metadata.join("\n")}\n${renderedTracks.join("\n")}`;
}

export function tabTitleToAlphaTexFileName(title: string): string {
  const safeTitle = title
    .normalize("NFKC")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .slice(0, 200);
  return `${safeTitle || "tab"}.atex`;
}
