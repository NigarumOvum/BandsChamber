// ── MusicXML Export ──────────────────────────────────────────────────────────

/**
 * Export progressions, tabs, and MIDI arrangements as MusicXML
 * for import into notation software (MuseScore, Sibelius, Finale).
 */

export interface MusicXMLNote {
  pitch: number; // MIDI note number
  start: number; // start time in beats
  duration: number; // duration in beats
  voice?: number;
  type?: "whole" | "half" | "quarter" | "eighth" | "sixteenth";
}

export interface MusicXMLChord {
  root: number; // MIDI note number
  quality: string;
  start: number; // start time in beats
  duration: number; // duration in beats
}

export interface AlphaTabMusicXmlNote {
  realValue: number;
  isStringed: boolean;
  string: number;
  fret: number;
  isDead: boolean;
  isTieOrigin: boolean;
  isTieDestination: boolean;
  isStaccato: boolean;
  isGhost: boolean;
}

export interface AlphaTabMusicXmlBeat {
  notes: readonly AlphaTabMusicXmlNote[];
  duration: number;
  dots: number;
  isRest: boolean;
  tupletNumerator: number;
  tupletDenominator: number;
}

export interface AlphaTabMusicXmlVoice {
  index: number;
  beats: readonly AlphaTabMusicXmlBeat[];
}

export interface AlphaTabMusicXmlBar {
  clef?: number;
  voices: readonly AlphaTabMusicXmlVoice[];
}

export interface AlphaTabMusicXmlStaff {
  bars: readonly AlphaTabMusicXmlBar[];
}

export interface AlphaTabMusicXmlTrack {
  name: string;
  staves: readonly AlphaTabMusicXmlStaff[];
}

export interface AlphaTabMusicXmlMasterBar {
  timeSignatureNumerator: number;
  timeSignatureDenominator: number;
  keySignature: number;
  calculateDuration(): number;
  isRepeatStart?: boolean;
  isRepeatEnd?: boolean;
  repeatCount?: number;
  tempoAutomations?: readonly { type: number; value: number; ratioPosition: number }[];
}

export interface AlphaTabMusicXmlScore {
  title: string;
  artist: string;
  music: string;
  tempo: number;
  masterBars: readonly AlphaTabMusicXmlMasterBar[];
  tracks: readonly AlphaTabMusicXmlTrack[];
}

const MUSICXML_DIVISIONS = 3840;

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (character) => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    "'": "&apos;",
    "\"": "&quot;",
  })[character]!);
}

function durationName(duration: number): string {
  const names: Record<number, string> = {
    [-4]: "long",
    [-2]: "breve",
    1: "whole",
    2: "half",
    4: "quarter",
    8: "eighth",
    16: "16th",
    32: "32nd",
    64: "64th",
    128: "128th",
    256: "256th",
  };
  return names[duration] ?? "quarter";
}

function beatDurationInDivisions(beat: AlphaTabMusicXmlBeat): number {
  const baseDuration = Math.abs(beat.duration);
  const quarterLength = beat.duration < 0
    ? baseDuration * 4
    : 4 / Math.max(baseDuration, 1);
  const dottedMultiplier = Array.from({ length: Math.min(Math.max(beat.dots, 0), 3) })
    .reduce<number>((sum, _, index) => sum + 1 / 2 ** (index + 1), 1);
  const tupletMultiplier = beat.tupletNumerator > 0 && beat.tupletDenominator > 0
    ? beat.tupletDenominator / beat.tupletNumerator
    : 1;
  return Math.max(1, Math.round(MUSICXML_DIVISIONS * quarterLength * dottedMultiplier * tupletMultiplier));
}

