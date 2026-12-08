import { describe, expect, it } from "vitest";

import {
  getDrumGridProps,
  getDrumStepProps,
  getGridPositionAfterArrowKey,
  getTimelineProps,
} from "@/lib/music/aria-roles";

describe("music widget accessibility helpers", () => {
  it("uses a single roving tab stop for drum steps", () => {
    expect(getDrumStepProps("Kick, step 1", true, true)).toMatchObject({
      "aria-label": "Kick, step 1",
      "aria-pressed": true,
      tabIndex: 0,
    });
    expect(getDrumStepProps("Kick, step 2", false, false).tabIndex).toBe(-1);
    expect(getDrumGridProps("Drum sequencer")["aria-label"]).toBe("Drum sequencer");
  });

  it("moves focus by arrow keys and clamps it at grid edges", () => {
    expect(getGridPositionAfterArrowKey({ row: 0, column: 0 }, "ArrowRight", 3, 16))
      .toEqual({ row: 0, column: 1 });
    expect(getGridPositionAfterArrowKey({ row: 0, column: 0 }, "ArrowUp", 3, 16))
      .toEqual({ row: 0, column: 0 });
    expect(getGridPositionAfterArrowKey({ row: 2, column: 15 }, "ArrowDown", 3, 16))
      .toEqual({ row: 2, column: 15 });
    expect(getGridPositionAfterArrowKey({ row: 1, column: 1 }, "Enter", 3, 16))
      .toBeNull();
  });

  it("does not live-announce every timeline playhead update", () => {
    const props = getTimelineProps("Playback position at beat 2");
    expect(props).toMatchObject({
      role: "group",
      "aria-label": "Playback position at beat 2",
    });
    expect(props).not.toHaveProperty("aria-live");
  });
});
