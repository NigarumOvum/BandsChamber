export type TabGridRow = {
  label: string;
  cells: string[];
};

export type TimeSignature = {
  numerator: number;
  denominator: 4 | 8;
};

export const NOTE_DIVISIONS = [8, 16, 32] as const;
export type NoteDivision = (typeof NOTE_DIVISIONS)[number];

export type TabInstrumentType = "Steel" | "Nylon" | "Bass" | "Overdrive" | "Drums";

export type TabFretboardTrack = {
  id: string;
  name: string;
  instrument: TabInstrumentType;
  tuningId: string;
  tuningName: string;
  grid: TabGridRow[];
};

export function stepsPerBar(timeSignature: TimeSignature, noteDivision: NoteDivision): number {
  return (timeSignature.numerator * noteDivision) / timeSignature.denominator;
}

export function stepsPerBeat(timeSignature: TimeSignature, noteDivision: NoteDivision): number {
  const unitsPerBeat = timeSignature.denominator === 8 && timeSignature.numerator % 3 === 0 ? 3 : 1;
  return (noteDivision / timeSignature.denominator) * unitsPerBeat;
}

export function secondsPerStep(bpm: number, noteDivision: NoteDivision): number {
  return (60 / bpm) * (4 / noteDivision);
}

export function reconcileTabGridRows(
  current: readonly TabGridRow[],
  stringLabels: readonly string[],
  columnCount: number,
): TabGridRow[] {
  const columns = Math.max(1, columnCount);

  return stringLabels.map((label, index) => {
    const cells = current[index]?.cells.slice(0, columns) ?? [];
    while (cells.length < columns) cells.push("-");
    return { label, cells };
  });
}

export function gridToAscii(
  grid: readonly TabGridRow[],
  instrument: string,
  bpm: number,
  tuningName: string,
  timeSignature: TimeSignature,
  noteDivision: NoteDivision,
  noteLength: number,
  fretboardName?: string,
): string {
  const barSteps = stepsPerBar(timeSignature, noteDivision);
  const lines = grid.map((row) => {
    const chunks: string[] = [];
    for (let i = 0; i < row.cells.length; i += barSteps) {
      chunks.push(
        row.cells.slice(i, i + barSteps).map((cell) => (cell === "-" || cell === "" ? "-" : cell)).join("-"),
      );
    }
    return `${row.label.padEnd(2, " ")} |${chunks.join("|")}|`;
  });

  const headerTitle = fretboardName
    ? `Tab Studio Export · ${fretboardName} (${instrument})`
    : `Tab Studio Export (${instrument})`;

  return [
    headerTitle,
    `Tuning: ${tuningName}`,
    `Tempo: ${bpm} BPM`,
    `Time signature: ${timeSignature.numerator}/${timeSignature.denominator}`,
    `Grid: 1/${noteDivision} notes · Note length: ${noteLength}%`,
    "",
    ...lines,
    "",
  ].join("\n");
}

export function multiFretboardToAscii(
  fretboards: readonly TabFretboardTrack[],
  bpm: number,
  timeSignature: TimeSignature,
  noteDivision: NoteDivision,
  noteLength: number,
): string {
  if (fretboards.length === 0) return "";
  if (fretboards.length === 1) {
    const fb = fretboards[0];
    return gridToAscii(
      fb.grid,
      fb.instrument,
      bpm,
      fb.tuningName,
      timeSignature,
      noteDivision,
      noteLength,
      fb.name,
    );
  }

  return fretboards
    .map((fb) =>
      gridToAscii(
        fb.grid,
        fb.instrument,
        bpm,
        fb.tuningName,
        timeSignature,
        noteDivision,
        noteLength,
        fb.name,
      ),
    )
    .join("\n");
}
