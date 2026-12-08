"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import dynamic from "next/dynamic";
import {
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Download,
  Drum,
  Eraser,
  Eye,
  FastForward,
  Guitar,
  Headphones,
  Layers,
  Minus,
  Music,
  Play,
  Plus,
  RefreshCw,
  Rewind,
  Save,
  SkipBack,
  Sliders,
  Square,
  Timer,
  Trash2,
  Undo2,
  Redo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";

import { useI18n } from "@/components/language-provider";
import { useAudio } from "@/components/music/audio-provider";
import { useProductionSong } from "@/components/music/production-song-context";
import { FileUploadButton } from "@/components/music/file-upload-button";
import { GlassSurface } from "@/components/ui/glass-surface";
import { createPartiture, deletePartiture, downloadBlob, downloadFileBlob, fetchPartitures, updatePartiture } from "@/lib/music/client";
import { readStoredRaw, useCurrentUserId, usePersistentState, userKey, writeStored } from "@/lib/persist";
import type { MusicPartitureRecord } from "@/lib/music/types";
import {
  NOTE_DIVISIONS,
  multiFretboardToAscii,
  reconcileTabGridRows,
  secondsPerStep,
  stepsPerBar,
  stepsPerBeat,
  type NoteDivision,
  type TimeSignature,
} from "@/lib/music/tab-grid";
import { parseMidiFile, type MidiTrackData, type ParsedMidi } from "@/lib/music/midi-parser";
import { exportTabToMidiBlob } from "@/lib/music/tab-midi-export";
import {
  DEFAULT_TAB_NOTES,
  tabNotesToAlphaTex,
  tabTitleToAlphaTexFileName,
  visualTabTracksToAlphaTex,
  VISUAL_TAB_STEPS_PER_BAR,
} from "@/lib/music/tab-notes";
import {
  BASS_TUNINGS,
  GUITAR_TUNINGS,
  type TuningPreset,
  type TuningString,
} from "@/lib/music/tunings";
import { playReferencePluck, preloadPluck, type PluckInstrument } from "@/lib/music/instrument-synth";
import { playMetronomeSound } from "@/lib/music/metronome-sound";
import {
  ALPHATAB_SCORE_FORMAT,
  decodeAlphaTabScore,
  encodeAlphaTabScore,
  MAX_ALPHATAB_SCORE_BYTES,
} from "@/lib/music/alphatab-score";
import { alphaTabScorePreferencesKey } from "@/lib/music/alphatab-score-preferences";
import type {
  AlphaTabScoreExportActions,
  AlphaTabScorePlaybackActions,
} from "@/components/music/alphatab-score-viewer";

const AlphaTabScoreViewer = dynamic(
  () => import("@/components/music/alphatab-score-viewer").then((module) => module.AlphaTabScoreViewer),
  { ssr: false },
);
type InstrumentType = "Steel" | "Nylon" | "Bass" | "Overdrive" | "Drums";

const TAB_DRAFT_KEY = "tab_studio_draft_v1";
const VISUAL_TAB_STRINGS = ["e", "B", "G", "D", "A", "E"] as const;

function createEmptyVisualTabGrid(stepCount = VISUAL_TAB_STEPS_PER_BAR * 2) {
  return Array.from({ length: VISUAL_TAB_STRINGS.length }, () =>
    Array.from({ length: stepCount }, () => ""),
  );
}

interface StringFreq {
  label: string;
  note: string;
  base: number;
}

type GridRow = {
  label: string;
  cells: string[];
};

export type FretboardTrack = {
  id: string;
  name: string;
  instrument: InstrumentType;
  tuningId: string;
  grid: GridRow[];
  muted?: boolean;
  solo?: boolean;
  volume?: number;
};

type FretboardComposition = {
  version: 1 | 2;
  instrument: InstrumentType;
  tuningId: string;
  bpm: number;
  timeSignature: TimeSignature;
  noteDivision: NoteDivision;
  noteLength: number;
  columnCount: number;
  grid: GridRow[];
  fretboards?: FretboardTrack[];
};

type TabHistorySnapshot = {
  bpm: number;
  timeSignature: TimeSignature;
  noteDivision: NoteDivision;
  noteLength: number;
  columnCount: number;
  fretboards: FretboardTrack[];
  activeFretboardId: string;
};

type ActiveAlphaTabScore = {
  fileName: string;
  bytes: Uint8Array;
  content: string;
  key: string;
};

const TIME_SIGNATURES: TimeSignature[] = [
  { numerator: 2, denominator: 4 },
  { numerator: 3, denominator: 4 },
  { numerator: 4, denominator: 4 },
  { numerator: 5, denominator: 4 },
  { numerator: 6, denominator: 8 },
  { numerator: 7, denominator: 8 },
  { numerator: 9, denominator: 8 },
  { numerator: 12, denominator: 8 },
];

const INSTRUMENT_TYPES: InstrumentType[] = ["Steel", "Nylon", "Bass", "Overdrive", "Drums"];
const FRETBOARD_COMPOSITION_FORMAT = "fretboard-grid-v1";
const DRUM_TRACK_ID = "drums-kit";
const DRUM_ROWS = [
  { label: "Kick", articulation: 36 },
  { label: "Snare", articulation: 38 },
  { label: "Closed HH", articulation: 42 },
  { label: "Open HH", articulation: 46 },
  { label: "Crash", articulation: 49 },
  { label: "Tom", articulation: 45 },
] as const;

function trackTuningOptions(instrument: InstrumentType): TuningPreset[] {
  if (instrument === "Drums") return [];
  return instrument === "Bass" ? BASS_TUNINGS : GUITAR_TUNINGS;
}

function trackStringRows(instrument: InstrumentType, tuningId: string): StringFreq[] {
  if (instrument === "Drums") {
    return DRUM_ROWS.map((row) => ({ label: row.label, note: String(row.articulation), base: row.articulation }));
  }
  const options = trackTuningOptions(instrument);
  const tuning = options.find((preset) => preset.id === tuningId) || options[0];
  return stringsFromTuning(tuning);
}

function instrumentTrackName(instrument: InstrumentType, index: number): string {
  const label = {
    Steel: "Steel Guitar",
    Nylon: "Nylon Guitar",
    Overdrive: "Overdrive Guitar",
    Bass: "Bass",
    Drums: "Drums",
  }[instrument];
  return `${label} ${index}`;
}

export type MultiTrackItem = {
  index: number;
  name: string;
  notesCount: number;
  instrument: InstrumentType;
  tuningId: string;
  grid: GridRow[];
};

function stringsFromTuning(preset: TuningPreset): StringFreq[] {
  return [...preset.strings].reverse().map((s) => ({
    label: s.label,
    note: s.note,
    base: s.frequency,
  }));
}

function buildEmptyGrid(strings: StringFreq[], columns: number): GridRow[] {
  return strings.map((string) => ({
    label: string.label,
    cells: Array.from({ length: columns }, () => "-"),
  }));
}

function createDefaultFretboard(columns: number): FretboardTrack {
  return {
    id: "fretboard-1",
    name: "Steel 1",
    instrument: "Steel",
    tuningId: "guitar-standard",
    grid: buildEmptyGrid(stringsFromTuning(GUITAR_TUNINGS[0]), columns),
  };
}

function parseFretboardComposition(content: string): FretboardComposition | null {
  try {
    const parsed: unknown = JSON.parse(content);
    if (!parsed || typeof parsed !== "object") return null;

    const candidate = parsed as Partial<FretboardComposition>;
    const meter = candidate.timeSignature ?? { numerator: 4, denominator: 4 as const };
    if (
      (candidate.version !== 1 && candidate.version !== 2) ||
      !INSTRUMENT_TYPES.includes(candidate.instrument as InstrumentType) ||
      typeof candidate.tuningId !== "string" ||
      typeof candidate.bpm !== "number" ||
      candidate.bpm < 40 ||
      candidate.bpm > 260 ||
      !TIME_SIGNATURES.some((signature) =>
        signature.numerator === meter.numerator && signature.denominator === meter.denominator
      ) ||
      (candidate.noteDivision !== undefined &&
        !NOTE_DIVISIONS.includes(candidate.noteDivision as NoteDivision)) ||
      (candidate.noteLength !== undefined &&
        ![50, 75, 100].includes(candidate.noteLength)) ||
      !Number.isInteger(candidate.columnCount) ||
      (candidate.columnCount ?? 0) < 1 ||
      !Array.isArray(candidate.grid) ||
      candidate.grid.length === 0 ||
      candidate.grid.some((row) =>
        !row ||
        typeof row.label !== "string" ||
        !Array.isArray(row.cells) ||
        row.cells.length !== candidate.columnCount ||
        row.cells.some((cell) => typeof cell !== "string")
      )
    ) {
      return null;
    }

    let parsedFretboards: FretboardTrack[] | undefined;
    if (Array.isArray(candidate.fretboards) && candidate.fretboards.length > 0) {
      const validFretboards = candidate.fretboards.filter((fb) =>
        fb &&
        typeof fb.id === "string" &&
        typeof fb.name === "string" &&
        INSTRUMENT_TYPES.includes(fb.instrument) &&
        typeof fb.tuningId === "string" &&
        Array.isArray(fb.grid) &&
        fb.grid.length > 0 &&
        fb.grid.every((r) =>
          r &&
          typeof r.label === "string" &&
          Array.isArray(r.cells) &&
          r.cells.length === candidate.columnCount
        )
      );
      if (validFretboards.length > 0) {
        parsedFretboards = validFretboards;
      }
    }

    if (!parsedFretboards) {
      parsedFretboards = [
        {
          id: "fretboard-1",
          name: `Fretboard 1 (${candidate.instrument})`,
          instrument: candidate.instrument as InstrumentType,
          tuningId: candidate.tuningId as string,
          grid: candidate.grid as GridRow[],
        },
      ];
    }

    return {
      ...candidate,
      version: 2,
      timeSignature: meter,
      noteDivision: candidate.noteDivision ?? 16,
      noteLength: candidate.noteLength ?? 100,
      fretboards: parsedFretboards,
    } as FretboardComposition;
  } catch {
    return null;
  }
}

function parseAsciiTab(content: string, strings: StringFreq[]): GridRow[] | null {
  const lines = content.split("\n").map((line) => line.trim()).filter(Boolean);
  const parsed = lines
    .map((line) => {
      const match = line.match(/^([A-Ga-g#b]+)\s*\|(.+)\|$/);
      if (!match) return null;
      const label = match[1].toLowerCase();
      const cells = match[2]
        .replace(/\|/g, "")
        .split("-")
        .map((cell) => (cell.trim() === "" ? "-" : cell.trim()));
      return { label, cells };
    })
    .filter((row): row is GridRow => Boolean(row));

  if (parsed.length === 0) return null;

  const columnCount = Math.max(...parsed.map((row) => row.cells.length));
  const usedRows = new Set<number>();
  return strings.map((string, stringIndex) => {
    let foundIndex = parsed.findIndex(
      (row, index) => !usedRows.has(index) && row.label.toLowerCase() === string.label.toLowerCase(),
    );
    if (foundIndex < 0 && stringIndex < parsed.length && !usedRows.has(stringIndex)) {
      foundIndex = stringIndex;
    }
    if (foundIndex < 0) {
      return { label: string.label, cells: Array.from({ length: columnCount }, () => "-") };
    }

    usedRows.add(foundIndex);
    const found = parsed[foundIndex];
    if (!found) {
      return { label: string.label, cells: Array.from({ length: columnCount }, () => "-") };
    }
    const cells = found.cells.slice(0, columnCount);
    while (cells.length < columnCount) cells.push("-");
    return { label: string.label, cells };
  });
}

function gridToAscii(
  grid: GridRow[],
  instrument: string,
  bpm: number,
  tuningName: string,
  timeSignature: TimeSignature,
  noteDivision: NoteDivision,
  noteLength: number,
) {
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
  return [
    `Tab Studio Export (${instrument})`,
    `Tuning: ${tuningName}`,
    `Tempo: ${bpm} BPM`,
    `Time signature: ${timeSignature.numerator}/${timeSignature.denominator}`,
    `Grid: 1/${noteDivision} notes · Note length: ${noteLength}%`,
    "",
    ...lines,
    "",
  ].join("\n");
}

function convertTrackToGrid(track: MidiTrackData, strings: StringFreq[], ppq = 480): GridRow[] {
  const stepsPerQuarter = 4; // 16th-note grid resolution
  const ticksPerStep = Math.max(1, Math.round(ppq / stepsPerQuarter));
  const maxTick = track.notes.reduce((max, n) => Math.max(max, n.endTick), 0);
  const calculatedColumns = Math.max(32, Math.ceil(maxTick / ticksPerStep) + 8);
  const newGrid = buildEmptyGrid(strings, calculatedColumns);

  const stepGroups = new Map<number, number[]>();
  for (const note of track.notes) {
    const step = Math.floor(note.startTick / ticksPerStep);
    if (!stepGroups.has(step)) stepGroups.set(step, []);
    stepGroups.get(step)!.push(note.note);
  }

  for (const [step, notes] of stepGroups) {
    if (step < 0 || step >= newGrid[0].cells.length) continue;
    const usedStrings = new Set<number>();
    notes.sort((a, b) => a - b);

    for (const midiNote of notes) {
      let bestStringIdx = -1;
      let bestFret = 25;

      strings.forEach((stringRef, stringIdx) => {
        if (usedStrings.has(stringIdx)) return;
        const openPitch = Math.round(69 + 12 * Math.log2(stringRef.base / 440));
        const fret = midiNote - openPitch;
        if (fret >= 0 && fret <= 24 && fret < bestFret) {
          bestFret = fret;
          bestStringIdx = stringIdx;
        }
      });

      if (bestStringIdx >= 0) {
        usedStrings.add(bestStringIdx);
        newGrid[bestStringIdx].cells[step] = String(bestFret);
      }
    }
  }

  return newGrid;
}

const GUITAR_CHORD_SHAPES: Record<string, number[]> = {
  A: [0, 2, 2, 2, 0, -1],
  Am: [0, 1, 2, 2, 0, -1],
  C: [0, 1, 0, 2, 3, -1],
  D: [2, 3, 2, 0, -1, -1],
  E: [0, 0, 1, 2, 2, 0],
  Em: [0, 0, 0, 2, 2, 0],
  F: [1, 1, 2, 3, 3, -1],
  G: [3, 3, 0, 0, 0, 3],
  A5: [-1, -1, 2, 2, 0, -1],
  E5: [-1, -1, 2, 2, 0, 0],
};

const BASS_CHORD_SHAPES: Record<string, number[]> = {
  A: [-1, -1, 7, 5],
  Am: [-1, -1, 7, 5],
  C: [-1, -1, 5, 3],
  D: [-1, -1, 7, 5],
  E: [-1, -1, 9, 7],
  Em: [-1, -1, 9, 7],
  F: [-1, -1, 3, 1],
  G: [-1, -1, 5, 3],
};

function getChordShape(chord: string, bass: boolean) {
  return bass ? BASS_CHORD_SHAPES[chord] : GUITAR_CHORD_SHAPES[chord];
}

export function TabStudioClient() {
  const { t } = useI18n();
  const { getAudioContext } = useAudio();
  const { songs, selectedSongId } = useProductionSong();
  const activeSongTitle = songs.find((song) => song.id === selectedSongId)?.title.trim() || "New Tab";
  const playingRef = useRef(false);
  const schedulerRef = useRef<number | null>(null);
  const gridViewportRef = useRef<HTMLDivElement>(null);
  const scoreFileInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [columnCount, setColumnCount] = useState(VISUAL_TAB_STEPS_PER_BAR * 2);
  const [fretboards, setFretboards] = useState<FretboardTrack[]>(() => [
    createDefaultFretboard(VISUAL_TAB_STEPS_PER_BAR * 2),
  ]);
  const [activeFretboardId, setActiveFretboardId] = useState<string>("fretboard-1");

  const activeFretboard = useMemo(() => {
    return fretboards.find((f) => f.id === activeFretboardId) || fretboards[0] || {
      id: "fretboard-1",
      name: "Fretboard 1 (Steel Guitar)",
      instrument: "Steel" as InstrumentType,
      tuningId: "guitar-standard",
      grid: buildEmptyGrid(stringsFromTuning(GUITAR_TUNINGS[0]), columnCount),
    };
  }, [fretboards, activeFretboardId, columnCount]);

  const instrument = activeFretboard.instrument;
  const tuningId = activeFretboard.tuningId;
  const grid = activeFretboard.grid;

  const [isPlaying, setIsPlaying] = useState(false);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const [loopPlayback, setLoopPlayback] = useState(false);
  const [bpm, setBpm] = useState(120);
  const [timeSignature, setTimeSignature] = useState<TimeSignature>({ numerator: 4, denominator: 4 });
  const timeSignatureRef = useRef(timeSignature);
  const [noteDivision, setNoteDivision] = useState<NoteDivision>(16);
  const [noteLength, setNoteLength] = useState(100);
  const [playhead, setPlayhead] = useState(-1);
  const [metronome, setMetronome] = useState(false);
  const [savedPartitures, setSavedPartitures] = useState<MusicPartitureRecord[]>([]);
  const [activePartitureId, setActivePartitureId] = useState<string | null>(null);
  const [compositionTitle, setCompositionTitle] = useState("");
  const [activeContentKind, setActiveContentKind] = useState<"grid" | "score">("score");
  const [alphaTabScore, setAlphaTabScore] = useState<ActiveAlphaTabScore | null>(null);
  const [alphaTabExportActions, setAlphaTabExportActions] = useState<AlphaTabScoreExportActions | null>(null);
  const [alphaTabPlaybackActions, setAlphaTabPlaybackActions] = useState<AlphaTabScorePlaybackActions | null>(null);
  const [activeAlphaTabPartitureId, setActiveAlphaTabPartitureId] = useState<string | null>(null);
  const [alphaTabScoreLoaded, setAlphaTabScoreLoaded] = useState(false);
  const [alphaTabAsciiPreview, setAlphaTabAsciiPreview] = useState("");
  const [visualTabBarNames, setVisualTabBarNames] = useState<string[]>(["", ""]);
  const [visualTabGridEdited, setVisualTabGridEdited] = useState(false);
  const [renderedTabNotesSource, setRenderedTabNotesSource] = useState<string | null>(null);
  const [renderedTabNotesTitle, setRenderedTabNotesTitle] = useState<string | null>(null);
  const [isTabNotesEditorOpen, setIsTabNotesEditorOpen] = useState(true);
  const [isAdvancedAlphaTexOpen, setIsAdvancedAlphaTexOpen] = useState(false);
  const [advancedAlphaTex, setAdvancedAlphaTex] = useState("");
  const [renderedAdvancedAlphaTex, setRenderedAdvancedAlphaTex] = useState<string | null>(null);
  const [alphaTexDiagnostics, setAlphaTexDiagnostics] = useState<string[]>([]);
  const advancedAlphaTexInputRef = useRef<HTMLTextAreaElement>(null);
  const advancedRenderSequenceRef = useRef(0);
  const handleAlphaTabLoadStateChange = useCallback((loaded: boolean) => {
    setAlphaTabScoreLoaded(loaded);
  }, []);
  const handleAlphaTabAsciiChange = useCallback((ascii: string) => {
    setAlphaTabAsciiPreview(ascii);
  }, []);
  const handleAlphaTabExportActionsChange = useCallback((actions: AlphaTabScoreExportActions | null) => {
    setAlphaTabExportActions(actions);
  }, []);
  const handleAlphaTabPlaybackActionsChange = useCallback((actions: AlphaTabScorePlaybackActions | null) => {
    setAlphaTabPlaybackActions(actions);
  }, []);
  const [savingComposition, setSavingComposition] = useState(false);
  const [pastedAscii, setPastedAscii] = useState("");
  const [isAsciiPreviewOpen, setIsAsciiPreviewOpen] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isExportingWav, setIsExportingWav] = useState(false);
  const [gridViewportWidth, setGridViewportWidth] = useState(0);
  const userId = useCurrentUserId();
  const scorePreferencesKey = useMemo(
    () => alphaTabScore && userId
      ? alphaTabScorePreferencesKey(userId, alphaTabScore.fileName, alphaTabScore.bytes)
      : null,
    [alphaTabScore, userId],
  );
  const visualTabStepsPerBar = stepsPerBar(timeSignature, 16);
  const visualTabStepsPerBeat = stepsPerBeat(timeSignature, 16);
  const visualTabGrid = useMemo(
    () => activeFretboard.grid.map((row) =>
      row.cells.map((cell) => cell === "-" ? "" : cell),
    ),
    [activeFretboard.grid],
  );
  const setVisualTabGrid = useCallback((
    updater: string[][] | ((current: string[][]) => string[][]),
  ) => {
    setFretboards((current) => {
      const active = current.find((track) => track.id === activeFretboardId) ?? current[0];
      if (!active) return current;
      const normalized = active.grid.map((row) =>
        row.cells.map((cell) => cell === "-" ? "" : cell),
      );
      const nextGrid = typeof updater === "function" ? updater(normalized) : updater;
      const nextColumnCount = nextGrid[0]?.length ?? 0;
      return current.map((track) => {
        if (track.id === active.id) {
          return {
            ...track,
            grid: track.grid.map((row, rowIndex) => ({
              ...row,
              cells: (nextGrid[rowIndex] ?? []).map((cell) => cell === "" ? "-" : cell),
            })),
          };
        }
        return {
          ...track,
          grid: track.grid.map((row) => ({
            ...row,
            cells: Array.from(
              { length: nextColumnCount },
              (_, index) => row.cells[index] ?? "-",
            ),
          })),
        };
      });
    });
  }, [activeFretboardId]);
  const tabNotesSource = useMemo(
    () => fretboards.some((track) =>
      track.grid.some((row) => row.cells.some((cell) => cell !== "" && cell !== "-")),
    ) ? JSON.stringify(fretboards.map((track) => ({
      id: track.id,
      name: track.name,
      instrument: track.instrument,
      tuningId: track.tuningId,
      grid: track.grid,
      muted: track.muted,
      solo: track.solo,
      volume: track.volume,
    }))) : "",
    [fretboards],
  );
  const visualScoreTracks = useMemo(() => fretboards.map((track) => {
    const tuning = track.instrument === "Drums"
      ? []
      : trackTuningOptions(track.instrument)
          .find((option) => option.id === track.tuningId)
          ?.strings.map((string) => string.note)
        ?? trackTuningOptions(track.instrument)[0]?.strings.map((string) => string.note)
        ?? [];
    return {
      name: track.name,
      instrument: track.instrument,
      grid: track.grid,
      tuning,
      percussionNotes: track.instrument === "Drums"
        ? DRUM_ROWS.map((row) => row.articulation)
        : undefined,
      muted: track.muted,
      solo: track.solo,
      volume: track.volume,
    };
  }), [fretboards]);
  const tabNotesRenderKey = useMemo(
    () => JSON.stringify({ notes: tabNotesSource, bpm, timeSignature, barNames: visualTabBarNames }),
    [bpm, tabNotesSource, timeSignature, visualTabBarNames],
  );
  const [zoom, setZoom] = usePersistentState<number>("tab_studio_zoom", 1, { userId });
  const draftKey = userId && selectedSongId
    ? userKey(userId, `tab_studio_draft:${selectedSongId}`)
    : TAB_DRAFT_KEY;
  const lastWrittenDraftRef = useRef<string | null>(null);
  const autoLoadedSongIdRef = useRef<string | null>(null);
  const cleanEditorSnapshotRef = useRef<string | null>(null);
  const skipDirtyCheckRef = useRef(true);

  // Multi-track MIDI separation state
  const [multiTracks, setMultiTracks] = useState<MultiTrackItem[]>([]);
  const [activeTrackIndex, setActiveTrackIndex] = useState<number>(0);

  const tuningOptions = useMemo(() => {
    return trackTuningOptions(instrument);
  }, [instrument]);

  const strings = useMemo(() => trackStringRows(instrument, tuningId), [instrument, tuningId]);

  const setGrid = useCallback((updater: GridRow[] | ((current: GridRow[]) => GridRow[])) => {
    setFretboards((current) =>
      current.map((fb) => {
        if (fb.id !== activeFretboardId && fb.id !== (current[0]?.id ?? "")) return fb;
        const nextGrid = typeof updater === "function" ? updater(fb.grid) : updater;
        return { ...fb, grid: nextGrid };
      })
    );
  }, [activeFretboardId]);

  const historyReadyRef = useRef(false);
  const skipHistoryRef = useRef(false);
  const previousHistorySnapshotRef = useRef<TabHistorySnapshot | null>(null);
  const undoHistoryRef = useRef<TabHistorySnapshot[]>([]);
  const redoHistoryRef = useRef<TabHistorySnapshot[]>([]);
  const [historyAvailability, setHistoryAvailability] = useState({ key: draftKey, canUndo: false, canRedo: false });
  const measureSteps = stepsPerBar(timeSignature, noteDivision);
  const beatSteps = stepsPerBeat(timeSignature, noteDivision);

  const historySnapshot = useMemo<TabHistorySnapshot>(() => ({
    bpm,
    timeSignature,
    noteDivision,
    noteLength,
    columnCount,
    fretboards,
    activeFretboardId,
  }), [bpm, timeSignature, noteDivision, noteLength, columnCount, fretboards, activeFretboardId]);

  const syncHistoryAvailability = useCallback(() => {
    setHistoryAvailability({
      key: draftKey,
      canUndo: undoHistoryRef.current.length > 0,
      canRedo: redoHistoryRef.current.length > 0,
    });
  }, [draftKey]);

  const applyHistorySnapshot = useCallback((snapshot: TabHistorySnapshot) => {
    setBpm(snapshot.bpm);
    setTimeSignature(snapshot.timeSignature);
    setNoteDivision(snapshot.noteDivision);
    setNoteLength(snapshot.noteLength);
    setColumnCount(snapshot.columnCount);
    setFretboards(snapshot.fretboards);
    setActiveFretboardId(snapshot.activeFretboardId);
  }, []);

  const undoComposition = useCallback(() => {
    const previous = undoHistoryRef.current.pop();
    if (!previous) return;
    redoHistoryRef.current.push(historySnapshot);
    skipHistoryRef.current = true;
    previousHistorySnapshotRef.current = historySnapshot;
    applyHistorySnapshot(previous);
    syncHistoryAvailability();
  }, [applyHistorySnapshot, historySnapshot, syncHistoryAvailability]);

  const redoComposition = useCallback(() => {
    const next = redoHistoryRef.current.pop();
    if (!next) return;
    undoHistoryRef.current.push(historySnapshot);
    skipHistoryRef.current = true;
    previousHistorySnapshotRef.current = historySnapshot;
    applyHistorySnapshot(next);
    syncHistoryAvailability();
  }, [applyHistorySnapshot, historySnapshot, syncHistoryAvailability]);

  const handleHistoryShortcut = useCallback((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
    event.preventDefault();
    if (event.shiftKey) redoComposition();
    else undoComposition();
  }, [redoComposition, undoComposition]);

  useEffect(() => {
    window.addEventListener("keydown", handleHistoryShortcut);
    return () => window.removeEventListener("keydown", handleHistoryShortcut);
  }, [handleHistoryShortcut]);

  function changeFretboardInstrument(fretboardId: string, nextInst: InstrumentType) {
    const nextOptions = trackTuningOptions(nextInst);
    const nextTuning = nextOptions[0];
    const nextTuningId = nextInst === "Drums" ? DRUM_TRACK_ID : nextTuning.id;
    const nextStrings = trackStringRows(nextInst, nextTuningId);
    setFretboards((current) =>
      current.map((fb) => {
        if (fb.id !== fretboardId) return fb;
        return {
          ...fb,
          instrument: nextInst,
          name: instrumentTrackName(nextInst, current.indexOf(fb) + 1),
          tuningId: nextTuningId,
          grid: reconcileTabGridRows(
            fb.grid,
            nextStrings.map((s) => s.label),
            fb.grid[0]?.cells.length ?? columnCount,
          ),
        };
      })
    );
  }

  function changeFretboardTuning(fretboardId: string, nextTuningId: string) {
    setFretboards((current) =>
      current.map((fb) => {
        if (fb.id !== fretboardId) return fb;
        const opts = trackTuningOptions(fb.instrument);
        if (opts.length === 0) return fb;
        const nextTuning = opts.find((t) => t.id === nextTuningId) ?? opts[0];
        const nextStrings = stringsFromTuning(nextTuning);
        return {
          ...fb,
          tuningId: nextTuning.id,
          grid: reconcileTabGridRows(
            fb.grid,
            nextStrings.map((s) => s.label),
            fb.grid[0]?.cells.length ?? columnCount,
          ),
        };
      })
    );
  }

  function addFretboard() {
    const nextNum = fretboards.length + 1;
    const instrumentOrder: InstrumentType[] = ["Steel", "Bass", "Drums", "Nylon", "Overdrive"];
    const defaultInst = instrumentOrder.find((candidate) =>
      !fretboards.some((track) => track.instrument === candidate),
    ) ?? "Steel";
    const tuningOpts = trackTuningOptions(defaultInst);
    const newTuning = tuningOpts[0];
    const newTuningId = defaultInst === "Drums" ? DRUM_TRACK_ID : newTuning.id;
    const newStrings = trackStringRows(defaultInst, newTuningId);
    const newFretboard: FretboardTrack = {
      id: `fretboard-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: instrumentTrackName(defaultInst, nextNum),
      instrument: defaultInst,
      tuningId: newTuningId,
      grid: buildEmptyGrid(newStrings, fretboards[0]?.grid[0]?.cells.length ?? columnCount),
    };
    setFretboards((current) => [...current, newFretboard]);
    setActiveFretboardId(newFretboard.id);
    toast.success(`Added ${newFretboard.name}`);
  }

  function removeFretboard(id: string) {
    if (fretboards.length <= 1) {
      toast.error("Cannot remove the only fretboard");
      return;
    }
    const target = fretboards.find((fb) => fb.id === id);
    setFretboards((current) => current.filter((fb) => fb.id !== id));
    if (previewTrackId === id) {
      setPreviewTrackId(null);
      setIsPlaying(false);
      setPlayhead(-1);
    }
    if (activeFretboardId === id) {
      const remaining = fretboards.filter((fb) => fb.id !== id);
      setActiveFretboardId(remaining[0]?.id ?? "");
    }
    toast.message(`Removed ${target?.name ?? "fretboard"}`);
  }

  function toggleFretboardMute(id: string) {
    setFretboards((current) =>
      current.map((fb) => (fb.id === id ? { ...fb, muted: !fb.muted } : fb))
    );
  }

  function toggleFretboardSolo(id: string) {
    setFretboards((current) =>
      current.map((fb) => (fb.id === id ? { ...fb, solo: !fb.solo } : fb))
    );
  }

  function setFretboardVolume(id: string, volume: number) {
    setFretboards((current) =>
      current.map((fb) => (fb.id === id ? { ...fb, volume } : fb))
    );
  }

  function duplicateFretboard(id: string) {
    setFretboards((current) => {
      const idx = current.findIndex((fb) => fb.id === id);
      if (idx === -1) return current;
      const source = current[idx];
      const copy: FretboardTrack = {
        ...source,
        id: `fretboard-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${source.name} (Copy)`,
        grid: source.grid.map((r) => ({ label: r.label, cells: [...r.cells] })),
        muted: false,
        solo: false,
        volume: source.volume ?? 1,
      };
      const next = [...current];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    toast.success("Track duplicated");
  }

  function transposeFretboard(id: string, semitones: number) {
    setFretboards((current) =>
      current.map((fb) => {
        if (fb.id !== id) return fb;
        const newGrid = fb.grid.map((row) => ({
          label: row.label,
          cells: row.cells.map((cell) => {
            if (!cell || cell === "-") return cell;
            const fret = parseInt(cell, 10);
            if (Number.isNaN(fret)) return cell;
            const shifted = fret + semitones;
            return shifted >= 0 && shifted <= 24 ? String(shifted) : cell;
          }),
        }));
        return { ...fb, grid: newGrid };
      })
    );
    toast.success(semitones > 0 ? `Transposed +${semitones} st` : `Transposed ${semitones} st`);
  }

  function handleExportMidi() {
    try {
      const blob = exportTabToMidiBlob(fretboards, {
        bpm,
        timeSignature,
        noteDivision,
        noteLengthPercent: noteLength,
      });
      const activePartiture = savedPartitures.find((p) => p.id === activePartitureId);
      const filename = `${activePartiture?.title ? activePartiture.title.replace(/[^a-zA-Z0-9_-]/g, "_") : "tab-composition"}.mid`;
      downloadFileBlob(filename, blob);
      toast.success(`Exported ${filename}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "MIDI export failed");
    }
  }

  function updateFretboardCell(fretboardId: string, rowIdx: number, columnIdx: number, value: string) {
    setFretboards((current) =>
      current.map((fb) => {
        if (fb.id !== fretboardId) return fb;
        const nextGrid = fb.grid.map((gridRow, gridRowIdx) => {
          if (gridRowIdx !== rowIdx) return gridRow;
          const cells = [...gridRow.cells];
          cells[columnIdx] = value;
          return { ...gridRow, cells };
        });
        return { ...fb, grid: nextGrid };
      })
    );
  }

  function changeInstrument(nextInstrument: InstrumentType) {
    changeFretboardInstrument(activeFretboard.id, nextInstrument);
  }

  function changeTuning(nextTuningId: string) {
    changeFretboardTuning(activeFretboard.id, nextTuningId);
  }

  const tabNotesNeedRender =
    isTabNotesEditorOpen &&
    ((tabNotesSource.trim().length > 0 &&
      (tabNotesRenderKey !== renderedTabNotesSource ||
        (compositionTitle.trim() || activeSongTitle) !== renderedTabNotesTitle)) ||
      (visualTabGridEdited && !tabNotesSource.trim() && Boolean(renderedTabNotesSource)));
  const advancedAlphaTexNeedsRender =
    isAdvancedAlphaTexOpen && advancedAlphaTex.trim() !== renderedAdvancedAlphaTex;
  const asciiPreview = useMemo(() => {
    if (activeContentKind === "score") {
      return alphaTabAsciiPreview || t("tab.scoreAsciiPending");
    }

    return multiFretboardToAscii(
      fretboards.map((fb) => {
        const opts = trackTuningOptions(fb.instrument);
        const t = opts.find((preset) => preset.id === fb.tuningId) || opts[0];
        return {
          id: fb.id,
          name: fb.name,
          instrument: fb.instrument,
          tuningId: fb.tuningId,
          tuningName: t?.name ?? "Drum Kit",
          grid: fb.grid,
        };
      }),
      bpm,
      timeSignature,
      noteDivision,
      noteLength,
    );
  }, [activeContentKind, alphaTabAsciiPreview, fretboards, bpm, timeSignature, noteDivision, noteLength, t]);
  const canExportAscii = activeContentKind === "grid" || Boolean(alphaTabAsciiPreview);
  const canExportAlphaTabScore = alphaTabScoreLoaded && Boolean(alphaTabExportActions);
  const visualTabStepCount = visualTabGrid[0]?.length ?? VISUAL_TAB_STEPS_PER_BAR;
  const visualTabBarCount = Math.ceil(visualTabStepCount / visualTabStepsPerBar);
  const visualTabBeatCount = Math.ceil(visualTabStepCount / visualTabStepsPerBeat);
  const visualTabSubdivisionLabels = visualTabStepsPerBeat === 4
    ? ["1", "e", "&", "a"]
    : Array.from({ length: visualTabStepsPerBeat }, (_, index) => String(index + 1));
  const scoreSaveDisabled =
    !selectedSongId ||
    savingComposition ||
    !alphaTabScore ||
    !alphaTabScoreLoaded ||
    tabNotesNeedRender ||
    advancedAlphaTexNeedsRender;
  const gridStepCount = grid[0]?.cells.length ?? columnCount;
  const barCount = Math.ceil(gridStepCount / measureSteps);
  const baseStepWidth = Math.max(34, Math.min(48, (gridViewportWidth - 64) / gridStepCount));
  const stepWidth = Math.max(20, Math.round(baseStepWidth * zoom));
  const playheadPosition = playhead >= 0
    ? {
        bar: Math.floor(playhead / measureSteps) + 1,
        beat: Math.floor((playhead % measureSteps) / beatSteps) + 1,
        subdivision: (playhead % beatSteps) + 1,
      }
    : null;

  useEffect(() => {
    if (!isExportMenuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !exportMenuRef.current?.contains(event.target)) {
        setIsExportMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsExportMenuOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isExportMenuOpen]);

  useEffect(() => {
    if (!isAsciiPreviewOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsAsciiPreviewOpen(false);
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isAsciiPreviewOpen]);

  // Keep the playhead in view while playing or when jumping with the keyboard.
  useEffect(() => {
    if (playhead < 0) return;
    const viewport = gridViewportRef.current;
    if (!viewport) return;
    const playheadX = 64 + playhead * stepWidth;
    const visibleStart = viewport.scrollLeft + 64;
    const visibleEnd = viewport.scrollLeft + viewport.clientWidth - stepWidth;
    if (playheadX < visibleStart || playheadX > visibleEnd) {
      viewport.scrollTo({
        left: Math.max(0, playheadX - viewport.clientWidth / 2),
        behavior: "auto",
      });
    }
  }, [playhead, stepWidth]);

  useEffect(() => {
    const viewport = gridViewportRef.current;
    if (!viewport) return;

    const observer = new ResizeObserver(([entry]) => {
      if (entry) setGridViewportWidth(entry.contentRect.width);
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  // Preload real string samples in the background; grid keeps playing live regardless.
  useEffect(() => {
    if (instrument === "Drums") return;
    const pluck: PluckInstrument =
      instrument === "Nylon" ? "guitar-nylon" : instrument === "Bass" ? "bass" : "guitar-steel";
    void preloadPluck(getAudioContext(), pluck).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instrument]);

  // Keyboard shortcut: Space to play/pause
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      event.preventDefault();
      setPreviewTrackId(null);
      setIsPlaying((current) => !current);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const createOverdriveCurve = useCallback(() => {
    const nSamples = 44100;
    const curve = new Float32Array(nSamples);
    const deg = Math.PI / 180;
    for (let i = 0; i < nSamples; i += 1) {
      const x = (i * 2) / nSamples - 1;
      curve[i] = ((3 + 20) * x * 20 * deg) / (Math.PI + 20 * Math.abs(x));
    }
    return curve;
  }, []);

  const playPluck = useCallback((fret: number, stringIdx: number, inst: InstrumentType, fbStrings: StringFreq[], time: number, duration: number, volume = 1.0) => {
    if (fret < 0 || Number.isNaN(fret) || stringIdx >= fbStrings.length) return;
    const ctx = getAudioContext();
    const freq = fbStrings[stringIdx].base * 2 ** (fret / 12);
    const masterGain = ctx.createGain();
    const effectiveGain = 0.3 * Math.max(0, Math.min(2, volume));
    masterGain.gain.setValueAtTime(effectiveGain, time);

    if (inst === "Overdrive") {
      const shaper = ctx.createWaveShaper();
      shaper.curve = createOverdriveCurve();
      shaper.oversample = "4x";
      masterGain.connect(shaper);
      shaper.connect(ctx.destination);
    } else {
      masterGain.connect(ctx.destination);
    }

    // Shared pluck engine: real samples when loaded, Karplus-Strong string otherwise.
    const pluck: PluckInstrument =
      inst === "Nylon" ? "guitar-nylon" : inst === "Bass" ? "bass" : "guitar-steel";
    playReferencePluck(ctx, freq, pluck, time, 0.9, masterGain, duration);
  }, [createOverdriveCurve, getAudioContext]);

  const playDrumHit = useCallback((articulation: number, time: number, duration: number, volume = 1) => {
    const ctx = getAudioContext();
    const gain = ctx.createGain();
    const level = 0.24 * Math.max(0, Math.min(2, volume));
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + Math.max(0.05, duration));
    gain.connect(ctx.destination);

    if (articulation === 36) {
      const oscillator = ctx.createOscillator();
      oscillator.frequency.setValueAtTime(140, time);
      oscillator.frequency.exponentialRampToValueAtTime(45, time + 0.12);
      oscillator.connect(gain);
      oscillator.start(time);
      oscillator.stop(time + 0.18);
      return;
    }

    const length = Math.ceil(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) {
      data[index] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = articulation === 38 || articulation === 40 ? "bandpass" : "highpass";
    filter.frequency.value = articulation === 49 ? 5200 : articulation === 46 ? 7800 : 2200;
    source.connect(filter);
    filter.connect(gain);
    source.start(time);
    source.stop(time + Math.max(0.05, duration));
  }, [getAudioContext]);

  const playMetronomeClick = useCallback((time: number, accent: boolean) => {
    const ctx = getAudioContext();
    playMetronomeSound(ctx, "woodblock", accent, 0.75, time, !accent);
  }, [getAudioContext]);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    if (!isPlaying) return undefined;

    const ctx = getAudioContext();
    void ctx.resume();
    const stepDuration = secondsPerStep(bpm, noteDivision);
    const LOOKAHEAD_SECONDS = 0.2;
    let currentStep = Math.max(0, playhead);
    let nextStepTime = ctx.currentTime + 0.1;

    const scheduleStep = (step: number, time: number) => {
      setPlayhead(step);
      if (metronome && step % beatSteps === 0) {
        playMetronomeClick(time, step % measureSteps === 0);
      }
      const hasAnySolo = fretboards.some((fb) => fb.solo);
      fretboards.forEach((fb) => {
        if (previewTrackId && fb.id !== previewTrackId) return;
        if (hasAnySolo ? !fb.solo : fb.muted) return;
        const trackVolume = typeof fb.volume === "number" ? fb.volume : 1.0;
        const fbStrings = trackStringRows(fb.instrument, fb.tuningId);
        fb.grid.forEach((row, stringIdx) => {
          const cell = row.cells[step];
          if (fb.instrument === "Drums" && cell === "x") {
            const articulation = DRUM_ROWS[stringIdx]?.articulation;
            if (articulation) playDrumHit(articulation, time, stepDuration * (noteLength / 100), trackVolume);
          } else if (cell !== "-" && cell !== "" && cell !== undefined) {
            const fretNum = parseInt(cell, 10);
            if (!Number.isNaN(fretNum) && fretNum >= 0 && stringIdx < fbStrings.length) {
              playPluck(fretNum, stringIdx, fb.instrument, fbStrings, time, stepDuration * (noteLength / 100), trackVolume);
            }
          }
        });
      });
    };

    const schedulerLoop = () => {
      if (!playingRef.current) return;
      const now = getAudioContext().currentTime;
      if (nextStepTime < now - LOOKAHEAD_SECONDS) {
        nextStepTime = now + 0.05;
      }
      const maxColumns = fretboards[0]?.grid[0]?.cells.length ?? columnCount;
      while (nextStepTime < now + LOOKAHEAD_SECONDS) {
        if (currentStep >= maxColumns) {
          if (!loopPlayback) {
            setIsPlaying(false);
            setPreviewTrackId(null);
            setPlayhead(-1);
            return;
          }
          currentStep = 0;
          nextStepTime += stepDuration;
        }
        scheduleStep(currentStep, nextStepTime);
        currentStep += 1;
        nextStepTime += stepDuration;
      }
    };

    schedulerRef.current = window.setInterval(schedulerLoop, 25);
    return () => {
      if (schedulerRef.current !== null) window.clearInterval(schedulerRef.current);
      schedulerRef.current = null;
    };
  }, [
    isPlaying,
    bpm,
    noteDivision,
    noteLength,
    beatSteps,
    measureSteps,
    fretboards,
    columnCount,
    loopPlayback,
    metronome,
    getAudioContext,
    playMetronomeClick,
    playDrumHit,
    playPluck,
    previewTrackId,
    playhead,
  ]);

  useEffect(() => () => {
    if (schedulerRef.current !== null) window.clearInterval(schedulerRef.current);
    schedulerRef.current = null;
  }, []);

  useEffect(() => {
    timeSignatureRef.current = timeSignature;
  }, [timeSignature]);

  useEffect(() => {
    skipDirtyCheckRef.current = true;
    if (!selectedSongId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSavedPartitures([]);
      setActivePartitureId(null);
      setActiveAlphaTabPartitureId(null);
      setAlphaTabScore(null);
      setAlphaTabScoreLoaded(false);
      setAlphaTabAsciiPreview("");
      setFretboards([createDefaultFretboard(stepsPerBar(timeSignatureRef.current, 16) * 2)]);
      setActiveFretboardId("fretboard-1");
      setVisualTabBarNames(["", ""]);
      setVisualTabGridEdited(false);
      setRenderedTabNotesSource(null);
      setRenderedTabNotesTitle(null);
      setIsTabNotesEditorOpen(true);
      setIsAdvancedAlphaTexOpen(false);
      setAdvancedAlphaTex("");
      setRenderedAdvancedAlphaTex(null);
      setAlphaTexDiagnostics([]);
      setActiveContentKind("score");
      setCompositionTitle(activeSongTitle);
      autoLoadedSongIdRef.current = null;
      return;
    }

    let cancelled = false;
    setSavedPartitures([]);
    setActivePartitureId(null);
    setActiveAlphaTabPartitureId(null);
    setAlphaTabScore(null);
    setAlphaTabScoreLoaded(false);
    setAlphaTabAsciiPreview("");
    setFretboards([createDefaultFretboard(stepsPerBar(timeSignatureRef.current, 16) * 2)]);
    setActiveFretboardId("fretboard-1");
    setVisualTabBarNames(["", ""]);
    setVisualTabGridEdited(false);
    setRenderedTabNotesSource(null);
    setRenderedTabNotesTitle(null);
    setIsTabNotesEditorOpen(true);
    setIsAdvancedAlphaTexOpen(false);
    setAdvancedAlphaTex("");
    setRenderedAdvancedAlphaTex(null);
    setAlphaTexDiagnostics([]);
    setActiveContentKind("score");
    setCompositionTitle(activeSongTitle);
    void fetchPartitures(selectedSongId)
      .then((payload) => {
        if (!cancelled) {
          setSavedPartitures(payload.partitures);
          // Legacy grid compositions stay stored but no longer reopen the retired editor.
          if (payload.partitures.length > 0 && autoLoadedSongIdRef.current !== selectedSongId) {
            const sorted = [...payload.partitures].sort((a, b) => {
              const timeA = new Date(a.updatedAt || a.createdAt).getTime();
              const timeB = new Date(b.updatedAt || b.createdAt).getTime();
              return timeB - timeA;
            });
            const latestAlphaTabScore = sorted.find((partiture) => partiture.format === ALPHATAB_SCORE_FORMAT);
            if (latestAlphaTabScore) {
              autoLoadedSongIdRef.current = selectedSongId;
              loadPartiture(latestAlphaTabScore, { autoLoaded: true });
            }
          }
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : String(error);
          toast.error(`${t("tab.scoreLoadError")}: ${message}`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSongId, activeSongTitle, t]);

  useEffect(() => {
    const raw = readStoredRaw(draftKey);
    if (!raw) return;

    try {
      const draft = JSON.parse(raw) as {
        fretboards?: FretboardTrack[];
        activeFretboardId?: string;
        grid?: GridRow[];
        bpm?: number;
        instrument?: InstrumentType;
        tuningId?: string;
        timeSignature?: TimeSignature;
        noteDivision?: number;
        noteLength?: number;
      };

      if (activePartitureId) return;

      if (Array.isArray(draft.fretboards) && draft.fretboards.length > 0) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setFretboards(draft.fretboards);
        if (draft.activeFretboardId) setActiveFretboardId(draft.activeFretboardId);
        const cols = Math.max(1, ...draft.fretboards[0].grid.map((row) => row.cells.length));
        setColumnCount(cols);
      } else if (Array.isArray(draft.grid) && draft.grid.length > 0) {
        const restoredInstrument = draft.instrument && INSTRUMENT_TYPES.includes(draft.instrument)
          ? draft.instrument
          : "Steel";
        const tuningOptions = trackTuningOptions(restoredInstrument);
        const tuning = tuningOptions.find((preset) => preset.id === draft.tuningId) ?? tuningOptions[0];
        const restoredTuningId = restoredInstrument === "Drums" ? DRUM_TRACK_ID : tuning.id;
        const restoredStrings = trackStringRows(restoredInstrument, restoredTuningId);
        const cols = Math.max(1, ...draft.grid.map((row) => row.cells.length));
        const singleFb: FretboardTrack = {
          id: "fretboard-1",
          name: `Fretboard 1 (${restoredInstrument})`,
          instrument: restoredInstrument,
          tuningId: restoredTuningId,
          grid: reconcileTabGridRows(
            draft.grid,
            restoredStrings.map((string) => string.label),
            cols,
          ),
        };
        setFretboards([singleFb]);
        setActiveFretboardId("fretboard-1");
        setColumnCount(cols);
      }

      if (typeof draft.bpm === "number" && draft.bpm >= 40 && draft.bpm <= 260) setBpm(draft.bpm);
      if (draft.timeSignature) {
        const restoredMeter = TIME_SIGNATURES.find((signature) =>
          signature.numerator === draft.timeSignature?.numerator &&
          signature.denominator === draft.timeSignature?.denominator
        );
        if (restoredMeter) {
          setTimeSignature(restoredMeter);
          setVisualTabGrid(createEmptyVisualTabGrid(stepsPerBar(restoredMeter, 16) * 2));
          setVisualTabBarNames(["", ""]);
        }
      }
      if (draft.noteDivision && NOTE_DIVISIONS.includes(draft.noteDivision as NoteDivision)) {
        setNoteDivision(draft.noteDivision as NoteDivision);
      }
      if (draft.noteLength && [50, 75, 100].includes(draft.noteLength)) setNoteLength(draft.noteLength);
    } catch {
      toast.error("Could not restore the local tab draft");
    }
  }, [draftKey, activePartitureId]);

  useEffect(() => {
    historyReadyRef.current = false;
    previousHistorySnapshotRef.current = null;
    undoHistoryRef.current = [];
    redoHistoryRef.current = [];
  }, [draftKey]);

  useEffect(() => {
    const previous = previousHistorySnapshotRef.current;
    if (!historyReadyRef.current) {
      previousHistorySnapshotRef.current = historySnapshot;
      historyReadyRef.current = true;
      return;
    }

    if (skipHistoryRef.current) {
      if (previous && JSON.stringify(previous) === JSON.stringify(historySnapshot)) return;
      skipHistoryRef.current = false;
      previousHistorySnapshotRef.current = historySnapshot;
      return;
    }

    if (!previous) return;
    if (previous === historySnapshot) return;
    undoHistoryRef.current.push(previous);
    if (undoHistoryRef.current.length > 100) undoHistoryRef.current.shift();
    redoHistoryRef.current = [];
    previousHistorySnapshotRef.current = historySnapshot;
    syncHistoryAvailability();
  }, [historySnapshot, syncHistoryAvailability]);

  // Keep a quiet local recovery copy without interrupting the workspace.
  useEffect(() => {
    lastWrittenDraftRef.current = null;
  }, [draftKey]);

  const draftSnapshot = useMemo(
    () => JSON.stringify({
      fretboards,
      activeFretboardId,
      grid: fretboards[0]?.grid,
      columnCount,
      instrument: fretboards[0]?.instrument,
      tuningId: fretboards[0]?.tuningId,
      bpm,
      timeSignature,
      noteDivision,
      noteLength,
    }),
    [fretboards, activeFretboardId, columnCount, bpm, timeSignature, noteDivision, noteLength],
  );

  const editorSnapshotValue = useMemo(
    () => ({
      draftSnapshot,
      visualTabGrid,
      visualTabBarNames,
      advancedAlphaTex,
      scoreContent: alphaTabScore?.content ?? null,
      compositionTitle,
    }),
    [advancedAlphaTex, alphaTabScore?.content, compositionTitle, draftSnapshot, visualTabBarNames, visualTabGrid],
  );
  const editorSnapshot = useMemo(
    () => JSON.stringify(editorSnapshotValue),
    [editorSnapshotValue],
  );

  useEffect(() => {
    const editorId = `tab:${selectedSongId || "solo"}`;
    if (cleanEditorSnapshotRef.current === null) {
      cleanEditorSnapshotRef.current = editorSnapshot;
      skipDirtyCheckRef.current = false;
      return;
    }
    if (skipDirtyCheckRef.current) {
      cleanEditorSnapshotRef.current = editorSnapshot;
      skipDirtyCheckRef.current = false;
      window.dispatchEvent(new CustomEvent("production-studio:dirty-state", {
        detail: { editorId, dirty: false },
      }));
      return;
    }
    window.dispatchEvent(new CustomEvent("production-studio:dirty-state", {
      detail: {
        editorId,
        dirty: cleanEditorSnapshotRef.current !== editorSnapshot,
      },
    }));
  }, [editorSnapshot, selectedSongId]);

  const markEditorClean = useCallback((savedTitle?: string) => {
    cleanEditorSnapshotRef.current = JSON.stringify(savedTitle
      ? { ...editorSnapshotValue, compositionTitle: savedTitle }
      : editorSnapshotValue);
    skipDirtyCheckRef.current = false;
    window.dispatchEvent(new CustomEvent("production-studio:dirty-state", {
      detail: {
        editorId: `tab:${selectedSongId || "solo"}`,
        dirty: false,
      },
    }));
  }, [editorSnapshotValue, selectedSongId]);

  useEffect(() => {
    if (lastWrittenDraftRef.current === draftSnapshot) return;
    const timer = window.setTimeout(() => {
      writeStored(draftKey, JSON.parse(draftSnapshot));
      lastWrittenDraftRef.current = draftSnapshot;
    }, 800);
    return () => window.clearTimeout(timer);
  }, [draftSnapshot, draftKey]);

  // Studio exit confirmation saves the current composition and its local recovery draft.
  useEffect(() => {
    const flushDraft = () => {
      writeStored(draftKey, JSON.parse(draftSnapshot));
      lastWrittenDraftRef.current = draftSnapshot;
      toast.success("Tab draft saved locally");
    };
    const handleSaveRequest = (event: Event) => {
      flushDraft();
      const promises = (event as CustomEvent<{ promises?: Promise<void>[] }>).detail?.promises;
      if (!promises || !selectedSongId) return;
      if (activeContentKind === "score" && alphaTabScore) {
        promises.push(saveAlphaTabScore(true));
      } else if (activeContentKind === "grid") {
        promises.push(saveToSongPartiture(true));
      }
    };
    window.addEventListener("production-studio:save-request", handleSaveRequest);
    return () => window.removeEventListener("production-studio:save-request", handleSaveRequest);
  }, [activeContentKind, alphaTabScore, draftKey, draftSnapshot, selectedSongId]);

  function addBar() {
    setFretboards((current) =>
      current.map((fb) => ({
        ...fb,
        grid: fb.grid.map((row) => ({
          ...row,
          cells: [...row.cells, ...Array.from({ length: measureSteps }, () => "-")],
        })),
      }))
    );
    setColumnCount((current) => current + measureSteps);
  }

  function removeBar() {
    const targetSteps = Math.max(
      measureSteps,
      (Math.ceil(gridStepCount / measureSteps) - 1) * measureSteps,
    );
    setFretboards((current) =>
      current.map((fb) => ({
        ...fb,
        grid: fb.grid.map((row) => ({ ...row, cells: row.cells.slice(0, targetSteps) })),
      }))
    );
    setColumnCount(targetSteps);
  }

  function clearGrid() {
    setFretboards((current) =>
      current.map((fb) => ({
        ...fb,
        grid: fb.grid.map((row) => ({
          ...row,
          cells: row.cells.map(() => "-"),
        })),
      }))
    );
    toast.message("Grid cleared");
  }

  function restartFromBeginning() {
    setPlayhead(0);
    if (!isPlaying) {
      setIsPlaying(true);
    }
  }

  function jumpPlayhead(delta: number) {
    const total = fretboards[0]?.grid[0]?.cells.length ?? columnCount;
    setPlayhead((current) => {
      const base = current < 0 ? 0 : current;
      return Math.max(0, Math.min(total - 1, base + delta));
    });
  }

  function duplicateMeasure() {
    if (playhead < 0) {
      toast.error("Move playhead to a measure first by playing or scrubbing");
      return;
    }
    const measureStart = Math.floor(playhead / measureSteps) * measureSteps;
    setFretboards((current) =>
      current.map((fb) => {
        const nextGrid = fb.grid.map((row) => {
          const cells = [...row.cells];
          const measure = cells.slice(measureStart, measureStart + measureSteps);
          while (measure.length < measureSteps) measure.push("-");
          cells.splice(measureStart + measureSteps, 0, ...measure);
          return { ...row, cells };
        });
        return { ...fb, grid: nextGrid };
      })
    );
    setColumnCount((current) => current + measureSteps);
    toast.success(`Duplicated bar ${Math.floor(playhead / measureSteps) + 1}`);
  }

  function insertChord(chord: string) {
    const targetFb = activeFretboard;
    const shape = getChordShape(chord, targetFb.instrument === "Bass");
    if (!shape) {
      toast.error(`No ${targetFb.instrument === "Bass" ? "bass" : "guitar"} shape for ${chord}`);
      return;
    }
    const start = playhead >= 0 ? playhead : 0;
    if (playhead < 0) {
      toast.message(`No playhead — inserting ${chord} at step 1`);
    }
    setFretboards((current) =>
      current.map((fb) => {
        if (fb.id !== targetFb.id) return fb;
        const nextGrid = fb.grid.map((row, rowIdx) => {
          const fret = shape[rowIdx];
          if (fret === undefined || fret < 0) return row;
          const cells = [...row.cells];
          cells[start] = String(fret);
          return { ...row, cells };
        });
        return { ...fb, grid: nextGrid };
      })
    );
    toast.success(`Inserted ${chord} into ${targetFb.name} at step ${start + 1}`);
  }

  function loadPartiture(partiture: MusicPartitureRecord, options?: { autoLoaded?: boolean }) {
    if (partiture.format === ALPHATAB_SCORE_FORMAT) {
      const score = decodeAlphaTabScore(partiture.content);
      if (!score) {
        toast.error(t("tab.scoreLoadError"));
        return;
      }

      skipDirtyCheckRef.current = true;
      setActiveContentKind("score");
      setAlphaTabScore({
        ...score,
        content: partiture.content,
        key: crypto.randomUUID(),
      });
      setAlphaTabScoreLoaded(false);
      setAlphaTabAsciiPreview("");
      setIsTabNotesEditorOpen(false);
      setVisualTabGrid(createEmptyVisualTabGrid(stepsPerBar(timeSignatureRef.current, 16) * 2));
      setVisualTabBarNames(["", ""]);
      setVisualTabGridEdited(false);
      setRenderedTabNotesSource(null);
      setRenderedTabNotesTitle(null);
      const sourceIsAlphaTex = score.fileName.toLowerCase().endsWith(".atex");
      const sourceText = sourceIsAlphaTex ? new TextDecoder().decode(score.bytes) : "";
      setIsAdvancedAlphaTexOpen(sourceIsAlphaTex);
      setAdvancedAlphaTex(sourceText);
      setRenderedAdvancedAlphaTex(sourceIsAlphaTex ? sourceText : null);
      setAlphaTexDiagnostics([]);
      setActiveAlphaTabPartitureId(partiture.id);
      setActivePartitureId(partiture.id);
      setCompositionTitle(partiture.title);
      toast.success(t("tab.scoreLoaded"));
      return;
    }

    const composition = partiture.format === FRETBOARD_COMPOSITION_FORMAT
      ? parseFretboardComposition(partiture.content)
      : null;

    if (partiture.format === FRETBOARD_COMPOSITION_FORMAT && !composition) {
      if (!options?.autoLoaded) {
        toast.error(`Could not load "${partiture.title}" — its composition data is invalid`);
      }
      return;
    }

    skipDirtyCheckRef.current = true;
    setActiveContentKind("grid");
    setAlphaTabScore(null);
    setAlphaTabScoreLoaded(false);
    setAlphaTabAsciiPreview("");
    setActiveAlphaTabPartitureId(null);
    if (composition) {
      if (composition.fretboards && composition.fretboards.length > 0) {
        const loadedFretboards = composition.fretboards.map((fb, idx) => {
          const targetStrings = trackStringRows(fb.instrument, fb.tuningId);
          return {
            ...fb,
            id: fb.id || `fretboard-${idx + 1}`,
            name: fb.name || `Fretboard ${idx + 1} (${fb.instrument})`,
            grid: reconcileTabGridRows(
              fb.grid,
              targetStrings.map((s) => s.label),
              composition.columnCount,
            ),
          };
        });
        setFretboards(loadedFretboards);
        setActiveFretboardId(loadedFretboards[0]?.id ?? "fretboard-1");
      } else {
        const targetStrings = trackStringRows(composition.instrument, composition.tuningId);
        const reconciled = reconcileTabGridRows(
          composition.grid,
          targetStrings.map((string) => string.label),
          composition.columnCount,
        );
        const singleFb: FretboardTrack = {
          id: "fretboard-1",
          name: `Fretboard 1 (${composition.instrument})`,
          instrument: composition.instrument,
          tuningId: composition.tuningId,
          grid: reconciled,
        };
        setFretboards([singleFb]);
        setActiveFretboardId("fretboard-1");
      }

      setBpm(composition.bpm);
      setTimeSignature(composition.timeSignature);
      setNoteDivision(composition.noteDivision);
      setNoteLength(composition.noteLength);
      setColumnCount(composition.columnCount);
    } else {
      const legacyInstrument = partiture.instrument === "bass" ? "Bass" : "Steel";
      const legacyTuningOptions = legacyInstrument === "Bass" ? BASS_TUNINGS : GUITAR_TUNINGS;
      const legacyTuning = legacyTuningOptions[0];
      const parsed = parseAsciiTab(partiture.content, stringsFromTuning(legacyTuning));
      if (!parsed) {
        if (!options?.autoLoaded) {
          toast.error("Could not parse this partiture as ASCII tab");
        }
        return;
      }
      const singleFb: FretboardTrack = {
        id: "fretboard-1",
        name: `Fretboard 1 (${legacyInstrument})`,
        instrument: legacyInstrument,
        tuningId: legacyTuning.id,
        grid: parsed,
      };
      setFretboards([singleFb]);
      setActiveFretboardId("fretboard-1");
      setTimeSignature({ numerator: 4, denominator: 4 });
      setNoteDivision(16);
      setNoteLength(100);
      setColumnCount(parsed[0]?.cells.length || 16);
    }

    setActivePartitureId(partiture.id);
    setCompositionTitle(partiture.title);
    if (options?.autoLoaded) {
      toast.success(`Auto-loaded last saved composition: "${partiture.title}"`);
    } else {
      toast.success(`Loaded "${partiture.title}"`);
    }
  }

  async function copyAsciiPreview() {
    try {
      await navigator.clipboard.writeText(asciiPreview);
      toast.success("ASCII tab copied to clipboard");
    } catch {
      toast.error("Could not copy — select the preview text manually");
    }
  }

  function importPastedAscii() {
    if (!pastedAscii.trim()) {
      toast.error("Paste ASCII tab text first");
      return;
    }
    const targetFb = activeFretboard;
    const parsed = targetFb.instrument === "Drums"
      ? null
      : parseAsciiTab(pastedAscii, trackStringRows(targetFb.instrument, targetFb.tuningId));
    if (!parsed) {
      toast.error("Could not parse pasted text as ASCII tab (expected e.g. 'e |...|')");
      return;
    }
    setFretboards((current) =>
      current.map((fb) => (fb.id === targetFb.id ? { ...fb, grid: parsed } : fb))
    );
    setColumnCount(parsed[0].cells.length);
    setMultiTracks([]);
    setIsAsciiPreviewOpen(false);
    toast.success(`Pasted ASCII tab imported into ${targetFb.name}`);
  }

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setIsAsciiPreviewOpen(true);
        toast.message("Clipboard is empty — paste your ASCII tab below");
        return;
      }
      setPastedAscii(text);
      const targetFb = activeFretboard;
      const parsed = targetFb.instrument === "Drums"
        ? null
        : parseAsciiTab(text, trackStringRows(targetFb.instrument, targetFb.tuningId));
      if (!parsed) {
        setIsAsciiPreviewOpen(true);
        toast.error("Clipboard text is not valid ASCII tab — review it below and import manually");
        return;
      }
      setFretboards((current) =>
        current.map((fb) => (fb.id === targetFb.id ? { ...fb, grid: parsed } : fb))
      );
      setColumnCount(parsed[0].cells.length);
      setMultiTracks([]);
      setIsAsciiPreviewOpen(false);
      toast.success(`ASCII tab pasted from clipboard into ${targetFb.name}`);
    } catch {
      setIsAsciiPreviewOpen(true);
      toast.message("Clipboard read blocked — paste your ASCII tab below");
    }
  }

  const exportAsciiTab = () => {
    downloadBlob("tab-export.txt", asciiPreview, "text/plain");
    toast.success("Tab exported as ASCII text");
  };

  function runScoreExport(action: (() => void) | undefined) {
    setIsExportMenuOpen(false);
    action?.();
  }

  async function exportAlphaTabWav() {
    if (!canExportAlphaTabScore || !alphaTabExportActions || isExportingWav) return;
    setIsExportMenuOpen(false);
    setIsExportingWav(true);
    try {
      await alphaTabExportActions.wav();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(`${t("tab.scoreExportError")}: ${message}`);
    } finally {
      setIsExportingWav(false);
    }
  }

  async function handleAlphaTabScoreImport(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    try {
      if (file.size > MAX_ALPHATAB_SCORE_BYTES) {
        toast.error(t("tab.scoreFileTooLarge"));
        return;
      }

      const bytes = new Uint8Array(await file.arrayBuffer());
      const encoded = encodeAlphaTabScore(file.name, bytes);
      setAlphaTabScore({
        fileName: file.name,
        bytes,
        content: encoded,
        key: crypto.randomUUID(),
      });
      setAlphaTabScoreLoaded(false);
      setAlphaTabAsciiPreview("");
      setIsTabNotesEditorOpen(false);
      setVisualTabGrid(createEmptyVisualTabGrid(visualTabStepsPerBar * 2));
      setVisualTabBarNames(["", ""]);
      setVisualTabGridEdited(false);
      setRenderedTabNotesSource(null);
      setRenderedTabNotesTitle(null);
      const sourceIsAlphaTex = file.name.toLowerCase().endsWith(".atex");
      const sourceText = sourceIsAlphaTex ? new TextDecoder().decode(bytes) : "";
      setIsAdvancedAlphaTexOpen(sourceIsAlphaTex);
      setAdvancedAlphaTex(sourceText);
      setRenderedAdvancedAlphaTex(sourceIsAlphaTex ? sourceText : null);
      setAlphaTexDiagnostics([]);
      setActiveContentKind("score");
      setActiveAlphaTabPartitureId(null);
      setActivePartitureId(null);
      setCompositionTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 100));
      toast.success(t("tab.scoreLoaded"));
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      toast.error(
        message.startsWith("Unsupported")
          ? t("tab.scoreUnsupported")
          : `${t("tab.scoreLoadError")}: ${message}`,
      );
    } finally {
      input.value = "";
    }
  }

  function changeVisualTabTimeSignature(next: TimeSignature) {
    const nextStepsPerBar = stepsPerBar(next, 16);
    const hasNotes = visualTabGrid.some((row) => row.some((fret) => fret !== ""));
    const nextBarCount = hasNotes
      ? Math.max(visualTabBarCount, Math.ceil(visualTabStepCount / nextStepsPerBar))
      : visualTabBarCount;
    const nextStepCount = nextBarCount * nextStepsPerBar;

    setVisualTabGrid((current) =>
      current.map((row) => Array.from({ length: nextStepCount }, (_, index) => row[index] ?? "")),
    );
    setVisualTabBarNames((current) =>
      Array.from({ length: nextBarCount }, (_, index) => current[index] ?? ""),
    );
    setTimeSignature(next);
    setVisualTabGridEdited(true);
  }

  function startNewTab() {
    setAlphaTabScore(null);
    setAlphaTabScoreLoaded(false);
    setAlphaTabAsciiPreview("");
    setActiveAlphaTabPartitureId(null);
    setActivePartitureId(null);
    setActiveContentKind("score");
    setFretboards([createDefaultFretboard(visualTabStepsPerBar * 2)]);
    setActiveFretboardId("fretboard-1");
    setColumnCount(visualTabStepsPerBar * 2);
    setVisualTabBarNames(["", ""]);
    setVisualTabGridEdited(false);
    setRenderedTabNotesSource(null);
    setRenderedTabNotesTitle(null);
    setIsTabNotesEditorOpen(true);
    setIsAdvancedAlphaTexOpen(false);
    setAdvancedAlphaTex("");
    setRenderedAdvancedAlphaTex(null);
    setAlphaTexDiagnostics([]);
    setCompositionTitle(activeSongTitle);
  }

  const renderTabNotes = useCallback(() => {
    if (!tabNotesSource.trim()) {
      if (visualTabGridEdited && renderedTabNotesSource) {
        setAlphaTabScore(null);
        setAlphaTabScoreLoaded(false);
        setAlphaTabAsciiPreview("");
        setRenderedTabNotesSource("");
        setRenderedTabNotesTitle(compositionTitle.trim() || activeSongTitle);
        setAdvancedAlphaTex("");
        setRenderedAdvancedAlphaTex(null);
      }
      return;
    }

    try {
      const title = compositionTitle.trim() || activeSongTitle;
      const alphaTexSource = visualTabTracksToAlphaTex(visualScoreTracks, title, {
        bpm,
        timeSignature,
        barNames: visualTabBarNames,
      });
      const fileName = tabTitleToAlphaTexFileName(title);
      const bytes = new TextEncoder().encode(alphaTexSource);
      const content = encodeAlphaTabScore(fileName, bytes);
      setAlphaTabScore({ fileName, bytes, content, key: crypto.randomUUID() });
      setAlphaTabScoreLoaded(false);
      setAlphaTabAsciiPreview("");
      setRenderedTabNotesSource(tabNotesRenderKey);
      setRenderedTabNotesTitle(title);
      setAdvancedAlphaTex(alphaTexSource);
      setRenderedAdvancedAlphaTex(alphaTexSource);
      setAlphaTexDiagnostics([]);
      setActiveContentKind("score");
      setActivePartitureId(activeAlphaTabPartitureId);
      setIsTabNotesEditorOpen(true);
      setCompositionTitle(title);
    } catch {
      toast.error(t("tab.scoreNotesInvalid"));
    }
  }, [
    activeAlphaTabPartitureId,
    activeSongTitle,
    bpm,
    compositionTitle,
    renderedTabNotesSource,
    tabNotesRenderKey,
    tabNotesSource,
    timeSignature,
    t,
    visualTabGridEdited,
    visualTabBarNames,
    visualScoreTracks,
  ]);

  const renderAdvancedAlphaTex = useCallback(async () => {
    const renderSequence = ++advancedRenderSequenceRef.current;
    if (!advancedAlphaTex.trim()) {
      setAlphaTexDiagnostics([t("tab.scoreAlphaTexEmpty")]);
      return;
    }

    try {
      const { importer, Settings } = await import("@coderline/alphatab");
      if (renderSequence !== advancedRenderSequenceRef.current) return;
      const parser = new importer.AlphaTexImporter();
      parser.initFromString(advancedAlphaTex, new Settings());
      let parsedScore: ReturnType<typeof parser.readScore> | null = null;
      let parseError: unknown;
      try {
        parsedScore = parser.readScore();
      } catch (error) {
        parseError = error;
      }
      const diagnosticBags = [
        parser.lexerDiagnostics,
        parser.parserDiagnostics,
        parser.semanticDiagnostics,
      ];
      const diagnostics = diagnosticBags.flatMap((bag) => bag.items.map((item) =>
        `${item.start ? `Line ${item.start.line}, column ${item.start.col}: ` : ""}${item.message}`,
      ));
      if (parseError && diagnostics.length === 0 && parseError instanceof Error) {
        diagnostics.push(parseError.message);
      }
      if (renderSequence !== advancedRenderSequenceRef.current) return;
      setAlphaTexDiagnostics(diagnostics);
      if (parseError || diagnosticBags.some((bag) => bag.hasErrors) || !parsedScore) return;

      const title = parsedScore.title.trim() || compositionTitle.trim() || activeSongTitle;
      const fileName = tabTitleToAlphaTexFileName(title);
      const bytes = new TextEncoder().encode(advancedAlphaTex);
      const content = encodeAlphaTabScore(fileName, bytes);
      setAlphaTabScore({ fileName, bytes, content, key: crypto.randomUUID() });
      setAlphaTabScoreLoaded(false);
      setAlphaTabAsciiPreview("");
      setRenderedAdvancedAlphaTex(advancedAlphaTex);
      setActiveContentKind("score");
      setActivePartitureId(activeAlphaTabPartitureId);
      setCompositionTitle(title);
    } catch (error) {
      if (renderSequence !== advancedRenderSequenceRef.current) return;
      const message = error instanceof Error ? error.message : t("tab.scoreLoadError");
      setAlphaTexDiagnostics([message]);
    }
  }, [activeAlphaTabPartitureId, activeSongTitle, advancedAlphaTex, compositionTitle, t]);

  useEffect(() => {
    if (!isTabNotesEditorOpen || (!tabNotesSource.trim() && !visualTabGridEdited)) return;
    const timeout = window.setTimeout(renderTabNotes, 300);
    return () => window.clearTimeout(timeout);
  }, [
    activeSongTitle,
    compositionTitle,
    isTabNotesEditorOpen,
    renderTabNotes,
    tabNotesSource,
    visualTabGridEdited,
  ]);

  useEffect(() => {
    if (!isAdvancedAlphaTexOpen) return;
    const timeout = window.setTimeout(() => void renderAdvancedAlphaTex(), 300);
    return () => {
      window.clearTimeout(timeout);
      advancedRenderSequenceRef.current += 1;
    };
  }, [isAdvancedAlphaTexOpen, renderAdvancedAlphaTex]);

  async function saveToSongPartiture(reportFailure = false) {
    if (!selectedSongId) {
      const error = new Error("Select an active song in Production Studio first");
      toast.error(error.message);
      if (reportFailure) throw error;
      return;
    }

    if (savingComposition) {
      if (reportFailure) throw new Error("A composition save is already in progress");
      return;
    }

    const currentPartiture = savedPartitures.find((partiture) => partiture.id === activePartitureId);
    const primaryFb = fretboards[0] || activeFretboard;
    const partitureInstrument = primaryFb.instrument === "Bass" ? "bass" : "guitar";
    const slot = currentPartiture?.instrument === partitureInstrument
      ? currentPartiture.slot
      : Math.max(0, ...savedPartitures
          .filter((partiture) => partiture.instrument === partitureInstrument)
          .map((partiture) => partiture.slot)) + 1;
    const title = compositionTitle.trim() || currentPartiture?.title || `${primaryFb.instrument} composition ${new Date().toLocaleDateString()}`;
    const composition: FretboardComposition = {
      version: 2,
      instrument: primaryFb.instrument,
      tuningId: primaryFb.tuningId,
      bpm,
      timeSignature,
      noteDivision,
      noteLength,
      columnCount: primaryFb.grid[0]?.cells.length ?? columnCount,
      grid: primaryFb.grid,
      fretboards,
    };

    setSavingComposition(true);
    let compositionWasPersisted = false;
    try {
      const payload = {
        instrument: partitureInstrument,
        slot,
        title,
        content: JSON.stringify(composition),
        format: FRETBOARD_COMPOSITION_FORMAT,
      };
      const result = currentPartiture
        ? await updatePartiture(currentPartiture.id, payload)
        : await createPartiture(selectedSongId, payload);
      compositionWasPersisted = true;
      setActivePartitureId(result.partiture.id);
      setCompositionTitle(result.partiture.title);
      markEditorClean(result.partiture.title);
      const refreshed = await fetchPartitures(selectedSongId);
      setSavedPartitures(refreshed.partitures);
      toast.success(currentPartiture ? "Composition progress saved" : "Composition saved to this song");
    } catch (error) {
      toast.error((error as Error).message);
      if (reportFailure && !compositionWasPersisted) throw error;
    } finally {
      setSavingComposition(false);
    }
  }

  async function saveAlphaTabScore(reportFailure = false) {
    if (!selectedSongId || !alphaTabScore || savingComposition) {
      if (reportFailure) throw new Error(t("tab.scoreSaveError"));
      return;
    }

    let scoreWasPersisted = false;
    setSavingComposition(true);
    try {
      const { partitures } = await fetchPartitures(selectedSongId);
      setSavedPartitures(partitures);
      const scorePartitures = partitures
        .filter((partiture) => partiture.instrument === "score")
        .sort((left, right) => {
          const leftTime = new Date(left.updatedAt || left.createdAt).getTime();
          const rightTime = new Date(right.updatedAt || right.createdAt).getTime();
          return rightTime - leftTime;
        });
      const currentPartiture = scorePartitures.find((partiture) => partiture.id === activeAlphaTabPartitureId)
        ?? scorePartitures[0];
      const slot = currentPartiture?.slot ?? 0;
      const title = compositionTitle.trim() || currentPartiture?.title || activeSongTitle;
      const payload = {
        instrument: "score",
        slot,
        title,
        content: alphaTabScore.content,
        format: ALPHATAB_SCORE_FORMAT,
      };
      const result = currentPartiture
        ? await updatePartiture(currentPartiture.id, payload)
        : await createPartiture(selectedSongId, payload);
      scoreWasPersisted = true;
      const deleteResults = await Promise.allSettled(
        scorePartitures
          .filter((partiture) => partiture.id !== result.partiture.id)
          .map((partiture) => deletePartiture(partiture.id)),
      );
      setActiveAlphaTabPartitureId(result.partiture.id);
      setActivePartitureId(result.partiture.id);
      setCompositionTitle(result.partiture.title);
      markEditorClean(result.partiture.title);
      const refreshed = await fetchPartitures(selectedSongId);
      setSavedPartitures(refreshed.partitures);
      if (deleteResults.some((result) => result.status === "rejected")) {
        toast.error(t("tab.scoreSaveCleanupError"));
      } else {
        toast.success(currentPartiture ? t("tab.scoreProgressSaved") : t("tab.scoreSaved"));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const errorLabel = scoreWasPersisted ? t("tab.scoreSavedRefreshError") : t("tab.scoreSaveError");
      toast.error(`${errorLabel}: ${message}`);
      if (reportFailure && !scoreWasPersisted) throw error;
    } finally {
      setSavingComposition(false);
    }
  }

  const handleTrackSelect = (trackIdx: number) => {
    const selected = multiTracks[trackIdx];
    if (!selected) return;
    setActiveTrackIndex(trackIdx);
    const existingFb = fretboards.find((fb) => fb.name === selected.name);
    if (existingFb) {
      setActiveFretboardId(existingFb.id);
    } else {
      const tuningOptions = trackTuningOptions(selected.instrument);
      const tuning = tuningOptions.find((preset) => preset.id === selected.tuningId) ?? tuningOptions[0];
      const tuningId = selected.instrument === "Drums" ? DRUM_TRACK_ID : tuning.id;
      const newFb: FretboardTrack = {
        id: `fretboard-track-${selected.index + 1}`,
        name: selected.name,
        instrument: selected.instrument,
        tuningId,
        grid: reconcileTabGridRows(
          selected.grid,
          trackStringRows(selected.instrument, tuningId).map((string) => string.label),
          selected.grid[0]?.cells.length || 16,
        ),
      };
      setFretboards((current) => [...current, newFb]);
      setActiveFretboardId(newFb.id);
    }
    toast.info(`Switched to: ${selected.name}`);
  };

  const handleImport = async (fileList: FileList | null) => {
    if (!fileList?.[0]) return;
    const file = fileList[0];

    if (file.name.toLowerCase().endsWith(".gp5")) {
      toast.error("Guitar Pro (.gp5) is binary. Please export to MIDI (.mid) or ASCII tab (.txt) first.");
      return;
    }

    if (file.name.toLowerCase().endsWith(".mid") || file.name.toLowerCase().endsWith(".midi")) {
      try {
        const buffer = await file.arrayBuffer();
        const parsedMidi = parseMidiFile(buffer);
        
        if (parsedMidi.bpm > 0) {
          setBpm(parsedMidi.bpm);
        }

        const validTracks = parsedMidi.tracks.filter((t) => t.notes.length > 0);

        if (validTracks.length === 0) {
          toast.error("No MIDI note events found in file.");
          return;
        }

        const convertedTracks: MultiTrackItem[] = validTracks.map((t, idx) => {
          // Detect if track is bass
          const isBassTrack = t.name.toLowerCase().includes("bass") || t.notes.some((n) => n.note < 40);
          const trackInstrument: InstrumentType = isBassTrack ? "Bass" : "Steel";
          const trackTuning = isBassTrack ? BASS_TUNINGS[0] : GUITAR_TUNINGS[0];
          const trackStrings = stringsFromTuning(trackTuning);
          
          const trackGrid = convertTrackToGrid(t, trackStrings, parsedMidi.ppq);
          return {
            index: idx,
            name: t.name || `Track ${idx + 1}`,
            notesCount: t.notes.length,
            instrument: trackInstrument,
            tuningId: trackTuning.id,
            grid: trackGrid,
          };
        });

        const newFretboards: FretboardTrack[] = convertedTracks.map((t) => ({
          id: `fretboard-${t.index + 1}`,
          name: t.name,
          instrument: t.instrument,
          tuningId: t.tuningId,
          grid: t.grid,
        }));

        setActiveContentKind("grid");
        setAlphaTabScore(null);
        setAlphaTabScoreLoaded(false);
        setAlphaTabAsciiPreview("");
        setActiveAlphaTabPartitureId(null);
        setActivePartitureId(null);
        setCompositionTitle("");
        setMultiTracks(convertedTracks);
        setActiveTrackIndex(0);
        setFretboards(newFretboards);
        setActiveFretboardId(newFretboards[0]?.id ?? "fretboard-1");
        setColumnCount(convertedTracks[0].grid[0]?.cells.length || 64);

        toast.success(
          `MIDI imported! Loaded ${convertedTracks.length} fretboard${
            convertedTracks.length > 1 ? "s" : ""
          } · ${parsedMidi.bpm} BPM`
        );
        return;
      } catch (err) {
        toast.error(`MIDI parse failed: ${(err as Error).message}`);
        return;
      }
    }

    const text = await file.text();
    const primaryFb = activeFretboard;
    const parsed = primaryFb.instrument === "Drums"
      ? null
      : parseAsciiTab(text, trackStringRows(primaryFb.instrument, primaryFb.tuningId));
    if (parsed) {
      setActiveContentKind("grid");
      setAlphaTabScore(null);
      setAlphaTabScoreLoaded(false);
      setAlphaTabAsciiPreview("");
      setActiveAlphaTabPartitureId(null);
      setActivePartitureId(null);
      setCompositionTitle("");
      setFretboards((current) =>
        current.map((fb) => (fb.id === primaryFb.id ? { ...fb, grid: parsed } : fb))
      );
      setColumnCount(parsed[0].cells.length);
      setMultiTracks([]);
      toast.success("ASCII tab imported");
    } else {
      toast.error("Unsupported tab format. Please upload MIDI (.mid) or ASCII text tab.");
    }
  };

  return (
    <div className="space-y-4 animate-fade-up">
      <GlassSurface className="panel glass-shine space-y-3 rounded-[1.75rem] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div>
              <div className="eyebrow">{t("tab.scoreViewer")}</div>
              <p className="mt-1 text-xs text-[var(--color-sand-2)]">{t("tab.scoreTabNotesHint")}</p>
              <p className="mt-1 text-[10px] text-[var(--color-sand-2)]">{t("tab.scoreFormats")}</p>
            </div>
            {activeContentKind === "score" && isTabNotesEditorOpen && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 rounded-xl border border-white/10 px-2 py-1 text-xs">
                  <span>{bpm} {t("tab.scoreBpm")}</span>
                  <input
                    type="range"
                    min={20}
                    max={300}
                    step={1}
                    value={bpm}
                    onChange={(event) => setBpm(Number(event.target.value))}
                    className="w-24 accent-[var(--color-brass)]"
                    aria-label={t("tab.scoreBpm")}
                  />
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-white/10 px-2 py-1 text-xs">
                  <span>{t("tab.scoreTimeSignature")}</span>
                  <select
                    value={`${timeSignature.numerator}/${timeSignature.denominator}`}
                    onChange={(event) => {
                      const next = TIME_SIGNATURES.find(
                        (signature) => `${signature.numerator}/${signature.denominator}` === event.target.value,
                      );
                      if (next) changeVisualTabTimeSignature(next);
                    }}
                    className="field py-1 text-xs font-bold"
                    aria-label={t("tab.scoreTimeSignature")}
                  >
                    {TIME_SIGNATURES.map((signature) => (
                      <option
                        key={`${signature.numerator}/${signature.denominator}`}
                        value={`${signature.numerator}/${signature.denominator}`}
                      >
                        {signature.numerator}/{signature.denominator}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>
          <input
            ref={scoreFileInputRef}
            type="file"
            accept=".gp,.gp3,.gp4,.gp5,.gp6,.gp7,.gp8,.gpx,.musicxml,.mxl,.capx,.atex"
            className="hidden"
            onChange={(event) => void handleAlphaTabScoreImport(event)}
            aria-label={t("tab.scoreImport")}
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAsciiPreviewOpen(true)}
              className="glass-pill px-3 py-2 text-xs font-bold"
              aria-haspopup="dialog"
            >
              <Eye className="mr-1 inline h-3.5 w-3.5" />
              {t("tab.scorePreviewAscii")}
            </button>
            <button
              type="button"
              onClick={() => scoreFileInputRef.current?.click()}
              className="glass-pill px-3 py-2 text-xs font-bold"
            >
              <Music className="mr-1 inline h-3.5 w-3.5" />
              {t("tab.scoreImport")}
            </button>
            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setIsExportMenuOpen((current) => !current)}
                className="glass-pill px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
                disabled={activeContentKind === "score" && !canExportAlphaTabScore}
                aria-haspopup="menu"
                aria-expanded={isExportMenuOpen}
              >
                <Download className="mr-1 inline h-3.5 w-3.5" />
                {t("tab.export")}
              </button>
              {isExportMenuOpen && (
                <div
                  role="menu"
                  aria-label={t("tab.export")}
                  className="absolute right-0 z-30 mt-2 min-w-48 rounded-xl border border-white/10 bg-[var(--color-modal-surface)] p-1.5 shadow-2xl"
                >
                  {activeContentKind === "grid" ? (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runScoreExport(exportAsciiTab)}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition hover:bg-white/10"
                      >
                        {t("tab.scoreExportAscii")}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runScoreExport(handleExportMidi)}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition hover:bg-white/10"
                      >
                        {t("tab.scoreExportMidi")}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runScoreExport(exportAsciiTab)}
                        disabled={!alphaTabAsciiPreview}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t("tab.scoreExportAscii")}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runScoreExport(alphaTabExportActions?.guitarPro)}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition hover:bg-white/10"
                      >
                        {t("tab.scoreExportGp")}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runScoreExport(alphaTabExportActions?.alphaTex)}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition hover:bg-white/10"
                      >
                        {t("tab.scoreExportTex")}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runScoreExport(alphaTabExportActions?.musicXml)}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition hover:bg-white/10"
                      >
                        {t("tab.scoreExportMusicXml")}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runScoreExport(alphaTabExportActions?.midi)}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition hover:bg-white/10"
                      >
                        {t("tab.scoreExportMidi")}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void exportAlphaTabWav()}
                        disabled={isExportingWav}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isExportingWav ? t("tab.scoreExporting") : t("tab.scoreExportWav")}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            {activeContentKind === "score" && (
              <button
                type="button"
                onClick={() => void saveAlphaTabScore()}
                disabled={scoreSaveDisabled}
                className="glass-pill px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
                title={selectedSongId ? t("tab.scoreSave") : t("tab.scoreSaveSelectSong")}
              >
                <Save className="mr-1 inline h-3.5 w-3.5 text-[var(--color-brass)]" />
                {savingComposition ? t("tab.scoreSaving") : t("tab.scoreSave")}
              </button>
            )}
            <button
              type="button"
              onClick={startNewTab}
              className="glass-pill px-3 py-2 text-xs font-bold"
              style={{ borderColor: "var(--studio-project-accent, var(--color-border))" }}
            >
              <Plus
                className="mr-1 inline h-3.5 w-3.5"
                style={{ color: "var(--studio-project-accent, var(--color-studio-accent-text))" }}
              />
              {t("tab.scoreNewTab")}
            </button>
            {activeContentKind === "score" && alphaTabScore && (
              <button
                type="button"
                onClick={() => alphaTabPlaybackActions?.playOrStop()}
                disabled={!alphaTabScoreLoaded || !alphaTabPlaybackActions?.canPlay}
                className="glass-pill px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
                aria-pressed={alphaTabPlaybackActions?.isPlaying ?? false}
              >
                {alphaTabPlaybackActions?.isPlaying
                  ? <Square className="mr-1 inline h-3.5 w-3.5" />
                  : <Play className="mr-1 inline h-3.5 w-3.5" />}
                {alphaTabPlaybackActions?.isPlaying ? t("common.stop") : t("tab.scorePlay")}
              </button>
            )}
          </div>
        </div>
        {activeContentKind === "score" && isTabNotesEditorOpen && (
          <div
            className="space-y-3 border-t border-[var(--color-border)] pt-3"
            style={{ borderColor: "var(--studio-project-accent, var(--color-border))" }}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-[220px] flex-1">
                <div className="eyebrow">{t("tab.scoreVisualInput")}</div>
                <p className="mt-1 text-xs text-[var(--color-sand-2)]">{t("tab.scoreVisualInputHelp")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="glass-pill px-3 py-2 text-xs font-bold"
                  aria-expanded={isAdvancedAlphaTexOpen}
                  onClick={() => {
                    if (!isAdvancedAlphaTexOpen && !advancedAlphaTex.trim()) {
                      try {
                        setAdvancedAlphaTex(
                          visualTabTracksToAlphaTex(
                            visualScoreTracks,
                            compositionTitle.trim() || activeSongTitle,
                            { bpm, timeSignature, barNames: visualTabBarNames },
                          ),
                        );
                      } catch {
                        setAdvancedAlphaTex(
                          tabNotesToAlphaTex(
                            DEFAULT_TAB_NOTES,
                            compositionTitle.trim() || activeSongTitle,
                            { bpm, timeSignature, barNames: visualTabBarNames },
                          ),
                        );
                      }
                    }
                    setIsAdvancedAlphaTexOpen((current) => !current);
                    setIsTabNotesEditorOpen(false);
                  }}
                >
                  {t("tab.scoreAdvancedAlphaTex")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVisualTabGrid((current) =>
                      current.map((row) => [...row, ...Array.from({ length: visualTabStepsPerBar }, () => "")]),
                    );
                    setVisualTabBarNames((current) => [...current, ""]);
                    setVisualTabGridEdited(true);
                  }}
                  className="glass-pill px-3 py-2 text-xs font-bold"
                >
                  {t("tab.scoreAddBar")}
                </button>
                <button
                  type="button"
                  disabled={visualTabBarCount <= 1}
                  onClick={() => {
                    setVisualTabGrid((current) =>
                      current.map((row) => row.slice(0, -visualTabStepsPerBar)),
                    );
                    setVisualTabBarNames((current) => current.slice(0, -1));
                    setVisualTabGridEdited(true);
                  }}
                  className="glass-pill px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t("tab.scoreRemoveBar")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVisualTabGrid((current) => createEmptyVisualTabGrid(current[0]?.length));
                    setVisualTabGridEdited(true);
                  }}
                  className="glass-pill px-3 py-2 text-xs font-bold"
                >
                  {t("tab.scoreClearNotes")}
                </button>
              </div>
            </div>
            <div className="grid gap-3 lg:grid-cols-[12rem_minmax(0,1fr)]">
              <aside className="rounded-2xl border border-[var(--color-border)] bg-black/10 p-2">
                <div className="mb-2 flex items-center justify-between px-2 pt-1">
                  <span className="eyebrow">{t("tab.scoreInstrumentTracks")}</span>
                  <span className="text-[10px] text-[var(--color-sand-2)]">{fretboards.length}</span>
                </div>
                <div role="tablist" aria-orientation="vertical" aria-label={t("tab.scoreInstrumentTracks")} className="space-y-1">
                  {fretboards.map((track, trackIndex) => {
                    const selected = track.id === activeFretboardId;
                    return (
                      <div key={track.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          role="tab"
                          id={`instrument-tab-${track.id}`}
                          aria-selected={selected}
                          aria-controls="visual-instrument-editor"
                          tabIndex={selected ? 0 : -1}
                          className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-2 text-left text-xs font-bold transition ${
                            selected
                              ? "text-black shadow-lg"
                              : "text-[var(--color-sand-1)] hover:bg-white/5"
                          }`}
                          style={selected
                            ? { backgroundColor: "var(--studio-project-accent, var(--color-mint))" }
                            : undefined}
                          onClick={() => setActiveFretboardId(track.id)}
                          onKeyDown={(event) => {
                            if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
                            event.preventDefault();
                            const nextIndex = event.key === "Home"
                              ? 0
                              : event.key === "End"
                                ? fretboards.length - 1
                                : (trackIndex + (event.key === "ArrowDown" ? 1 : -1) + fretboards.length) % fretboards.length;
                            const nextTrack = fretboards[nextIndex];
                            if (!nextTrack) return;
                            setActiveFretboardId(nextTrack.id);
                            requestAnimationFrame(() =>
                              document.getElementById(`instrument-tab-${nextTrack.id}`)?.focus(),
                            );
                          }}
                        >
                          {track.instrument === "Drums"
                            ? <Drum className="h-4 w-4 shrink-0" />
                            : <Guitar className="h-4 w-4 shrink-0" />}
                          <span className="truncate">{track.name}</span>
                        </button>
                        {fretboards.length > 1 && (
                          <button
                            type="button"
                            className="rounded-lg p-2 text-[var(--color-sand-2)] hover:bg-white/5 hover:text-red-300"
                            onClick={() => removeFretboard(track.id)}
                            aria-label={`${t("tab.scoreRemoveInstrument")} ${track.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="glass-pill mt-2 w-full px-3 py-2 text-xs font-bold"
                  onClick={addFretboard}
                >
                  <Plus className="mr-1 inline h-3.5 w-3.5" />
                  {t("tab.scoreAddInstrument")}
                </button>
              </aside>
              <div
                id="visual-instrument-editor"
                role="tabpanel"
                aria-labelledby={`instrument-tab-${activeFretboard.id}`}
                className="min-w-0 space-y-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs text-[var(--color-sand-2)]">
                    {t("tab.scoreInstrument")}
                    <select
                      className="field ml-2 py-1 text-xs"
                      value={activeFretboard.instrument}
                      onChange={(event) =>
                        changeFretboardInstrument(activeFretboard.id, event.target.value as InstrumentType)
                      }
                    >
                      <option value="Steel">Steel Guitar</option>
                      <option value="Nylon">Nylon Guitar</option>
                      <option value="Overdrive">Overdrive Guitar</option>
                      <option value="Bass">Bass</option>
                      <option value="Drums">Drums</option>
                    </select>
                  </label>
                  {tuningOptions.length > 0 && (
                    <label className="text-xs text-[var(--color-sand-2)]">
                      {t("tab.scoreTuning")}
                      <select
                        className="field ml-2 py-1 text-xs"
                        value={activeFretboard.tuningId}
                        onChange={(event) => changeFretboardTuning(activeFretboard.id, event.target.value)}
                      >
                        {tuningOptions.map((option) => (
                          <option key={option.id} value={option.id}>{option.name}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    className={`glass-pill px-3 py-2 text-xs font-bold ${
                      previewTrackId === activeFretboard.id && isPlaying ? "glass-pill-active" : ""
                    }`}
                    aria-pressed={previewTrackId === activeFretboard.id && isPlaying}
                    onClick={() => {
                      if (isPlaying && previewTrackId === activeFretboard.id) {
                        setIsPlaying(false);
                        setPreviewTrackId(null);
                        setPlayhead(-1);
                      } else {
                        setPlayhead(-1);
                        setPreviewTrackId(activeFretboard.id);
                        setIsPlaying(true);
                      }
                    }}
                  >
                    <Headphones className="mr-1 inline h-3.5 w-3.5" />
                    {t("tab.scorePreviewInstrument")}
                  </button>
                  <button
                    type="button"
                    className="glass-pill px-3 py-2 text-xs font-bold"
                    onClick={() => duplicateFretboard(activeFretboard.id)}
                  >
                    <Copy className="mr-1 inline h-3.5 w-3.5" />
                    {t("tab.scoreDuplicateInstrument")}
                  </button>
                </div>
            <div className="visual-tab-staff-sheet">
              <table className="visual-tab-staff min-w-max">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      rowSpan={3}
                      className="visual-tab-staff-label border-r border-[var(--color-border)] px-2 text-[9px] font-black uppercase tracking-wider text-[var(--color-sand-2)]"
                    >
                      {t("tab.scoreString")}
                    </th>
                    {Array.from({ length: visualTabBarCount }, (_, barIndex) => (
                      <th
                        key={barIndex}
                        scope="colgroup"
                        colSpan={Math.min(
                          visualTabStepsPerBar,
                          visualTabStepCount - barIndex * visualTabStepsPerBar,
                        )}
                        className="visual-tab-measure-heading text-[10px] font-black uppercase tracking-widest text-[var(--color-studio-accent-text)]"
                      >
                        <div className="space-y-1 px-1 pb-1">
                          <span className="block">{t("tab.scoreBar")} {barIndex + 1}</span>
                          <input
                            type="text"
                            value={visualTabBarNames[barIndex] ?? ""}
                            maxLength={60}
                            onChange={(event) => {
                              const value = event.target.value;
                              setVisualTabBarNames((current) =>
                                current.map((name, index) => index === barIndex ? value : name),
                              );
                              setVisualTabGridEdited(true);
                            }}
                            placeholder={t("tab.scoreBarName")}
                            aria-label={`${t("tab.scoreBarName")} ${barIndex + 1}`}
                            className="field mx-auto w-28 px-2 py-1 text-center text-[10px] font-medium normal-case tracking-normal"
                          />
                        </div>
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {Array.from({ length: visualTabBeatCount }, (_, beatIndex) => (
                      <th
                        key={beatIndex}
                        scope="col"
                        colSpan={Math.min(visualTabStepsPerBeat, visualTabStepCount - beatIndex * visualTabStepsPerBeat)}
                        aria-label={`${t("tab.scoreBeat")} ${beatIndex + 1}`}
                        className={`visual-tab-beat-heading text-[10px] font-bold text-[var(--color-sand-2)] ${
                          beatIndex % Math.max(1, visualTabStepsPerBar / visualTabStepsPerBeat) === 0
                            ? "border-l-2 border-[var(--color-border)]"
                            : ""
                        }`}
                      >
                        {beatIndex + 1}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {Array.from({ length: visualTabStepCount }, (_, stepIndex) => (
                      <th
                        key={stepIndex}
                        scope="col"
                        className={`w-11 border-b border-[var(--color-stroke)] pb-2 text-center font-mono text-[9px] ${
                          stepIndex % visualTabStepsPerBeat === 0
                            ? "border-l border-[var(--color-border)] font-bold text-[var(--color-studio-accent-text)]"
                            : "text-[var(--color-sand-2)]"
                        }`}
                      >
                        {visualTabSubdivisionLabels[stepIndex % visualTabStepsPerBeat]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visualTabGrid.map((row, stringIndex) => (
                    <tr key={activeFretboard.grid[stringIndex]?.label ?? stringIndex} className="visual-tab-staff-row">
                      <th
                        scope="row"
                        className="visual-tab-staff-label border-r border-[var(--color-border)] font-mono text-sm font-bold text-[var(--color-studio-accent-text)]"
                      >
                        {activeFretboard.grid[stringIndex]?.label}
                      </th>
                      {row.map((fret, stepIndex) => (
                        <td
                          key={stepIndex}
                          className={`${
                            stepIndex % visualTabStepsPerBar === 0
                              ? "visual-tab-measure-start"
                              : stepIndex % visualTabStepsPerBeat === 0
                                ? "visual-tab-beat-start"
                                : ""
                          }`}
                        >
                          {instrument === "Drums" ? (
                            <button
                              type="button"
                              className={`visual-tab-fret ${fret ? "visual-tab-fret-filled" : ""}`}
                              aria-pressed={fret === "x"}
                              aria-label={`${activeFretboard.grid[stringIndex]?.label} · ${t("tab.scoreBar")} ${Math.floor(stepIndex / visualTabStepsPerBar) + 1} · ${t("tab.scoreStep")} ${(stepIndex % visualTabStepsPerBar) + 1}`}
                              onClick={() => {
                                setVisualTabGrid((current) =>
                                  current.map((currentRow, currentStringIndex) =>
                                    currentStringIndex === stringIndex
                                      ? currentRow.map((currentFret, currentStepIndex) =>
                                          currentStepIndex === stepIndex ? (currentFret ? "" : "x") : currentFret,
                                        )
                                      : currentRow,
                                  ),
                                );
                                setVisualTabGridEdited(true);
                              }}
                            >
                              {fret ? "●" : ""}
                            </button>
                          ) : (
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={2}
                              value={fret}
                              onChange={(event) => {
                                const value = event.target.value;
                                if (value !== "" && (!/^\d{1,2}$/.test(value) || Number(value) > 36)) return;
                                setVisualTabGrid((current) =>
                                  current.map((currentRow, currentStringIndex) =>
                                    currentStringIndex === stringIndex
                                      ? currentRow.map((currentFret, currentStepIndex) =>
                                          currentStepIndex === stepIndex ? value : currentFret,
                                        )
                                      : currentRow,
                                  ),
                                );
                                setVisualTabGridEdited(true);
                              }}
                              className={`visual-tab-fret ${fret ? "visual-tab-fret-filled" : ""}`}
                              aria-label={`${t("tab.scoreFret")} · ${t("tab.scoreString")} ${stringIndex + 1} (${activeFretboard.grid[stringIndex]?.label}) · ${t("tab.scoreBar")} ${Math.floor(stepIndex / visualTabStepsPerBar) + 1} · ${t("tab.scoreStep")} ${(stepIndex % visualTabStepsPerBar) + 1}`}
                            />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {tabNotesNeedRender && (
                <span role="status" className="text-xs text-[var(--color-studio-accent-text)]">{t("tab.scoreRenderPending")}</span>
              )}
            </div>
              </div>
            </div>
          </div>
        )}
        {activeContentKind === "score" && isAdvancedAlphaTexOpen && (
          <div className="space-y-3 border-t border-[var(--color-border)] pt-3">
            <div>
              <div className="eyebrow">{t("tab.scoreAlphaTexEditor")}</div>
              <p className="mt-1 text-xs text-[var(--color-sand-2)]">{t("tab.scoreAlphaTexHelp")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-[var(--color-sand-2)]">
                {t("tab.scoreInsertSyntax")}
                <select
                  className="field ml-2 py-1"
                  value=""
                  onChange={(event) => {
                    const snippet = event.target.value;
                    if (snippet) {
                      const input = advancedAlphaTexInputRef.current;
                      const start = input?.selectionStart ?? advancedAlphaTex.length;
                      const end = input?.selectionEnd ?? start;
                      const before = advancedAlphaTex.slice(0, start);
                      const after = advancedAlphaTex.slice(end);
                      const prefix = before && !before.endsWith("\n") ? "\n" : "";
                      const suffix = after && !snippet.endsWith("\n") ? "\n" : "";
                      const insertion = `${prefix}${snippet}${suffix}`;
                      const next = `${before}${insertion}${after}`;
                      setAdvancedAlphaTex(next);
                      requestAnimationFrame(() => {
                        input?.focus();
                        const cursor = before.length + prefix.length + snippet.length;
                        input?.setSelectionRange(cursor, cursor);
                      });
                      setAlphaTexDiagnostics([]);
                    }
                  }}
                >
                  <option value="">{t("tab.scoreChooseSyntax")}</option>
                  <option value=":8 ">{t("tab.scoreEighthNote")}</option>
                  <option value=":16 ">{t("tab.scoreSixteenthNote")}</option>
                  <option value="r ">{t("tab.scoreRest")}</option>
                  <option value={'\\chord ("Am" 0 1 2 2 0 x)\n(0.1 1.2 2.3 2.4 0.5) {ch "Am"}\n'}>
                    {t("tab.scoreChordSymbol")}
                  </option>
                  <option value="{h} ">{t("tab.scoreHammerOn")}</option>
                  <option value="\\tempo 120\n">{t("tab.scoreTempoDirective")}</option>
                  <option value="\\ts (4 4)\n">{t("tab.scoreTimeSignature")}</option>
                  <option value="\\tuning (E4 B3 G3 D3 A2 E2)\n">{t("tab.scoreTuningDirective")}</option>
                </select>
              </label>
            </div>
            <textarea
              ref={advancedAlphaTexInputRef}
              value={advancedAlphaTex}
              onChange={(event) => {
                setAdvancedAlphaTex(event.target.value);
                setAlphaTexDiagnostics([]);
              }}
              rows={12}
              spellCheck={false}
              className="field w-full resize-y font-mono text-xs leading-5"
              aria-label={t("tab.scoreAlphaTexEditor")}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="glass-pill px-3 py-2 text-xs font-bold"
                onClick={() => {
                  setIsAdvancedAlphaTexOpen(false);
                  setIsTabNotesEditorOpen(true);
                }}
              >
                {t("tab.scoreVisualInput")}
              </button>
              {advancedAlphaTexNeedsRender && (
                <span role="status" className="text-xs text-[var(--color-studio-accent-text)]">{t("tab.scoreRenderPending")}</span>
              )}
            </div>
            {alphaTexDiagnostics.length > 0 && (
              <ul role="status" className="max-h-32 space-y-1 overflow-auto rounded-lg bg-black/20 p-3 text-xs text-[var(--color-sand-2)]">
                {alphaTexDiagnostics.map((diagnostic, index) => <li key={`${index}-${diagnostic}`}>{diagnostic}</li>)}
              </ul>
            )}
          </div>
        )}
        {activeContentKind === "score" && alphaTabScore && (
          <div className="space-y-3 border-t border-white/10 pt-3">
            <div className="truncate text-sm font-bold" title={alphaTabScore.fileName}>
              {alphaTabScore.fileName}
            </div>
            <AlphaTabScoreViewer
              key={alphaTabScore.key}
              fileName={alphaTabScore.fileName}
              bytes={alphaTabScore.bytes}
              preferenceStorageKey={scorePreferencesKey}
              onLoadStateChange={handleAlphaTabLoadStateChange}
              onAsciiChange={handleAlphaTabAsciiChange}
              onExportActionsChange={handleAlphaTabExportActionsChange}
              onPlaybackActionsChange={handleAlphaTabPlaybackActionsChange}
            />
          </div>
        )}
      </GlassSurface>

      {activeContentKind === "grid" && (
        <>
      {/* Top Header & Playback Panel */}
      <GlassSurface className="panel glass-shine flex flex-wrap items-center justify-between gap-4 rounded-[1.75rem] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <button
              onClick={restartFromBeginning}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-zinc-900/60 text-[var(--color-sand-1)] transition hover:border-[var(--color-mint)] hover:text-white"
              type="button"
              title="Play from beginning"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              onClick={() => jumpPlayhead(-beatSteps)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-zinc-900/60 text-[var(--color-sand-1)] transition hover:border-[var(--color-mint)] hover:text-white"
              type="button"
              title="Jump back one beat"
            >
              <Rewind className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                if (!isPlaying) setPreviewTrackId(null);
                setIsPlaying((current) => !current);
              }}
              className={`flex h-11 w-11 items-center justify-center rounded-full transition-all ${
                isPlaying
                  ? "bg-red-500 text-white shadow-lg shadow-red-500/30"
                  : "bg-[var(--color-mint)] text-black shadow-lg shadow-emerald-500/20 hover:scale-105"
              }`}
              type="button"
              title="Play / Pause (Space)"
            >
              {isPlaying ? <Square className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
            </button>
            <button
              onClick={() => jumpPlayhead(beatSteps)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-zinc-900/60 text-[var(--color-sand-1)] transition hover:border-[var(--color-mint)] hover:text-white"
              type="button"
              title="Jump forward one beat"
            >
              <FastForward className="h-4 w-4" />
            </button>
            <button
              onClick={undoComposition}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-zinc-900/60 text-[var(--color-sand-1)] transition hover:border-[var(--color-mint)] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              type="button"
              disabled={historyAvailability.key !== draftKey || !historyAvailability.canUndo}
              aria-label="Undo composition edit"
              title="Undo (Cmd/Ctrl+Z)"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              onClick={redoComposition}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-zinc-900/60 text-[var(--color-sand-1)] transition hover:border-[var(--color-mint)] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              type="button"
              disabled={historyAvailability.key !== draftKey || !historyAvailability.canRedo}
              aria-label="Redo composition edit"
              title="Redo (Cmd/Ctrl+Shift+Z)"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>

          {/* Instrument Selector */}
          <div className="field-group">
            <span className="field-label">Instrument</span>
            <select
              value={instrument}
              onChange={(event) => changeInstrument(event.target.value as InstrumentType)}
              className="field min-w-[140px] py-1.5 text-xs font-bold"
            >
              <option value="Steel">Steel Guitar</option>
              <option value="Nylon">Nylon Guitar</option>
              <option value="Overdrive">Overdrive Electric</option>
              <option value="Bass">Electric Bass</option>
              <option value="Drums">Drums</option>
            </select>
          </div>

          {tuningOptions.length > 0 && (
            <div className="field-group">
              <span className="field-label">Tuning</span>
              <select
                value={tuningId}
                onChange={(event) => changeTuning(event.target.value)}
                className="field min-w-[170px] py-1.5 text-xs font-bold"
              >
                {tuningOptions.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* BPM */}
          <div className="field-group">
            <span className="field-label">BPM</span>
            <input
              type="number"
              value={bpm}
              min={40}
              max={260}
              onChange={(event) => setBpm(Math.min(260, Math.max(40, Number(event.target.value) || 120)))}
              className="field w-16 py-1.5 text-center text-xs font-black"
              aria-label="Tempo in beats per minute"
            />
          </div>

          <div className="field-group">
            <span className="field-label">Meter</span>
            <select
              value={`${timeSignature.numerator}/${timeSignature.denominator}`}
              onChange={(event) => {
                const next = TIME_SIGNATURES.find(
                  (signature) => `${signature.numerator}/${signature.denominator}` === event.target.value,
                );
                if (next) setTimeSignature(next);
              }}
              className="field min-w-[92px] py-1.5 text-xs font-bold"
              aria-label="Time signature"
            >
              {TIME_SIGNATURES.map((signature) => (
                <option key={`${signature.numerator}/${signature.denominator}`} value={`${signature.numerator}/${signature.denominator}`}>
                  {signature.numerator}/{signature.denominator}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <span className="field-label">Grid</span>
            <select
              value={noteDivision}
              onChange={(event) => setNoteDivision(Number(event.target.value) as NoteDivision)}
              className="field min-w-[112px] py-1.5 text-xs font-bold"
              aria-label="Note grid division"
            >
              {NOTE_DIVISIONS.map((division) => (
                <option key={division} value={division}>1/{division}</option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <span className="field-label">Note length</span>
            <select
              value={noteLength}
              onChange={(event) => setNoteLength(Number(event.target.value))}
              className="field min-w-[104px] py-1.5 text-xs font-bold"
              aria-label="Note gate length"
            >
              <option value={50}>50% · staccato</option>
              <option value={75}>75% · detached</option>
              <option value={100}>100% · full</option>
            </select>
          </div>

          {/* Quick Metronome and Loop Toggles */}
          <div className="flex gap-1.5">
            <button
              className={`glass-pill px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
                metronome ? "glass-pill-active text-[var(--color-mint)]" : ""
              }`}
              onClick={() => setMetronome((current) => !current)}
              type="button"
            >
              <Timer className="mr-1 inline h-3.5 w-3.5" />
              Click
            </button>
            <button
              className={`glass-pill px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
                loopPlayback ? "glass-pill-active text-[var(--color-mint)]" : ""
              }`}
              onClick={() => setLoopPlayback((current) => !current)}
              type="button"
            >
              <RefreshCw className="mr-1 inline h-3.5 w-3.5" />
              Loop
            </button>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-2">
          <select
            value=""
            onChange={(event) => {
              if (event.target.value) insertChord(event.target.value);
            }}
            className="field w-28 py-1.5 text-xs font-black uppercase"
            aria-label="Insert chord shape"
          >
            <option value="">+ Chord</option>
            {Object.keys(instrument === "Bass" ? BASS_CHORD_SHAPES : GUITAR_CHORD_SHAPES).map((chord) => (
              <option key={chord} value={chord}>
                {chord}
              </option>
            ))}
          </select>
          <button onClick={addBar} className="glass-pill px-2.5 py-1.5 text-[10px] font-black uppercase tracking-widest" type="button">
            <Plus className="mr-1 inline h-3 w-3" />
            Add bar
          </button>
          <button onClick={removeBar} className="glass-pill px-2.5 py-1.5 text-[10px] font-black uppercase tracking-widest" type="button">
            <Minus className="mr-1 inline h-3 w-3" />
            Remove bar
          </button>
          <button onClick={clearGrid} className="glass-pill px-2.5 py-1.5 text-[10px] font-black uppercase tracking-widest" type="button">
            <Eraser className="mr-1 inline h-3 w-3" />
            Clear
          </button>
          <button onClick={duplicateMeasure} className="glass-pill px-2.5 py-1.5 text-[10px] font-black uppercase tracking-widest" type="button">
            <Copy className="mr-1 inline h-3 w-3" />
            Duplicate bar
          </button>
          <FileUploadButton
            type="tab"
            onFilesSelected={(files) => void handleImport(files)}
            variant="primary"
          />
          <button
            onClick={() => void pasteFromClipboard()}
            className="glass-pill px-3 py-1.5 text-[10px] font-black uppercase tracking-widest hover:border-[var(--color-brass)]"
            type="button"
            title="Paste ASCII tab from clipboard"
          >
            <ClipboardPaste className="mr-1 inline h-3.5 w-3.5 text-[var(--color-brass)]" />
            Paste ASCII
          </button>
          <button onClick={exportAsciiTab} className="glass-pill px-3 py-1.5 text-[10px] font-black uppercase tracking-widest" type="button">
            <Download className="mr-1 inline h-3.5 w-3.5" />
            Export ASCII
          </button>
          <button
            onClick={handleExportMidi}
            className="glass-pill px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-[var(--color-mint)] border-[var(--color-mint)]/30 hover:bg-[var(--color-mint)]/10"
            type="button"
            title="Export tab as Standard MIDI File (.mid)"
          >
            <Download className="mr-1 inline h-3.5 w-3.5" />
            Export MIDI
          </button>
        </div>
      </GlassSurface>

      {/* Multi-Track MIDI Separated Channels Toolbar (Shows if multi-track MIDI is loaded) */}
      {multiTracks.length > 0 && (
        <GlassSurface className="panel glass-shine flex flex-wrap items-center gap-2 rounded-[1.25rem] border border-[var(--color-mint)]/30 bg-black/30 p-3">
          <div className="flex items-center gap-1.5 text-xs font-black text-[var(--color-mint)]">
            <Layers className="h-4 w-4" />
            <span>Separated MIDI Tracks ({multiTracks.length}):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {multiTracks.map((track, idx) => (
              <button
                key={track.index}
                type="button"
                onClick={() => handleTrackSelect(idx)}
                className={`rounded-full border px-3 py-1 text-xs font-black transition ${
                  activeTrackIndex === idx
                    ? "border-[var(--color-mint)] bg-[var(--color-mint)] text-black shadow-md shadow-emerald-500/20"
                    : "border-white/10 bg-zinc-900/60 text-[var(--color-sand-2)] hover:border-white/30 hover:text-white"
                }`}
              >
                {track.name} ({track.notesCount} notes)
              </button>
            ))}
          </div>
        </GlassSurface>
      )}
        </>
      )}

      {activeContentKind === "grid" && <div className="w-full">
        <GlassSurface className="panel glass-shine overflow-hidden rounded-[1.75rem] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <div className="eyebrow">Legacy Fretboard Grid</div>
              <h3 className="text-xl font-black">
                {barCount} bars · {timeSignature.numerator}/{timeSignature.denominator} · {gridStepCount} steps · {fretboards.length} fretboard{fretboards.length > 1 ? "s" : ""}
              </h3>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-sand-2)]">
                Add notes on a 1/{noteDivision} grid · {noteLength}% note gate · 3h5 hammer-on · 5p3 pull-off · 7s9 slide · 5b7 bend · ~ vibrato · x dead note
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={addFretboard}
                className="glass-pill flex items-center gap-1 border-[var(--color-mint)]/40 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-[var(--color-mint)] transition hover:bg-[var(--color-mint)]/10"
                title="Add another fretboard to the composition"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Fretboard
              </button>
              {playheadPosition ? (
                <span className="glass-pill px-2.5 py-1 font-mono text-[10px] font-bold tabular-nums text-[var(--color-mint)]">
                  Bar {playheadPosition.bar} · Beat {playheadPosition.beat}
                  <span className="text-[var(--color-sand-2)]"> · {playheadPosition.subdivision}/{noteDivision}</span>
                </span>
              ) : null}
              <div className="glass-pill flex items-center gap-0.5 p-0.5" role="group" aria-label="Grid zoom">
                <button
                  type="button"
                  onClick={() => setZoom((current) => Math.max(0.6, Math.round((current - 0.1) * 10) / 10))}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--color-sand-2)] transition hover:text-[var(--color-foreground)] disabled:opacity-40"
                  disabled={zoom <= 0.6}
                  aria-label="Zoom out"
                  title="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="w-9 text-center font-mono text-[10px] font-bold tabular-nums text-[var(--color-foreground)]">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((current) => Math.min(2.5, Math.round((current + 0.1) * 10) / 10))}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--color-sand-2)] transition hover:text-[var(--color-foreground)] disabled:opacity-40"
                  disabled={zoom >= 2.5}
                  aria-label="Zoom in"
                  title="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              value={compositionTitle}
              onChange={(event) => setCompositionTitle(event.target.value)}
              className="field min-w-48 flex-1 py-2 text-sm"
              maxLength={100}
              placeholder={`${instrument} composition name`}
              aria-label="Composition name"
            />
            {activePartitureId ? (
              <button
                onClick={() => {
                  setActivePartitureId(null);
                  setCompositionTitle("");
                }}
                className="glass-pill px-3 py-2 text-[10px] font-black uppercase tracking-widest"
                type="button"
                disabled={!selectedSongId || savingComposition}
              >
                Save as new
              </button>
            ) : null}
            <button
              onClick={() => void saveToSongPartiture()}
              className="glass-pill px-3 py-2 text-[10px] font-black uppercase tracking-widest disabled:cursor-not-allowed disabled:opacity-50"
              type="button"
              disabled={
                !selectedSongId ||
                savingComposition
              }
              title={selectedSongId ? "Save this composition to the active song" : "Select a song to save this composition"}
            >
              <Save className="mr-1 inline h-3.5 w-3.5 text-[var(--color-brass)]" />
              {savingComposition ? "Saving..." : activePartitureId ? "Save Progress" : "Save Composition"}
            </button>
          </div>

          <div ref={gridViewportRef} className="relative overflow-x-auto rounded-[1.25rem] border border-white/8 bg-black/20 p-3">
            <div className="mb-1 flex min-w-max pl-16" aria-hidden="true">
              {Array.from({ length: barCount }, (_, barIdx) => (
                <div
                  key={barIdx}
                  className="border-l border-[var(--color-brass)]/40 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-[var(--color-studio-accent-text)]"
                  style={{ width: `${Math.min(measureSteps, gridStepCount - barIdx * measureSteps) * stepWidth}px` }}
                >
                  Bar {barIdx + 1}
                </div>
              ))}
            </div>

            <div className="mb-2 flex min-w-max pl-16">
              {fretboards[0]?.grid[0]?.cells.map((_, columnIdx) => {
                const stepInBar = columnIdx % measureSteps;
                const beatInBar = Math.floor(stepInBar / beatSteps);
                const subdivision = stepInBar % beatSteps;
                const barNumber = Math.floor(columnIdx / measureSteps) + 1;
                const beatNumber = beatInBar + 1;
                const isBeatStart = subdivision === 0;
                const isBarStart = stepInBar === 0;
                return (
                <button
                  key={columnIdx}
                  className={`border-l text-center text-xs font-black transition ${
                    playhead === columnIdx
                      ? "border-[var(--color-mint)] text-[var(--color-mint)]"
                      : isBarStart
                      ? "border-[var(--color-brass)]/50 text-white"
                      : isBeatStart
                      ? "border-white/25 text-[var(--color-sand-1)]"
                      : "border-white/10 text-[var(--color-sand-2)]"
                  }`}
                  style={{ width: `${stepWidth}px` }}
                  onClick={() => setPlayhead(columnIdx)}
                  type="button"
                  aria-label={`Set playhead to bar ${barNumber}, beat ${beatNumber}, subdivision ${subdivision + 1}`}
                  aria-pressed={playhead === columnIdx}
                >
                  {isBeatStart ? beatNumber : `+${subdivision + 1}`}
                </button>
                );
              })}
            </div>

            {/* Fretboard Staves */}
            <div className="space-y-4">
              {fretboards.map((fb) => {
                const fbTuningOptions = trackTuningOptions(fb.instrument);
                const fbStrings = trackStringRows(fb.instrument, fb.tuningId);
                const isActive = fb.id === activeFretboardId;

                return (
                  <div
                    key={fb.id}
                    className={`rounded-[1.25rem] border p-3 transition ${
                      isActive
                        ? "border-[var(--color-mint)]/40 bg-white/[0.02]"
                        : "border-white/8 bg-black/10"
                    }`}
                  >
                    {/* Fretboard track header */}
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveFretboardId(fb.id)}
                          className={`glass-pill flex items-center gap-1.5 px-2.5 py-1 text-xs font-black transition ${
                            isActive
                              ? "border-[var(--color-mint)] bg-[var(--color-mint)]/20 text-[var(--color-mint)] shadow-sm shadow-emerald-500/20"
                              : "text-[var(--color-sand-2)] hover:text-white"
                          }`}
                        >
                          <Music className="h-3 w-3" />
                          <span>{fb.name}</span>
                          {isActive && (
                            <span className="rounded bg-[var(--color-mint)] px-1 py-0.5 text-[8px] font-black text-black">
                              ACTIVE
                            </span>
                          )}
                        </button>
                        <select
                          value={fb.instrument}
                          onChange={(e) => changeFretboardInstrument(fb.id, e.target.value as InstrumentType)}
                          className="field py-1 text-xs font-bold"
                          aria-label={`Instrument for ${fb.name}`}
                        >
                          <option value="Steel">Steel Guitar</option>
                          <option value="Nylon">Nylon Guitar</option>
                          <option value="Overdrive">Overdrive Electric</option>
                          <option value="Bass">Electric Bass</option>
                          <option value="Drums">Drums</option>
                        </select>
                        {fbTuningOptions.length > 0 && (
                          <select
                            value={fb.tuningId}
                            onChange={(e) => changeFretboardTuning(fb.id, e.target.value)}
                            className="field py-1 text-xs font-bold"
                            aria-label={`Tuning for ${fb.name}`}
                          >
                            {fbTuningOptions.map((preset) => (
                              <option key={preset.id} value={preset.id}>
                                {preset.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {/* Mute button */}
                        <button
                          type="button"
                          onClick={() => toggleFretboardMute(fb.id)}
                          className={`h-7 px-2 rounded-lg border text-[11px] font-black transition ${
                            fb.muted
                              ? "border-amber-500/60 bg-amber-500/20 text-amber-300"
                              : "border-white/10 text-[var(--color-sand-2)] hover:border-white/20 hover:text-white"
                          }`}
                          title={fb.muted ? "Unmute track" : "Mute track"}
                          aria-label={`Mute ${fb.name}`}
                          aria-pressed={Boolean(fb.muted)}
                        >
                          M
                        </button>

                        {/* Solo button */}
                        <button
                          type="button"
                          onClick={() => toggleFretboardSolo(fb.id)}
                          className={`h-7 px-2 rounded-lg border text-[11px] font-black transition ${
                            fb.solo
                              ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-300 shadow-sm shadow-emerald-500/30"
                              : "border-white/10 text-[var(--color-sand-2)] hover:border-white/20 hover:text-white"
                          }`}
                          title={fb.solo ? "Unsolo track" : "Solo track"}
                          aria-label={`Solo ${fb.name}`}
                          aria-pressed={Boolean(fb.solo)}
                        >
                          S
                        </button>

                        {/* Volume slider */}
                        <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/20 px-2 py-1 text-[11px]">
                          <Sliders className="h-3 w-3 text-[var(--color-sand-2)]" />
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.05"
                            value={fb.volume ?? 1}
                            onChange={(e) => setFretboardVolume(fb.id, parseFloat(e.target.value))}
                            className="h-1.5 w-12 cursor-pointer accent-[var(--color-mint)]"
                            title={`Volume: ${Math.round((fb.volume ?? 1) * 100)}%`}
                            aria-label={`Volume for ${fb.name}`}
                          />
                          <span className="font-mono text-[9px] text-[var(--color-sand-2)] w-6 text-right">
                            {Math.round((fb.volume ?? 1) * 100)}%
                          </span>
                        </div>

                        {/* Transpose buttons */}
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => transposeFretboard(fb.id, -12)}
                            className="h-7 px-1.5 rounded-lg border border-white/10 text-[10px] font-mono font-bold text-[var(--color-sand-2)] hover:border-white/20 hover:text-white"
                            title="Transpose down 1 octave (-12 st)"
                          >
                            -8va
                          </button>
                          <button
                            type="button"
                            onClick={() => transposeFretboard(fb.id, 12)}
                            className="h-7 px-1.5 rounded-lg border border-white/10 text-[10px] font-mono font-bold text-[var(--color-sand-2)] hover:border-white/20 hover:text-white"
                            title="Transpose up 1 octave (+12 st)"
                          >
                            +8va
                          </button>
                        </div>

                        {/* Duplicate button */}
                        <button
                          type="button"
                          onClick={() => duplicateFretboard(fb.id)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-[var(--color-sand-2)] transition hover:border-[var(--color-mint)]/40 hover:bg-[var(--color-mint)]/10 hover:text-[var(--color-mint)]"
                          title={`Duplicate ${fb.name}`}
                          aria-label={`Duplicate ${fb.name}`}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>

                        {/* Remove button */}
                        {fretboards.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeFretboard(fb.id)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-[var(--color-sand-2)] transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-400"
                            title={`Remove ${fb.name}`}
                            aria-label={`Remove ${fb.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="relative min-w-max">
                      {/* String Labels column (tuning note + pitch) */}
                      <div className="absolute inset-y-0 left-0 z-20 flex w-16 flex-col justify-between rounded-l-lg border-r border-white/10 bg-zinc-900/80 py-[2px] backdrop-blur-md">
                        {fbStrings.map((stringRef, stringIdx) => (
                          <span
                            key={`${stringRef.label}-${stringRef.note}-${stringIdx}`}
                            title={`${stringRef.label} string · ${stringRef.note} · ${stringRef.base.toFixed(1)} Hz`}
                            className="flex h-9 items-center justify-center gap-1 text-xs font-black text-[var(--color-sand-1)]"
                          >
                            {stringRef.label}
                            <span className="rounded bg-white/10 px-1 py-px font-mono text-[9px] font-bold text-[var(--color-studio-accent-text)]">
                              {stringRef.note}
                            </span>
                          </span>
                        ))}
                      </div>

                      {/* String horizontal wire lines */}
                      {fbStrings.slice(0, -1).map((stringRef, idx) => (
                        <div
                          key={`${stringRef.label}-${idx}`}
                          className="notation-string-line"
                          style={{ top: `${(idx + 1) * 36 - 18}px` }}
                        />
                      ))}

                      {/* Grid cell inputs */}
                      <div className="flex min-w-max pl-16">
                        {fb.grid[0]?.cells.map((_, columnIdx) => (
                          <div
                            key={columnIdx}
                            className={`relative transition-colors ${
                              playhead === columnIdx ? "bg-[var(--color-mint)]/15" : "hover:bg-white/5"
                            }`}
                            style={{ width: `${stepWidth}px` }}
                          >
                            {columnIdx > 0 && columnIdx % measureSteps === 0 ? (
                              <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-px bg-[var(--color-brass)]/60" />
                            ) : columnIdx > 0 && columnIdx % beatSteps === 0 ? (
                              <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-px bg-white/20" />
                            ) : null}
                            {fb.grid.map((row, rowIdx) => (
                              <div key={`${row.label}-${rowIdx}`} className="flex h-9 items-center justify-center">
                                <input
                                  className={`h-8 rounded-md border text-center text-[11px] font-black outline-none transition focus:ring-2 focus:ring-[var(--color-mint)]/60 ${
                                    row.cells[columnIdx] === "-"
                                      ? "border-white/10 bg-white/[0.03] text-[var(--color-sand-1)] placeholder:text-zinc-600 focus:border-[var(--color-mint)]/50 focus:bg-zinc-800"
                                      : "border-[var(--color-mint)]/50 bg-[var(--color-mint)]/10 text-white"
                                  }`}
                                  style={{ width: `${stepWidth - 4}px` }}
                                  value={row.cells[columnIdx] === "-" ? "" : row.cells[columnIdx]}
                                  onFocus={() => setActiveFretboardId(fb.id)}
                                  onChange={(event) => {
                                    const next = event.target.value.replace(/[^0-9hpsb~x/\\-]/g, "") || "-";
                                    updateFretboardCell(fb.id, rowIdx, columnIdx, next);
                                  }}
                                  placeholder="-"
                                  aria-label={`${fb.name}, ${row.label} string, bar ${Math.floor(columnIdx / measureSteps) + 1}, beat ${Math.floor((columnIdx % measureSteps) / beatSteps) + 1}, subdivision ${(columnIdx % beatSteps) + 1}`}
                                />
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>

                      {/* Animated Playhead Line */}
                      <AnimatePresence>
                        {playhead >= 0 ? (
                          <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="pointer-events-none absolute bottom-0 top-0 z-30 w-[2px] bg-[var(--color-mint)] shadow-[0_0_14px_var(--color-mint)]"
                            style={{ left: `${64 + playhead * stepWidth}px` }}
                          />
                        ) : null}
                      </AnimatePresence>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Another Fretboard Button */}
            <div className="mt-4">
              <button
                type="button"
                onClick={addFretboard}
                className="glass-pill flex w-full items-center justify-center gap-2 border-dashed border-[var(--color-mint)]/40 py-2.5 text-xs font-black uppercase tracking-wider text-[var(--color-mint)] transition hover:bg-[var(--color-mint)]/10"
              >
                <Plus className="h-4 w-4" />
                Add Another Fretboard
              </button>
            </div>
          </div>
        </GlassSurface>
      </div>}

      {isAsciiPreviewOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsAsciiPreviewOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tab-ascii-preview-title"
            className="w-full max-w-4xl"
          >
            <GlassSurface className="panel glass-shine max-h-[90vh] overflow-y-auto rounded-[1.75rem] p-5">
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <div className="eyebrow">{t("tab.scorePreviewAscii")}</div>
                  <h2 id="tab-ascii-preview-title" className="text-lg font-black">
                    {t("tab.scoreAsciiOutput")}
                  </h2>
                  {activeContentKind === "score" && alphaTabAsciiPreview && (
                    <p className="mt-1 text-xs text-[var(--color-sand-2)]">{t("tab.scoreAsciiSimplified")}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setIsAsciiPreviewOpen(false)}
                  className="glass-pill flex h-10 w-10 shrink-0 items-center justify-center"
                  aria-label={t("common.close")}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <pre className="max-h-[45vh] select-all overflow-auto rounded-xl border border-white/10 bg-black/25 p-4 font-mono text-xs leading-5 text-white">
                {asciiPreview}
              </pre>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyAsciiPreview()}
                  disabled={!canExportAscii}
                  className="glass-pill px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ClipboardCopy className="mr-1 inline h-3.5 w-3.5" />
                  {t("tab.scoreCopyAscii")}
                </button>
                <button
                  type="button"
                  onClick={exportAsciiTab}
                  disabled={!canExportAscii}
                  className="glass-pill px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download className="mr-1 inline h-3.5 w-3.5" />
                  {t("tab.scoreExportAscii")}
                </button>
              </div>
              {activeContentKind === "grid" && (
                <div className="mt-5 space-y-2 border-t border-white/10 pt-4">
                  <label
                    htmlFor="pasted-ascii-tab"
                    className="text-xs font-bold text-[var(--color-sand-1)]"
                  >
                    {t("tab.scorePasteAsciiHelp")}
                  </label>
                  <textarea
                    id="pasted-ascii-tab"
                    value={pastedAscii}
                    onChange={(event) => setPastedAscii(event.target.value)}
                    rows={6}
                    placeholder={"e |---|---|...|\nB |---|---|...|"}
                    className="field font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={importPastedAscii}
                    disabled={!pastedAscii.trim()}
                    className="glass-pill px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ClipboardPaste className="mr-1 inline h-3.5 w-3.5" />
                    {t("tab.scoreImportPasted")}
                  </button>
                </div>
              )}
            </GlassSurface>
          </div>
        </div>
      )}
    </div>
  );
}