function pitchXml(midiNote: number): string {
  const pitchClasses = [
    { step: "C", alter: 0 },
    { step: "C", alter: 1 },
    { step: "D", alter: 0 },
    { step: "D", alter: 1 },
    { step: "E", alter: 0 },
    { step: "F", alter: 0 },
    { step: "F", alter: 1 },
    { step: "G", alter: 0 },
    { step: "G", alter: 1 },
    { step: "A", alter: 0 },
    { step: "A", alter: 1 },
    { step: "B", alter: 0 },
  ];
  const pitch = pitchClasses[((midiNote % 12) + 12) % 12]!;
  return `<pitch><step>${pitch.step}</step>${pitch.alter ? `<alter>${pitch.alter}</alter>` : ""}<octave>${Math.floor(midiNote / 12) - 1}</octave></pitch>`;
}

function noteXml(
  note: AlphaTabMusicXmlNote | null,
  beat: AlphaTabMusicXmlBeat,
  voice: number,
  chord: boolean,
): string {
  const duration = beatDurationInDivisions(beat);
  const contents = note
    ? `${chord ? "<chord/>" : ""}${note.isDead ? "<unpitched><display-step>C</display-step><display-octave>4</display-octave></unpitched>" : pitchXml(note.realValue)}`
    : "<rest/>";
  const ties = note
    ? `${note.isTieOrigin ? '<tie type="start"/>' : ""}${note.isTieDestination ? '<tie type="stop"/>' : ""}`
    : "";
  const technical = note?.isStringed
    ? `<technical><string>${note.string}</string><fret>${note.fret}</fret></technical>`
    : "";
  const articulations = note && (note.isStaccato || note.isGhost)
    ? `<articulations>${note.isStaccato ? "<staccato/>" : ""}${note.isGhost ? "<other-articulation>ghost</other-articulation>" : ""}</articulations>`
    : "";
  const tuplet = beat.tupletNumerator > 0 && beat.tupletDenominator > 0
    ? `<time-modification><actual-notes>${beat.tupletNumerator}</actual-notes><normal-notes>${beat.tupletDenominator}</normal-notes></time-modification>`
    : "";
  const tieNotations = ties.replaceAll("<tie ", "<tied ").replaceAll("</tie>", "</tied>");
  return `<note>${contents}<duration>${duration}</duration>${ties}<voice>${voice}</voice><type>${durationName(beat.duration)}</type>${"<dot/>".repeat(Math.min(Math.max(beat.dots, 0), 3))}${tuplet}${tieNotations || technical || articulations ? `<notations>${tieNotations}${technical}${articulations}</notations>` : ""}</note>`;
}

function clefXml(clef: number | undefined): string {
  switch (clef) {
    case 0:
      return "<sign>percussion</sign><line>2</line>";
    case 1:
      return "<sign>C</sign><line>3</line>";
    case 2:
      return "<sign>C</sign><line>4</line>";
    case 3:
      return "<sign>F</sign><line>4</line>";
    default:
      return "<sign>G</sign><line>2</line>";
  }
}

