import { importer, Settings } from "@coderline/alphatab";
import { describe, expect, it } from "vitest";

import { exportAlphaTabScoreToMusicXML } from "@/lib/music/musicxml-export";
import { tabNotesToAlphaTex } from "@/lib/music/tab-notes";

describe("AlphaTab MusicXML export", () => {
  it("exports score metadata, separate staves, measure rhythm, ties, and tablature details", () => {
    const xml = exportAlphaTabScoreToMusicXML({
      title: "Song & Score",
      artist: "Artist",
      music: "Composer",
      tempo: 96,
      masterBars: [{
        timeSignatureNumerator: 4,
        timeSignatureDenominator: 4,
        keySignature: 2,
        calculateDuration: () => 3840,
      }],
      tracks: [{
        name: "Guitar <1>",
        staves: [
          {
            bars: [{
              voices: [{
                index: 0,
                beats: [{
                  duration: 4,
                  dots: 0,
                  isRest: false,
                  tupletNumerator: 0,
                  tupletDenominator: 0,
                  notes: [{
                    realValue: 64,
                    isStringed: true,
                    string: 1,
                    fret: 7,
                    isDead: false,
                    isTieOrigin: true,
                    isTieDestination: false,
                    isStaccato: false,
                    isGhost: false,
                  }],
                }],
              }],
            }],
          },
          { bars: [{ voices: [] }] },
        ],
      }],
    });

    expect(xml).toContain("<work-title>Song &amp; Score</work-title>");
    expect(xml).toContain("<part-name>Guitar &lt;1&gt; - Staff 1</part-name>");
    expect(xml).toContain("<part-name>Guitar &lt;1&gt; - Staff 2</part-name>");
    expect(xml).toContain("<sound tempo=\"96\"/>");
    expect(xml).toContain("<duration>3840</duration>");
    expect(xml).toContain("<tie type=\"start\"/>");
    expect(xml).toContain("<tied type=\"start\"/>");
    expect(xml).toContain("<string>1</string><fret>7</fret>");
  });

  it("exports an imported AlphaTab score model with every bar and chord tone", () => {
    const parser = new importer.AlphaTexImporter();
    parser.initFromString(
      tabNotesToAlphaTex("(0.6 2.5) r | :8 3.4", "Imported"),
      new Settings(),
    );
    const score = parser.readScore();
    const xml = exportAlphaTabScoreToMusicXML(score);

    expect(xml).toContain("<work-title>Imported</work-title>");
    expect(xml).toContain("<measure number=\"1\">");
    expect(xml).toContain("<measure number=\"2\">");
    expect(xml).toContain("<chord/>");
    expect(xml).toContain("<rest/>");
    expect(xml).toContain("<string>1</string><fret>0</fret>");
  });
});
