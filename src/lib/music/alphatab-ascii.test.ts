import { describe, expect, it } from "vitest";

import { alphaTabScoreToAscii } from "@/lib/music/alphatab-ascii";

describe("AlphaTab ASCII preview", () => {
  it("renders track strings, frets, rests, and bar boundaries", () => {
    const score = {
      title: "Practice",
      tempo: 100,
      tracks: [
        {
          name: "Guitar",
          staves: [
            {
              tuning: [64, 59],
              bars: [
                {
                  voices: [
                    {
                      beats: [
                        { notes: [{ isStringed: true, isDead: false, string: 2, fret: 3 }] },
                        { notes: [] },
                        { notes: [{ isStringed: true, isDead: false, string: 1, fret: 0 }] },
                      ],
                    },
                  ],
                },
                {
                  voices: [
                    {
                      beats: [
                        {
                          notes: [
                            { isStringed: true, isDead: false, string: 2, fret: 4 },
                            { isStringed: true, isDead: true, string: 1, fret: 0 },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    expect(alphaTabScoreToAscii(score)).toBe(
      [
        "Tab Preview · AlphaTab",
        "Practice",
        "Tempo: 100 BPM",
        "",
        "Guitar",
        "E  |3----|4|",
        "B  |----0|x|",
        "",
      ].join("\n"),
    );
  });

  it("includes durations and note articulations when the score model provides them", () => {
    const score = {
      title: "Rhythm",
      tempo: 90,
      tracks: [{
        name: "Guitar",
        staves: [{
          tuning: [64, 59],
          bars: [{
            voices: [{
              beats: [
                { duration: 4, notes: [{ isStringed: true, isDead: false, string: 2, fret: 3 }] },
                { duration: 8, isRest: true, notes: [] },
                {
                  duration: 2,
                  dots: 1,
                  notes: [{
                    isStringed: true,
                    isDead: false,
                    string: 2,
                    fret: 5,
                    isTieDestination: true,
                    isGhost: true,
                  }],
                },
              ],
            }],
          }],
        }],
      }],
    };

    expect(alphaTabScoreToAscii(score)).toContain("E  |3[q]-R[e]-(5)~[h.]|");
    expect(alphaTabScoreToAscii(score)).toContain("B  |--R[e]--|");
  });
});
