import { BASS_TUNINGS, GUITAR_TUNINGS, type TuningPreset } from "./tunings";
import type { NoteDivision, TimeSignature } from "./tab-grid";

export type TabExportTrack = {
  id: string;
  name: string;
  instrument: string;
  tuningId: string;
  grid: Array<{ label: string; cells: string[] }>;
  muted?: boolean;
  solo?: boolean;
  volume?: number;
};

export type TabMidiExportOptions = {
  bpm?: number;
  timeSignature?: TimeSignature;
  noteDivision?: NoteDivision;
  noteLengthPercent?: number; // 1-100
  ppq?: number; // Ticks per quarter note, default 480
};

const CHROMATIC_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const DRUM_MIDI_NOTES: Record<string, number> = {
  Kick: 36,
  Snare: 38,
  "Closed HH": 42,
  "Open HH": 46,
  Crash: 49,
  Tom: 45,
};

export function noteNameToMidiNumber(noteName: string): number {
  const match = noteName.match(/^([A-G]#?)(-?\d+)$/);
  if (!match) return 60; // Middle C fallback
  const [, pitch, octaveStr] = match;
  const semitone = CHROMATIC_NAMES.indexOf(pitch);
  if (semitone === -1) return 60;
  const octave = Number(octaveStr);
  return Math.max(0, Math.min(127, semitone + (octave + 1) * 12));
}

function writeVarLen(value: number): number[] {
  let buffer = value & 0x7f;
  const bytes: number[] = [];
  let val = value;
  while ((val >>= 7)) {
    buffer <<= 8;
    buffer |= (val & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) {
      buffer >>= 8;
    } else {
      break;
    }
  }
  return bytes;
}

function writeStringBytes(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    bytes.push(str.charCodeAt(i) & 0xff);
  }
  return bytes;
}

type ScheduledMidiEvent = {
  tick: number;
  status: number;
  data1: number;
  data2: number;
};

export function exportTabToMidiBytes(
  tracks: TabExportTrack[],
  options: TabMidiExportOptions = {},
): Uint8Array {
  const bpm = options.bpm ?? 120;
  const timeSignature = options.timeSignature ?? { numerator: 4, denominator: 4 };
  const noteDivision = options.noteDivision ?? 16;
  const noteLengthPercent = options.noteLengthPercent ?? 85;
  const ppq = options.ppq ?? 480;

  // Calculate ticks per tab step
  // In 4/4, quarter note = 1 beat = ppq ticks.
  // noteDivision 16 = 16th notes -> 4 steps per beat -> stepTicks = ppq / 4.
  // In general: stepTicks = (ppq * 4) / noteDivision.
  const stepTicks = Math.max(1, Math.round((ppq * 4) / noteDivision));
  const noteDurationTicks = Math.max(1, Math.round(stepTicks * (noteLengthPercent / 100)));

  const hasAnySolo = tracks.some((t) => t.solo);
  const activeTracks = tracks.filter((t) => (hasAnySolo ? t.solo : !t.muted));
  const tracksToExport = activeTracks.length > 0 ? activeTracks : tracks;

  // We produce a standard MIDI Format 1 file
  // Track 0: Conductor track (Tempo & Time Signature)
  // Track 1..N: Instrument tracks
  const trackChunks: Uint8Array[] = [];

  // ── Conductor Track 0 ──────────────────────────────────────────────────────
  {
    const conductorEvents: number[] = [];
    const microsecondsPerBeat = Math.round(60_000_000 / bpm);

    // Delta 0: Track Name "Tempo Track"
    conductorEvents.push(0x00, 0xff, 0x03);
    const trackNameBytes = writeStringBytes("Tempo Track");
    conductorEvents.push(...writeVarLen(trackNameBytes.length), ...trackNameBytes);

    // Delta 0: Time Signature Meta Event (0xFF 0x58 0x04 nn dd cc bb)
    // nn = numerator, dd = log2(denominator), cc = MIDI clocks per metronome tick (24), bb = 32nd notes per quarter (8)
    const dd = Math.round(Math.log2(timeSignature.denominator));
    conductorEvents.push(0x00, 0xff, 0x58, 0x04, timeSignature.numerator, dd, 24, 8);

    // Delta 0: Set Tempo Meta Event (0xFF 0x51 0x03 tt tt tt)
    conductorEvents.push(
      0x00,
      0xff,
      0x51,
      0x03,
      (microsecondsPerBeat >> 16) & 0xff,
      (microsecondsPerBeat >> 8) & 0xff,
      microsecondsPerBeat & 0xff,
    );

    // End of Track Meta Event (0xFF 0x2F 0x00)
    conductorEvents.push(0x00, 0xff, 0x2f, 0x00);

    const chunk = new Uint8Array(8 + conductorEvents.length);
    // MTrk
    chunk[0] = 0x4d; chunk[1] = 0x54; chunk[2] = 0x72; chunk[3] = 0x6b;
    const len = conductorEvents.length;
    chunk[4] = (len >> 24) & 0xff;
    chunk[5] = (len >> 16) & 0xff;
    chunk[6] = (len >> 8) & 0xff;
    chunk[7] = len & 0xff;
    chunk.set(conductorEvents, 8);
    trackChunks.push(chunk);
  }

  // ── Instrument Tracks ──────────────────────────────────────────────────────
  tracksToExport.forEach((track, trackIdx) => {
    const isDrums = track.instrument === "Drums";
    const channel = isDrums
      ? 9
      : trackIdx % 16 === 9
        ? (trackIdx + 1) % 16
        : trackIdx % 16; // Skip MIDI drum channel 10 (index 9)
    const tuningPresets = isDrums ? [] : track.instrument === "Bass" ? BASS_TUNINGS : GUITAR_TUNINGS;
    const preset = tuningPresets.find((t) => t.id === track.tuningId) || tuningPresets[0];

    // Tuning strings in tab-studio are rendered top-to-bottom reversed (high E on top, low E on bottom)
    // Let's resolve each string's base MIDI note:
    const stringMidiNotes = preset
      ? [...preset.strings].reverse().map((s) => noteNameToMidiNumber(s.note))
      : [];

    const events: ScheduledMidiEvent[] = [];
    const volumeFactor = typeof track.volume === "number" ? Math.max(0.1, Math.min(1.5, track.volume)) : 1.0;
    const baseVelocity = Math.max(1, Math.min(127, Math.round(92 * volumeFactor)));

    track.grid.forEach((row, stringIdx) => {
      if (!isDrums && stringIdx >= stringMidiNotes.length) return;
      const baseMidi = stringMidiNotes[stringIdx];

      row.cells.forEach((cell, stepIdx) => {
        if (!cell || cell === "-") return;
        const fret = parseInt(cell, 10);
        if (!isDrums && (Number.isNaN(fret) || fret < 0 || fret > 36)) return;
        if (isDrums && cell.toLowerCase() !== "x") return;

        const midiNote = isDrums
          ? DRUM_MIDI_NOTES[row.label]
          : Math.max(0, Math.min(127, (baseMidi ?? 0) + fret));
        if (midiNote === undefined) return;
        const startTick = stepIdx * stepTicks;
        const endTick = startTick + noteDurationTicks;

        events.push({
          tick: startTick,
          status: 0x90 | channel, // Note On
          data1: midiNote,
          data2: baseVelocity,
        });

        events.push({
          tick: endTick,
          status: 0x80 | channel, // Note Off
          data1: midiNote,
          data2: 0,
        });
      });
    });

    // Sort events by tick (Note Off before Note On when at identical tick)
    events.sort((a, b) => {
      if (a.tick !== b.tick) return a.tick - b.tick;
      return (a.status & 0xf0) === 0x80 ? -1 : 1;
    });

    // Convert to delta-time byte stream
    const trackBytes: number[] = [];

    // Track Name Meta Event
    trackBytes.push(0x00, 0xff, 0x03);
    const nameStrBytes = writeStringBytes(track.name || `Track ${trackIdx + 1}`);
    trackBytes.push(...writeVarLen(nameStrBytes.length), ...nameStrBytes);

    let lastTick = 0;
    for (const ev of events) {
      const delta = Math.max(0, ev.tick - lastTick);
      trackBytes.push(...writeVarLen(delta));
      trackBytes.push(ev.status, ev.data1, ev.data2);
      lastTick = ev.tick;
    }

    // End of Track Meta Event
    trackBytes.push(0x00, 0xff, 0x2f, 0x00);

    const chunk = new Uint8Array(8 + trackBytes.length);
    chunk[0] = 0x4d; chunk[1] = 0x54; chunk[2] = 0x72; chunk[3] = 0x6b;
    const len = trackBytes.length;
    chunk[4] = (len >> 24) & 0xff;
    chunk[5] = (len >> 16) & 0xff;
    chunk[6] = (len >> 8) & 0xff;
    chunk[7] = len & 0xff;
    chunk.set(trackBytes, 8);
    trackChunks.push(chunk);
  });

  // ── MIDI Header Chunk (MThd) ───────────────────────────────────────────────
  const numTracks = trackChunks.length;
  const header = new Uint8Array(14);
  // 'MThd'
  header[0] = 0x4d; header[1] = 0x54; header[2] = 0x68; header[3] = 0x64;
  // header length = 6
  header[4] = 0x00; header[5] = 0x00; header[6] = 0x00; header[7] = 0x06;
  // format 1 (multitrack)
  header[8] = 0x00; header[9] = 0x01;
  // number of tracks
  header[10] = (numTracks >> 8) & 0xff;
  header[11] = numTracks & 0xff;
  // division (PPQ)
  header[12] = (ppq >> 8) & 0xff;
  header[13] = ppq & 0xff;

  // Combine header + all track chunks
  const totalLength = 14 + trackChunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(totalLength);
  out.set(header, 0);
  let offset = 14;
  for (const chunk of trackChunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }

  return out;
}

export function exportTabToMidiBlob(
  tracks: TabExportTrack[],
  options: TabMidiExportOptions = {},
): Blob {
  const bytes = exportTabToMidiBytes(tracks, options);
  return new Blob([bytes.buffer as ArrayBuffer], { type: "audio/midi" });
}
