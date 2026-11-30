"use client";

import React, { useMemo, useState, useCallback, useEffect, useRef } from "react";
import { Volume2, Layers, Music, Sparkles, RotateCcw, Play } from "lucide-react";
import { useAudio } from "@/components/music/audio-provider";
import { GlassSurface } from "@/components/ui/glass-surface";
import {
  GUITAR_TUNINGS,
  BASS_TUNINGS,
  type TuningPreset,
  type TuningString,
} from "@/lib/music/tunings";
import { playReferencePluck, type PluckInstrument } from "@/lib/music/instrument-synth";
import { CHROMATIC } from "@/lib/music/notes";
import { recognizeChord, formatRecognizedChord, type ChordRecognitionResult } from "@/lib/music/chord-recognition";

type FretboardMode = "guitar" | "bass";
type ScaleOverlay = "none" | "major" | "minor" | "pentatonic" | "blues";

const SCALE_PATTERNS: Record<ScaleOverlay, number[]> = {
  none: [],
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
  blues: [0, 3, 5, 6, 7, 10],
};

const SCALE_NAMES: Record<ScaleOverlay, string> = {
  none: "No Scale",
  major: "Major Scale",
  minor: "Natural Minor",
  pentatonic: "Pentatonic",
  blues: "Blues",
};

type InteractiveFretboardProps = {
  mode?: FretboardMode;
  tuning?: TuningPreset;
  onTuningChange?: (tuning: TuningPreset) => void;
  scaleOverlay?: ScaleOverlay;
  onScaleChange?: (scale: ScaleOverlay) => void;
  showControls?: boolean;
  className?: string;
  onNoteClick?: (string: number, fret: number, note: string) => void;
  playOnHover?: boolean;
  rootNote?: string;
  onRootNoteChange?: (root: string) => void;
};