function staffPartXml(
  score: AlphaTabMusicXmlScore,
  track: AlphaTabMusicXmlTrack,
  staff: AlphaTabMusicXmlStaff,
  partId: string,
  staffNumber: number,
): string {
  const measures = score.masterBars.map((masterBar, barIndex) => {
    const bar = staff.bars[barIndex];
    if (!bar) return `<measure number="${barIndex + 1}"/>`;
    const previousMasterBar = score.masterBars[barIndex - 1];
    const previousBar = staff.bars[barIndex - 1];
    const attributeContent = [
      barIndex === 0 ? `<divisions>${MUSICXML_DIVISIONS}</divisions>` : "",
      !previousMasterBar || previousMasterBar.keySignature !== masterBar.keySignature
        ? `<key><fifths>${masterBar.keySignature}</fifths></key>`
        : "",
      !previousMasterBar ||
      previousMasterBar.timeSignatureNumerator !== masterBar.timeSignatureNumerator ||
      previousMasterBar.timeSignatureDenominator !== masterBar.timeSignatureDenominator
        ? `<time><beats>${masterBar.timeSignatureNumerator}</beats><beat-type>${masterBar.timeSignatureDenominator}</beat-type></time>`
        : "",
      barIndex === 0 || previousBar?.clef !== bar.clef
        ? `<clef>${clefXml(bar.clef)}</clef>`
        : "",
    ].join("");
    const attributes = attributeContent ? `<attributes>${attributeContent}</attributes>` : "";
    const tempoDirections = [
      ...(barIndex === 0
        ? [{ value: score.tempo, ratioPosition: 0 }]
        : []),
      ...(masterBar.tempoAutomations ?? [])
        .filter((automation) => automation.type === 0 &&
          !(barIndex === 0 && automation.ratioPosition === 0 && automation.value === score.tempo))
        .map((automation) => ({ value: automation.value, ratioPosition: automation.ratioPosition })),
    ].map(({ value, ratioPosition }) => {
      const offset = Math.round(
        MUSICXML_DIVISIONS *
        masterBar.timeSignatureNumerator *
        4 /
        masterBar.timeSignatureDenominator *
        ratioPosition,
      );
      return `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${value}</per-minute></metronome></direction-type>${offset > 0 ? `<offset>${offset}</offset>` : ""}<sound tempo="${value}"/></direction>`;
    }).join("");
    const voiceXml = bar.voices.flatMap((voice, voiceIndex) => {
      const backup = voiceIndex === 0
        ? ""
        : `<backup><duration>${Math.round(MUSICXML_DIVISIONS * masterBar.timeSignatureNumerator * 4 / masterBar.timeSignatureDenominator)}</duration></backup>`;
      const notes = voice.beats.flatMap((beat) => {
        if (beat.isRest || beat.notes.length === 0) return [noteXml(null, beat, voice.index + 1, false)];
        return beat.notes.map((note, noteIndex) => noteXml(note, beat, voice.index + 1, noteIndex > 0));
      }).join("");
      return [`${backup}${notes}`];
    }).join("");
    const leftBarline = masterBar.isRepeatStart
      ? '<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>'
      : "";
    const rightBarline = masterBar.isRepeatEnd || barIndex === score.masterBars.length - 1
      ? `<barline location="right"><bar-style>${barIndex === score.masterBars.length - 1 ? "light-heavy" : "light-light"}</bar-style>${masterBar.isRepeatEnd ? `<repeat direction="backward" times="${Math.max(masterBar.repeatCount ?? 2, 2)}"/>` : ""}</barline>`
      : "";
    return `<measure number="${barIndex + 1}">${attributes}${tempoDirections}${leftBarline}${voiceXml}${rightBarline}</measure>`;
  }).join("");
  const partName = `${track.name}${track.staves.length > 1 ? ` - Staff ${staffNumber}` : ""}`;
  return `<score-part id="${partId}"><part-name>${escapeXml(partName)}</part-name></score-part><part id="${partId}">${measures}</part>`;
}

/**
 * Export a complete AlphaTab score to MusicXML, retaining tracks, measures,
 * voices, note durations, tuplets, ties, and tablature string/fret annotations.
 */
