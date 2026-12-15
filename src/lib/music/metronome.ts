export const TIME_SIGNATURES = ["2/4", "3/4", "4/4", "5/4", "6/8", "7/8", "9/8", "12/8"] as const;

export type TimeSignature = (typeof TIME_SIGNATURES)[number];

export const MIN_METRONOME_BPM = 40;
export const MAX_METRONOME_BPM = 260;

export function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return 120;
  return Math.max(MIN_METRONOME_BPM, Math.min(MAX_METRONOME_BPM, Math.round(bpm)));
}

export function getBeatsPerBar(sig: TimeSignature): number {
  switch (sig) {
    case "2/4":
      return 2;
    case "3/4":
      return 3;
    case "4/4":
      return 4;
    case "5/4":
      return 5;
    case "6/8":
      return 6;
    case "7/8":
      return 7;
    case "9/8":
      return 9;
    case "12/8":
      return 12;
    default:
      return 4;
  }
}

export function isAccentBeat(beat: number, sig: TimeSignature): boolean {
  if (beat === 0) return true;
  if (sig === "5/4") return beat === 3;
  if (sig === "6/8") return beat === 3;
  if (sig === "7/8") return beat === 2 || beat === 4;
  if (sig === "9/8") return beat === 3 || beat === 6;
  if (sig === "12/8") return beat === 3 || beat === 6 || beat === 9;
  return false;
}

export function calculateTapTempoBpm(timestampsMs: number[]): number | null {
  if (timestampsMs.length < 2) return null;
  const intervals: number[] = [];
  for (let i = 1; i < timestampsMs.length; i += 1) {
    const delta = timestampsMs[i] - timestampsMs[i - 1];
    if (delta > 0) intervals.push(delta);
  }
  if (intervals.length === 0) return null;
  const average = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
  if (average <= 0) return null;
  return clampBpm(60000 / average);
}