export function InteractiveFretboard({
  mode = "guitar",
  tuning: externalTuning,
  onTuningChange,
  scaleOverlay = "none",
  onScaleChange,
  showControls = true,
  className = "",
  onNoteClick,
  playOnHover = false,
  rootNote = "C",
  onRootNoteChange,
}: InteractiveFretboardProps) {
  const { getAudioContext } = useAudio();
  const [activeString, setActiveString] = useState<number | null>(null);
  const [activeFret, setActiveFret] = useState<number | null>(null);
  const [hoverPlayEnabled, setHoverPlayEnabled] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<{ string: number; fret: number } | null>(null);
  const [lastPlayed, setLastPlayed] = useState<{
    note: string;
    octave: number;
    frequency: number;
    stringLabel: string;
    fret: number;
  } | null>(null);
  const [localRootNote, setLocalRootNote] = useState(rootNote);
  const [chordMode, setChordMode] = useState(false);
  const [selectedChordNotes, setSelectedChordNotes] = useState<
    Map<number, { fret: number; midi: number; note: string; octave: number; frequency: number; stringLabel: string }>
  >(new Map());
  const [focusedCell, setFocusedCell] = useState<{ string: number; fret: number } | null>(null);
  const activeTimeoutRef = useRef<number | null>(null);
  const cellRefs = useRef<Array<Array<HTMLButtonElement | null>>>([]);

  const tunings = mode === "guitar" ? GUITAR_TUNINGS : BASS_TUNINGS;
  const currentTuning = externalTuning || tunings[0];
  const hoverPlayActive = playOnHover || hoverPlayEnabled;

  // Sync local root note with prop
  useEffect(() => {
    setLocalRootNote(rootNote);
  }, [rootNote]);

  // Sync tuning with external when it changes (for components that manage tuning externally)
  useEffect(() => {
    if (externalTuning && !showControls) {
      // When showControls is false, we're fully controlled externally
      // No action needed as we use externalTuning directly
    }
  }, [externalTuning, showControls]);

  const strings = useMemo(() => {
    return [...currentTuning.strings].reverse();
  }, [currentTuning]);

  const fretCount = 12;

  // Rebuild the 2D ref map whenever the string count changes so DOM focus resolves.
  useEffect(() => {
    const map: Array<Array<HTMLButtonElement | null>> = Array.from({ length: strings.length }, () =>
      Array.from({ length: fretCount }, () => null),
    );
    cellRefs.current = map;
  }, [strings.length]);

  const getNoteInfoAtPosition = useCallback((stringIdx: number, fret: number) => {
    const stringData = strings[stringIdx];
    if (!stringData) return null;
    const openPitch = Math.round(69 + 12 * Math.log2(stringData.frequency / 440));
    const notePitch = openPitch + fret;
    return {
      note: CHROMATIC[notePitch % 12],
      octave: Math.floor(notePitch / 12) - 1,
      midi: notePitch,
      frequency: stringData.frequency * 2 ** (fret / 12),
      stringLabel: stringData.label,
    };
  }, [strings]);

  const recognizedChord = useMemo<ChordRecognitionResult | null>(() => {
    if (selectedChordNotes.size < 2) return null;
    const notesList = Array.from(selectedChordNotes.values());
    const midiList = notesList.map((n) => n.midi);
    const lowest = Math.min(...midiList);
    return recognizeChord(midiList, lowest);
  }, [selectedChordNotes]);

  const strumChord = useCallback(() => {
    if (selectedChordNotes.size === 0) return;
    const ctx = getAudioContext();
    const voice: PluckInstrument = mode === "bass" ? "bass" : "guitar-steel";
    const sorted = Array.from(selectedChordNotes.values()).sort((a, b) => a.frequency - b.frequency);
    sorted.forEach((noteItem, idx) => {
      const time = ctx.currentTime + idx * 0.04;
      playReferencePluck(ctx, noteItem.frequency, voice, time, 1.2);
    });
  }, [selectedChordNotes, getAudioContext, mode]);

  const clearChord = useCallback(() => {
    setSelectedChordNotes(new Map());
  }, []);

  const getNoteAtPosition = useCallback((stringIdx: number, fret: number): string => {
    return getNoteInfoAtPosition(stringIdx, fret)?.note ?? "";
  }, [getNoteInfoAtPosition]);

  const isNoteInScale = useCallback((note: string): boolean => {
    if (scaleOverlay === "none") return false;
    const rootIndex = CHROMATIC.indexOf(localRootNote as (typeof CHROMATIC)[number]);
    if (rootIndex === -1) return false;
    const noteIndex = CHROMATIC.indexOf(note as (typeof CHROMATIC)[number]);
    if (noteIndex === -1) return false;
    const interval = (noteIndex - rootIndex + 12) % 12;
    return SCALE_PATTERNS[scaleOverlay].includes(interval);
  }, [scaleOverlay, localRootNote]);

  // Unified cell selection: sets the highlight for both mouse clicks and keyboard focus.
  const selectCell = useCallback((stringIdx: number, fret: number) => {
    setActiveString(stringIdx);
    setActiveFret(fret);
    const info = getNoteInfoAtPosition(stringIdx, fret);
    if (info) {
      setLastPlayed({ note: info.note, octave: info.octave, frequency: info.frequency, stringLabel: info.stringLabel, fret });
    }
  }, [getNoteInfoAtPosition]);

  const handleNoteClick = useCallback((stringIdx: number, fret: number) => {
    const info = getNoteInfoAtPosition(stringIdx, fret);
    if (!info) return;

    const voice: PluckInstrument = mode === "bass" ? "bass" : "guitar-steel";
    playReferencePluck(getAudioContext(), info.frequency, voice);

    selectCell(stringIdx, fret);
    setFocusedCell({ string: stringIdx, fret });
    onNoteClick?.(stringIdx, fret, info.note);

    // Transient highlight after a click so the player sees what just played.
    if (activeTimeoutRef.current !== null) window.clearTimeout(activeTimeoutRef.current);
    activeTimeoutRef.current = window.setTimeout(() => {
      setActiveString(null);
      setActiveFret(null);
    }, 300);
  }, [getAudioContext, mode, getNoteInfoAtPosition, onNoteClick, selectCell]);

  const focusCell = useCallback((stringIdx: number, fret: number) => {
    selectCell(stringIdx, fret);
    setFocusedCell({ string: stringIdx, fret });
    const el = cellRefs.current[stringIdx]?.[fret];
    if (el) el.focus();
  }, [selectCell]);

  const handleNoteHover = useCallback((stringIdx: number, fret: number, isEntering: boolean) => {
    setHoveredCell(isEntering ? { string: stringIdx, fret } : null);
    if (!hoverPlayActive || !isEntering) return;

    const info = getNoteInfoAtPosition(stringIdx, fret);
    if (!info) return;

    const voice: PluckInstrument = mode === "bass" ? "bass" : "guitar-steel";
    playReferencePluck(getAudioContext(), info.frequency, voice);
    setLastPlayed({ ...info, fret });
  }, [hoverPlayActive, getAudioContext, mode, getNoteInfoAtPosition]);

  const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    // Never steal focus from native controls or the tab mechanism.
    const target = event.target as HTMLElement;
    if (target.closest("select, input, textarea, [contenteditable]")) return;
    if (event.key === "Tab") return;

    const cell = focusedCell;
    let stringIdx = cell?.string ?? 0;
    let fret = cell?.fret ?? 0;

    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        fret = Math.min(fretCount - 1, fret + 1);
        break;
      case "ArrowLeft":
      case "ArrowUp":
        fret = Math.max(0, fret - 1);
        break;
      case "Home":
        fret = 0;
        break;
      case "End":
        fret = fretCount - 1;
        break;
      case "ArrowDown":
        stringIdx = Math.min(strings.length - 1, stringIdx + 1);
        break;
      case "ArrowUp":
        stringIdx = Math.max(0, stringIdx - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        handleNoteClick(stringIdx, fret);
        return;
      case "Escape":
        setActiveString(null);
        setActiveFret(null);
        return;
      default:
        return;
    }

    event.preventDefault();
    focusCell(stringIdx, fret);
  }, [focusedCell, fretCount, strings.length, handleNoteClick, focusCell]);

  useEffect(() => {
    const el = cellRefs.current[0]?.[0];
    if (el) {
      el.focus();
    }
  }, []);

  return (
    <div className={`space-y-4 ${className}`}>
      {showControls && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-[10px] font-black uppercase tracking-widest text-[var(--color-sand-2)]">
              Tuning
            </label>
            <select
              value={currentTuning.id}
              onChange={(e) => {
                const selected = tunings.find((t) => t.id === e.target.value);
                if (selected) onTuningChange?.(selected);
              }}
              className="glass-pill border-white/10 bg-black/40 px-3 py-1.5 text-xs font-bold text-[var(--color-mint)] outline-none"
            >
              {tunings.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-[10px] font-black uppercase tracking-widest text-[var(--color-sand-2)]">
              Scale
            </label>
            <select
              value={scaleOverlay}
              onChange={(e) => onScaleChange?.(e.target.value as ScaleOverlay)}
              className="glass-pill border-white/10 bg-black/40 px-3 py-1.5 text-xs font-bold text-[var(--color-mint)] outline-none"
            >
              {Object.entries(SCALE_NAMES).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-[10px] font-black uppercase tracking-widest text-[var(--color-sand-2)]">
              Root
            </label>
            <select
              value={localRootNote}
              onChange={(e) => {
                setLocalRootNote(e.target.value);
                onRootNoteChange?.(e.target.value);
              }}
              className="glass-pill border-white/10 bg-black/40 px-3 py-1.5 text-xs font-bold text-[var(--color-mint)] outline-none"
            >
              {CHROMATIC.map((note) => (
                <option key={note} value={note}>
                  {note}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setChordMode((curr) => !curr)}
            aria-pressed={chordMode}
            className={`glass-pill flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest transition ${chordMode ? "bg-[var(--color-copper)] text-white shadow-sm shadow-orange-500/30" : "text-[var(--color-sand-2)]"
              }`}
          >
            <Sparkles className="h-3 w-3" />
            {chordMode ? "Chord Finder ON" : "Chord Finder"}
          </button>

          <button
            type="button"
            onClick={() => setHoverPlayEnabled((current) => !current)}
            aria-pressed={hoverPlayActive}
            disabled={playOnHover}
            title={playOnHover ? "Hover play is enabled for this view" : "Play notes as you hover the fretboard"}
            className={`glass-pill flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest transition disabled:cursor-not-allowed ${hoverPlayActive ? "bg-[var(--color-mint)] text-black" : "text-[var(--color-sand-2)]"
              }`}
          >
            <Volume2 className="h-3 w-3" />
            {hoverPlayActive ? "Hover Play ON" : "Hover Play"}
          </button>
        </div>
      )}

      <GlassSurface className="panel glass-shine overflow-hidden rounded-[1.75rem] border border-white/10 bg-black/30 p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="eyebrow">Interactive Fretboard</div>
            <h3 className="text-lg font-black">
              {mode === "guitar" ? "Guitar" : "Bass"} · {currentTuning.name}
            </h3>
          </div>
          {scaleOverlay !== "none" && (
            <div className="flex items-center gap-1.5 text-xs font-black text-[var(--color-mint)]">
              <Layers className="h-4 w-4" />
              <span>{SCALE_NAMES[scaleOverlay]} ({localRootNote})</span>
            </div>
          )}
        </div>

        {/* Interactive fretboard grid — keyboard navigation container */}
        <div
          role="grid"
          tabIndex={0}
          aria-label="Interactive fretboard. Use the arrow keys to move between strings and frets, then press Enter or Space to play. Press Escape to clear the selection."
          aria-activedescendant={focusedCell ? `fret-cell-${focusedCell.string}-${focusedCell.fret}` : undefined}
          onKeyDown={handleKeyDown}
          className="-mx-1 overflow-x-auto px-1 pb-1"
        >
          <div className="min-w-[560px] space-y-1">
            {/* Fret numbers */}
            <div className="flex pl-[52px]">
              {Array.from({ length: fretCount }, (_, i) => (
                <div
                  key={i}
                  className="flex-1 text-center text-[9px] font-bold text-[var(--color-sand-2)]"
                >
                  {i + 1}
                </div>
              ))}
            </div>

            {/* Inlay strip (standard dot markers: 3, 5, 7, 9, double at 12) */}
            <div className="flex pl-[52px]" aria-hidden="true">
              {Array.from({ length: fretCount }, (_, i) => {
                const fret = i + 1;
                const hasSingleDot = [3, 5, 7, 9].includes(fret);
                return (
                  <div key={fret} className="flex flex-1 items-center justify-center gap-1 py-0.5">
                    {hasSingleDot ? <span className="h-1.5 w-1.5 rounded-full bg-white/30" /> : null}
                    {fret === 12 ? (
                      <>
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-brass)]" />
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-brass)]" />
                      </>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Strings */}
            {strings.map((stringData, stringIdx) => (
              <div
                key={stringData.label}
                role="row"
                aria-rowindex={stringIdx + 1}
                className="flex items-center gap-1"
              >
                {/* String label */}
                <div className="w-12 shrink-0 text-right text-xs font-black text-[var(--color-sand-2)]">
                  {stringData.label}
                </div>

                {/* Frets */}
                {Array.from({ length: fretCount }, (_, i) => {
                  const fret = i + 1;
                  const note = getNoteAtPosition(stringIdx, fret);
                  const isInScale = isNoteInScale(note);
                  const isRoot = isInScale && note === localRootNote;
                  const isActive = activeString === stringIdx && activeFret === fret;
                  const isHovered = hoveredCell?.string === stringIdx && hoveredCell.fret === fret;
                  const isChordSelected = selectedChordNotes.get(stringIdx)?.fret === fret;
                  const isFocused = focusedCell?.string === stringIdx && focusedCell.fret === fret;

                  return (
                    <button
                      ref={(el) => {
                        const row = cellRefs.current[stringIdx];
                        if (row) row[fret] = el;
                      }}
                      id={`fret-cell-${stringIdx}-${fret}`}
                      role="gridcell"
                      tabIndex={-1}
                      aria-selected={isActive || isChordSelected}
                      aria-label={`${note}, ${stringData.label} string, fret ${fret}${isRoot ? ", root note" : isInScale ? ", in scale" : ""}`}
                      onClick={() => handleNoteClick(stringIdx, fret)}
                      onMouseEnter={() => handleNoteHover(stringIdx, fret, true)}
                      onMouseLeave={() => handleNoteHover(stringIdx, fret, false)}
                      onFocus={() => handleNoteHover(stringIdx, fret, true)}
                      onBlur={() => handleNoteHover(stringIdx, fret, false)}
                      className={`relative h-10 flex-1 rounded-sm border transition-all ${isChordSelected ? "border-[var(--color-copper)] bg-[var(--color-copper)] text-white shadow-md shadow-orange-500/30 ring-2 ring-[var(--color-copper)]" : isActive ? "border-[var(--color-mint)] bg-[var(--color-mint)] text-black shadow-lg shadow-emerald-500/30" : isRoot ? "border-[var(--color-copper)] bg-[var(--color-copper)]/35 text-white shadow-sm shadow-orange-500/20" : isInScale ? "border-[var(--color-brass)]/40 bg-[var(--color-brass)]/20 text-[var(--color-brass)] hover:bg-[var(--color-brass)]/30" : "border-white/10 bg-white/5 text-[var(--color-sand-2)] hover:bg-white/10"
                        } ${isFocused && !isActive && !isChordSelected ? "ring-2 ring-white/80" : ""}`}
                      title={`${note} (${stringData.label} + ${fret})`}
                    >
                      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-black">
                        {note}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Real-time Chord Recognition banner */}
        {chordMode && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-copper)]/30 bg-[var(--color-copper)]/10 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--color-copper)]" />
              <span className="text-xs font-bold text-[var(--color-sand-1)]">
                {selectedChordNotes.size === 0
                  ? "Click frets to build a chord"
                  : selectedChordNotes.size === 1
                    ? "Select at least 2 notes to identify chord"
                    : recognizedChord
                      ? `Chord: ${formatRecognizedChord(recognizedChord)}`
                      : `Notes: ${Array.from(selectedChordNotes.values()).map((n) => n.note).join(", ")}`}
              </span>
              {recognizedChord && (
                <span className="rounded bg-[var(--color-copper)]/20 px-2 py-0.5 font-mono text-[10px] font-black text-[var(--color-copper)]">
                  {recognizedChord.matchedNotes.join(" · ")}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={strumChord}
                disabled={selectedChordNotes.size === 0}
                className="glass-pill flex items-center gap-1 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white bg-[var(--color-copper)] hover:bg-[var(--color-copper)]/80 disabled:opacity-40"
              >
                <Play className="h-3 w-3 fill-current" />
                Strum
              </button>
              <button
                type="button"
                onClick={clearChord}
                disabled={selectedChordNotes.size === 0}
                className="glass-pill flex items-center gap-1 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[var(--color-sand-2)] hover:text-white disabled:opacity-40"
              >
                <RotateCcw className="h-3 w-3" />
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Last played note readout */}
        <div className="mt-3 flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-[11px]">
          {lastPlayed ? (
            <>
              <span className="font-mono text-sm font-black text-[var(--color-mint)]">
                {lastPlayed.note}
                {lastPlayed.octave}
              </span>
              <span className="font-mono tabular-nums text-[var(--color-sand-2)]">
                {lastPlayed.frequency.toFixed(2)} Hz
              </span>
              <span className="text-[var(--color-sand-2)]">
                {lastPlayed.stringLabel} string · fret {lastPlayed.fret}
              </span>
              {isNoteInScale(lastPlayed.note) ? (
                <span className="rounded-full bg-[var(--color-brass)]/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--color-brass)]">
                  In {SCALE_NAMES[scaleOverlay]} ({localRootNote})
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-[var(--color-sand-2)]">
              Click any fret to hear it. Use the arrow keys to move the selection, then press Enter or Space to play. Enable Hover Play to audition scale shapes as you move across the neck.
            </span>
          )}
        </div>

        {scaleOverlay !== "none" ? (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] font-semibold text-[var(--color-sand-2)]" aria-hidden="true">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--color-copper)]" /> Root
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--color-brass)]" /> In scale
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--color-mint)]" /> Playing
            </span>
          </div>
        ) : null}

        {/* Open strings */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-black uppercase tracking-widest text-[var(--color-sand-2)]">
            Open strings:
          </span>
          {strings.map((stringData, idx) => {
            const isOpenSelected = selectedChordNotes.get(idx)?.fret === 0;
            return (
              <button
                key={stringData.label}
                type="button"
                onClick={() => handleNoteClick(idx, 0)}
                className={`glass-pill px-2.5 py-1 text-[10px] font-black transition ${isOpenSelected ? "border-[var(--color-copper)] bg-[var(--color-copper)] text-white shadow-sm ring-1 ring-[var(--color-copper)]" : "text-[var(--color-mint)] hover:bg-[var(--color-mint)] hover:text-black"
                  }`}
              >
                {stringData.label}: {stringData.note}
              </button>
            );
          })}
        </div>
      </GlassSurface>
    </div>
  );
}