export function exportAlphaTabScoreToMusicXML(score: AlphaTabMusicXmlScore): string {
  const parts: string[] = [];
  let partIndex = 0;
  for (const track of score.tracks) {
    for (let staffIndex = 0; staffIndex < track.staves.length; staffIndex += 1) {
      const staff = track.staves[staffIndex];
      if (!staff) continue;
      partIndex += 1;
      parts.push(staffPartXml(score, track, staff, `P${partIndex}`, staffIndex + 1));
    }
  }
  const partList = parts.map((part) => part.match(/^<score-part[\s\S]*?<\/score-part>/)?.[0] ?? "").join("");
  const scoreParts = parts.map((part) => part.replace(/^<score-part[\s\S]*?<\/score-part>/, "")).join("");
  const title = escapeXml(score.title || "Untitled");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="3.1"><work><work-title>${title}</work-title></work><identification><creator type="composer">${escapeXml(score.music || score.artist || "")}</creator><encoding><software>BandsChamber Studio</software></encoding></identification><part-list>${partList}</part-list>${scoreParts}</score-partwise>`;
}

/**
 * Map duration in beats to MusicXML note type.
 */
function getNoteType(duration: number): string {
  if (duration >= 4) return "whole";
  if (duration >= 2) return "half";
  if (duration >= 1) return "quarter";
  if (duration >= 0.5) return "eighth";
  return "sixteenth";
}

/**
 * Calculate dots for note duration.
 */
function getDots(duration: number): number {
  if (duration === 1.5) return 1; // quarter + dot
  if (duration === 3) return 1; // half + dot
  if (duration === 0.75) return 1; // eighth + dot
  return 0;
}

/**
 * Convert MIDI note to MusicXML pitch.
 */
function midiToMusicXMLPitch(midi: number): { step: string; octave: number; alter?: number } {
  const noteNames = ["C", "D", "E", "F", "G", "A", "B"];
  const accidentals = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1];
  const noteIndex = midi % 12;
  const octave = Math.floor(midi / 12) - 1;

  return {
    step: noteNames[noteIndex],
    octave,
    alter: accidentals[noteIndex] === 1 ? 1 : undefined,
  };
}

/**
 * Export notes to MusicXML format.
 */
export function exportToMusicXML(
  notes: MusicXMLNote[],
  options: {
    title?: string;
    composer?: string;
    timeSignature?: { numerator: number; denominator: number };
    keySignature?: number; // sharps (positive) or flats (negative)
    bpm?: number;
  } = {}
): string {
  const {
    title = "Untitled",
    composer = "BandsChamber Studio",
    timeSignature = { numerator: 4, denominator: 4 },
    keySignature = 0,
    bpm = 120,
  } = options;

  const divisions = 4; // quarters per whole

  let xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN"
 "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work>
    <work-title>${title}</work-title>
  </work>
  <identification>
    <creator type="composer">${composer}</creator>
    <encoding>
      <software>BandsChamber Studio</software>
    </encoding>
  </identification>
  <part-list>
    <score-part id="P1">
      <part-name>Music</part-name>
    </score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>${divisions}</divisions>
        <key>
          <fifths>${keySignature}</fifths>
        </key>
        <time>
          <beats>${timeSignature.numerator}</beats>
          <beat-type>${timeSignature.denominator}</beat-type>
        </time>
        <clef>
          <sign>treble</sign>
          <line>5</line>
        </clef>
      </attributes>
      <sound tempo="${bpm}" />
`;

  // Add notes
  for (const note of notes) {
    const pitch = midiToMusicXMLPitch(note.pitch);
    const noteType = getNoteType(note.duration);
    const dots = getDots(note.duration);
    const durationValue = Math.round(note.duration * divisions * 4);

    xml += `      <note>
        <pitch>
          <step>${pitch.step}</step>
          ${pitch.alter ? `<alter>${pitch.alter}</alter>` : ""}
          <octave>${pitch.octave}</octave>
        </pitch>
        <duration>${durationValue}</duration>
        ${dots ? `<dot>${"".padEnd(dots, ".")}</dot>` : ""}
        <type>${noteType}</type>
        <voice>1</voice>
      </note>
`;
  }

  xml += `    </measure>
  </part>
</score-partwise>`;

  return xml;
}

/**
 * Export chord progression to MusicXML.
 */
export function exportChordsToMusicXML(
  chords: MusicXMLChord[],
  options: {
    title?: string;
    timeSignature?: { numerator: number; denominator: number };
    keySignature?: number;
    bpm?: number;
  } = {}
): string {
  const notes: MusicXMLNote[] = [];

  for (const chord of chords) {
    // Add root note as a chord symbol
    notes.push({
      pitch: chord.root,
      start: chord.start,
      duration: chord.duration,
    });
  }

  return exportToMusicXML(notes, options);
}

/**
 * Download MusicXML as a file.
 */
export function downloadMusicXML(xml: string, filename: string = "export.musicxml") {
  const blob = new Blob([xml], { type: "application/vnd.recordare.musicxml+xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
