export const DEFAULT_TAB_NOTES = `0.6 1.6 3.6 0.5 2.5 3.5 0.4 2.4 |
3.4 0.3 2.3 0.2 1.2 3.2 0.1 1.1 |
3.1`;

export const VISUAL_TAB_STEPS_PER_BAR = 16;

const VALID_DURATIONS = new Set([1, 2, 4, 8, 16, 32, 64, 128, 256]);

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

export function tabNotesToAlphaTex(notes: string, title: string): string {
  const bars = notes.split("|").map((bar) => bar.trim());
  if (bars.every((bar) => bar.length === 0)) {
    throw new Error("Enter at least one fret.string note, chord, or rest.");
  }

  const normalizedBars = bars
    .filter((bar) => bar.length > 0)
    .map((bar) =>
      (bar.match(/\([^)]*\)|[^\s]+/g) ?? []).map(normalizeBeatToken).join(" "),
    );

  const safeTitle = title.replace(/[\r\n"\\]/g, " ").trim() || "New Tab";
  const firstBarStartsWithDuration = /^:\d+(?:\s|$)/.test(normalizedBars[0] ?? "");
  const defaultDuration = firstBarStartsWithDuration ? "" : ":4 ";
  return `\\title "${safeTitle}"\n.\n${defaultDuration}${normalizedBars.join(" | ")}`;
}

export function visualTabGridToNotes(grid: ReadonlyArray<ReadonlyArray<string>>): string {
  if (
    grid.length !== 6 ||
    grid.some((row) => row.length === 0 || row.length !== grid[0]?.length)
  ) {
    throw new Error("Visual tab input must have six equally sized strings.");
  }

  const stepCount = grid[0]?.length ?? 0;
  const bars: string[] = [];

  for (let barStart = 0; barStart < stepCount; barStart += VISUAL_TAB_STEPS_PER_BAR) {
    const bar: string[] = [];
    const barEnd = Math.min(barStart + VISUAL_TAB_STEPS_PER_BAR, stepCount);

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
