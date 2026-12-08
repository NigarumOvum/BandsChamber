import { LayoutMode, ScrollMode } from "@coderline/alphatab";

export type AlphaTabTrackPreference = {
  trackIndex: number;
  name: string;
  muted: boolean;
  solo: boolean;
  volume: number;
  pan: number;
  transpose: number;
};

export type AlphaTabSyncPointPreference = {
  barIndex: number;
  millisecondOffset: number;
  scoreMillisecondOffset?: number;
};

export type AlphaTabScorePreferences = {
  version: 1;
  trackMixes: AlphaTabTrackPreference[];
  visibleTrackNames: string[];
  visibilityConfigured: boolean;
  layoutMode: LayoutMode;
  tabs: boolean;
  standard: boolean;
  slash: boolean;
  numbered: boolean;
  scale: number;
  spacingRatio: number;
  stretchForce: number;
  lastSystemFillThreshold: number;
  masterVolume: number;
  playbackSpeed: number;
  metronome: boolean;
  countIn: boolean;
  tripletFeel: boolean;
  isLooping: boolean;
  startBar: number;
  endBar: number;
  scrollMode: ScrollMode;
  hideDynamics: boolean;
  showChordDiagrams: boolean;
  mediaOffset: number;
  syncPoints: AlphaTabSyncPointPreference[];
};

export const DEFAULT_ALPHATAB_SCORE_PREFERENCES: AlphaTabScorePreferences = {
  version: 1,
  trackMixes: [],
  visibleTrackNames: [],
  visibilityConfigured: false,
  layoutMode: LayoutMode.Page,
  tabs: true,
  standard: true,
  slash: false,
  numbered: false,
  scale: 1,
  spacingRatio: Math.SQRT2,
  stretchForce: 1,
  lastSystemFillThreshold: 1,
  masterVolume: 1,
  playbackSpeed: 1,
  metronome: false,
  countIn: false,
  tripletFeel: true,
  isLooping: false,
  startBar: 1,
  endBar: 1,
  scrollMode: ScrollMode.OffScreen,
  hideDynamics: false,
  showChordDiagrams: true,
  mediaOffset: 0,
  syncPoints: [],
};

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function isLayoutMode(value: unknown): value is LayoutMode {
  return value === LayoutMode.Page || value === LayoutMode.Horizontal || value === LayoutMode.Parchment;
}

function isScrollMode(value: unknown): value is ScrollMode {
  return value === ScrollMode.Off ||
    value === ScrollMode.Continuous ||
    value === ScrollMode.OffScreen ||
    value === ScrollMode.Smooth;
}

export function sanitizeAlphaTabScorePreferences(value: unknown): AlphaTabScorePreferences {
  if (!value || typeof value !== "object") return DEFAULT_ALPHATAB_SCORE_PREFERENCES;
  const candidate = value as Partial<AlphaTabScorePreferences>;
  const trackMixes = Array.isArray(candidate.trackMixes)
    ? candidate.trackMixes.flatMap((item) => {
        if (!item || typeof item !== "object" || typeof item.name !== "string") return [];
        return [{
          trackIndex: Math.max(0, Math.floor(boundedNumber(item.trackIndex, 0, 0, 127))),
          name: item.name.slice(0, 120),
          muted: item.muted === true,
          solo: item.solo === true,
          volume: boundedNumber(item.volume, 1, 0, 3),
          pan: boundedNumber(item.pan, 8, 0, 16),
          transpose: boundedNumber(item.transpose, 0, -12, 12),
        }];
      }).slice(0, 128)
    : [];
  const visibleTrackNames = Array.isArray(candidate.visibleTrackNames)
    ? candidate.visibleTrackNames
        .filter((name): name is string => typeof name === "string")
        .map((name) => name.slice(0, 120))
        .slice(0, 128)
    : [];
  const syncPoints = Array.isArray(candidate.syncPoints)
    ? candidate.syncPoints.flatMap((point) => {
        if (
          !point ||
          typeof point !== "object" ||
          !Number.isInteger(point.barIndex) ||
          point.barIndex < 0 ||
          typeof point.millisecondOffset !== "number" ||
          !Number.isFinite(point.millisecondOffset) ||
          point.millisecondOffset < 0
        ) return [];
        return [{
          barIndex: point.barIndex,
          millisecondOffset: Math.min(point.millisecondOffset, 86_400_000),
          ...(typeof point.scoreMillisecondOffset === "number" && Number.isFinite(point.scoreMillisecondOffset)
            ? { scoreMillisecondOffset: Math.min(Math.max(point.scoreMillisecondOffset, 0), 86_400_000) }
            : {}),
        }];
      }).slice(0, 4096)
    : [];

  return {
    version: 1,
    trackMixes,
    visibleTrackNames,
    visibilityConfigured: candidate.visibilityConfigured === true,
    layoutMode: isLayoutMode(candidate.layoutMode) ? candidate.layoutMode : LayoutMode.Page,
    tabs: candidate.tabs !== false,
    standard: candidate.standard !== false,
    slash: candidate.slash === true,
    numbered: candidate.numbered === true,
    scale: boundedNumber(candidate.scale, 1, 0.6, 2),
    spacingRatio: boundedNumber(candidate.spacingRatio, Math.SQRT2, 1.2, 2),
    stretchForce: boundedNumber(candidate.stretchForce, 1, 0.1, 2),
    lastSystemFillThreshold: boundedNumber(candidate.lastSystemFillThreshold, 1, 0, 1),
    masterVolume: boundedNumber(candidate.masterVolume, 1, 0, 3),
    playbackSpeed: boundedNumber(candidate.playbackSpeed, 1, 0.5, 1.5),
    metronome: candidate.metronome === true,
    countIn: candidate.countIn === true,
    tripletFeel: candidate.tripletFeel !== false,
    isLooping: candidate.isLooping === true,
    startBar: Math.max(1, Math.floor(boundedNumber(candidate.startBar, 1, 1, 100_000))),
    endBar: Math.max(1, Math.floor(boundedNumber(candidate.endBar, 1, 1, 100_000))),
    scrollMode: isScrollMode(candidate.scrollMode) ? candidate.scrollMode : ScrollMode.OffScreen,
    hideDynamics: candidate.hideDynamics === true,
    showChordDiagrams: candidate.showChordDiagrams !== false,
    mediaOffset: boundedNumber(candidate.mediaOffset, 0, -60, 60),
    syncPoints,
  };
}

export function alphaTabScorePreferencesKey(userId: string, fileName: string, bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
  return `mt:${userId}:alphatab_score:${safeName}:${(hash >>> 0).toString(36)}`;
}
