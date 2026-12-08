import { LayoutMode, ScrollMode } from "@coderline/alphatab";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_ALPHATAB_SCORE_PREFERENCES,
  alphaTabScorePreferencesKey,
  sanitizeAlphaTabScorePreferences,
} from "@/lib/music/alphatab-score-preferences";

describe("AlphaTab score preferences", () => {
  it("uses safe defaults for missing or malformed saved settings", () => {
    expect(sanitizeAlphaTabScorePreferences(null)).toEqual(DEFAULT_ALPHATAB_SCORE_PREFERENCES);
    expect(sanitizeAlphaTabScorePreferences({
      layoutMode: 999,
      scale: Number.NaN,
      trackMixes: [{ name: "Guitar", volume: 9, pan: -1, transpose: 80 }],
      syncPoints: [{ barIndex: -1, millisecondOffset: -1 }],
    })).toMatchObject({
      layoutMode: LayoutMode.Page,
      scale: 1,
      scrollMode: ScrollMode.OffScreen,
      trackMixes: [{ name: "Guitar", volume: 3, pan: 0, transpose: 12 }],
      syncPoints: [],
    });
  });

  it("keys settings by user and score bytes", () => {
    expect(alphaTabScorePreferencesKey("user-a", "song.gp5", new Uint8Array([1, 2])))
      .not.toBe(alphaTabScorePreferencesKey("user-b", "song.gp5", new Uint8Array([1, 2])));
    expect(alphaTabScorePreferencesKey("user-a", "song.gp5", new Uint8Array([1, 2])))
      .not.toBe(alphaTabScorePreferencesKey("user-a", "song.gp5", new Uint8Array([1, 3])));
  });

  it("preserves explicit track visibility and validated score/media sync anchors", () => {
    expect(sanitizeAlphaTabScorePreferences({
      visibilityConfigured: true,
      visibleTrackNames: ["Guitar"],
      syncPoints: [
        { barIndex: 2, millisecondOffset: 5000, scoreMillisecondOffset: 4200 },
        { barIndex: -1, millisecondOffset: 1000 },
      ],
    })).toMatchObject({
      visibilityConfigured: true,
      visibleTrackNames: ["Guitar"],
      syncPoints: [{ barIndex: 2, millisecondOffset: 5000, scoreMillisecondOffset: 4200 }],
    });
  });
});
