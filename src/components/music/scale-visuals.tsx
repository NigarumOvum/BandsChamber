"use client";

import { useState, useRef, useId } from "react";
import type { KeyboardEvent } from "react";
import { Drum, Guitar, Music2, Piano } from "lucide-react";

import { InfoTooltip } from "@/components/info-tooltip";
import { PianoKeyboard } from "@/components/music/piano-keyboard";
import { useI18n } from "@/components/language-provider";
import { AVAILABLE_INSTRUMENTS } from "@/lib/music/instruments";
import type { KeyboardVoice } from "@/lib/music/keyboard-synth";
import { CHROMATIC } from "@/lib/music/notes";
import {
  getDrumGridProps,
  getDrumStepProps,
  getGridPositionAfterArrowKey,
} from "@/lib/music/aria-roles";

export type ScaleInstrumentId = "piano" | "guitar" | "bass" | "drums";

const SCALE_INSTRUMENT_IDS: ScaleInstrumentId[] = ["piano", "guitar", "bass", "drums"];

const SCALE_INSTRUMENT_ICONS: Record<ScaleInstrumentId, typeof Guitar> = {
  piano: Piano,
  guitar: Guitar,
  bass: Music2,
  drums: Drum,
};

export function scaleInstrumentLabel(id: ScaleInstrumentId): string {
  return AVAILABLE_INSTRUMENTS.find((item) => item.id === id)?.label ?? id;
}

/** All 12 chromatic notes as tap-friendly buttons (replaces root-note dropdowns). */
export function NoteButtons({
  value,
  onChange,
  accent = "brass",
  ariaLabel = "Select root note",
}: {
  value: string;
  onChange: (note: string) => void;
  accent?: "brass" | "berry";
  ariaLabel?: string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={ariaLabel}>
      {CHROMATIC.map((note) => {
        const active = value === note;
        const isSharp = note.includes("#");
        return (
          <button
            key={note}
            type="button"
            onClick={() => onChange(note)}
            aria-pressed={active}
            title={note}
            className={`btn-gradient-border min-w-10 rounded-xl px-2.5 py-1.5 text-xs font-black ${
              accent === "berry" ? "btn-gradient-border-berry" : ""
            } ${active ? "" : isSharp ? "text-[var(--color-sand-1)]" : "text-[var(--color-foreground)]"}`}
          >
            {note}
          </button>
        );
      })}
    </div>
  );
}

/** All scale types as buttons (replaces the scale-type dropdown). */
export function ScaleTypeButtons({
  types,
  value,
  onChange,
}: {
  types: string[];
  value: string;
  onChange: (scaleType: string) => void;
}) {
  const { t } = useI18n();
  if (types.length === 0) {
    return <p className="text-xs text-[var(--color-sand-2)]">{t("theory.noScaleTypes")}</p>;
  }
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select scale type">
      {types.map((scaleType) => (
        <button
          key={scaleType}
          type="button"
          onClick={() => onChange(scaleType)}
          aria-pressed={value === scaleType}
          className="btn-gradient-border rounded-xl px-3 py-1.5 text-[11px] font-black text-[var(--color-sand-1)]"
        >
          {scaleType}
        </button>
      ))}
    </div>
  );
}

function GuitarFretboard({ notes, root }: { notes: string[]; root: string }) {
  const { t } = useI18n();
  const strings = ["E", "A", "D", "G", "B", "E"];
  const frets = 12;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Guitar className="h-4 w-4 text-[var(--color-brass)]" />
        <h3 className="text-lg font-black">{t("theory.guitarFretboard")}</h3>
        <InfoTooltip
          content="Shows scale positions across all 6 strings and 12 frets. Copper cells show root notes, mint cells show other scale notes. Use this to find scale patterns on guitar."
          position="right"
          size="md"
        />
      </div>
      <div className="space-y-2 overflow-x-auto pb-2">
        {strings.map((string) => (
          <div key={string} className="flex items-center gap-1">
            <span className="w-8 text-right text-xs font-bold text-[var(--color-sand-2)]">{string}</span>
            <div className="flex gap-1">
              {Array.from({ length: frets }).map((_, fret) => {
                const note = CHROMATIC[(CHROMATIC.indexOf(string as (typeof CHROMATIC)[number]) + fret) % 12];
                const isInScale = notes.includes(note);
                const isRoot = note === root;
                return (
                  <div
                    key={fret}
                    className={`h-8 w-8 flex items-center justify-center rounded text-[10px] font-bold transition ${
                      isInScale
                        ? isRoot
                          ? "bg-[var(--color-copper)] text-white"
                          : "bg-[var(--color-mint)]/80 text-black"
                        : "bg-white/5 text-[var(--color-sand-2)]"
                    }`}
                  >
                    {isInScale ? note : ""}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function BassFretboard({ notes, root }: { notes: string[]; root: string }) {
  const { t } = useI18n();
  const strings = ["E", "A", "D", "G"];
  const frets = 12;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Music2 className="h-4 w-4 text-[var(--color-brass)]" />
        <h3 className="text-lg font-black">{t("theory.bassFretboard")}</h3>
        <InfoTooltip
          content="Shows scale positions across 4 bass strings and 12 frets. Similar to guitar but optimized for bass guitar patterns."
          position="right"
          size="md"
        />
      </div>
      <div className="space-y-2 overflow-x-auto pb-2">
        {strings.map((string) => (
          <div key={string} className="flex items-center gap-1">
            <span className="w-8 text-right text-xs font-bold text-[var(--color-sand-2)]">{string}</span>
            <div className="flex gap-1">
              {Array.from({ length: frets }).map((_, fret) => {
                const note = CHROMATIC[(CHROMATIC.indexOf(string as (typeof CHROMATIC)[number]) + fret) % 12];
                const isInScale = notes.includes(note);
                const isRoot = note === root;
                return (
                  <div
                    key={fret}
                    className={`h-10 w-10 flex items-center justify-center rounded text-xs font-bold transition ${
                      isInScale
                        ? isRoot
                          ? "bg-[var(--color-copper)] text-white"
                          : "bg-[var(--color-mint)]/80 text-black"
                        : "bg-white/5 text-[var(--color-sand-2)]"
                    }`}
                  >
                    {isInScale ? note : ""}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function DrumPattern({ notes }: { notes: string[] }) {
  const { t } = useI18n();
  const drumKit = ["Kick", "Snare", "Hi-hat", "Open HH", "Crash", "Ride", "Tom L", "Tom M", "Tom H"];
  const [pattern, setPattern] = useState(drumKit.map(() => Array.from({ length: 16 }, () => false)));
  const [focusedCell, setFocusedCell] = useState({ row: 0, column: 0 });
  const cellRefs = useRef<Array<Array<HTMLButtonElement | null>>>([]);
  const keyboardHelpId = useId();

  void notes;

  const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = getGridPositionAfterArrowKey(
      focusedCell,
      event.key,
      drumKit.length,
      16,
    );
    if (!next) return;

    event.preventDefault();
    setFocusedCell(next);
    cellRefs.current[next.row]?.[next.column]?.focus();
  };

  const toggleCell = (drumIdx: number, step: number) => {
    setPattern((current) =>
      current.map((row, idx) =>
        idx === drumIdx ? row.map((cell, s) => (s === step ? !cell : cell)) : row,
      ),
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Drum className="h-4 w-4 text-[var(--color-brass)]" />
        <h3 className="text-lg font-black">{t("theory.drumPattern")}</h3>
        <InfoTooltip
          content="16-step drum pattern editor. Click cells to add/remove hits. Use this to create rhythmic patterns that complement your chosen scale."
          position="right"
          size="md"
        />
      </div>
      <p id={keyboardHelpId} className="sr-only">
        {t("theory.drumKeyboardHelp")}
      </p>
      <div className="overflow-x-auto">
        <div
          {...getDrumGridProps(t("theory.drumSequencer"))}
          aria-describedby={keyboardHelpId}
          onKeyDown={handleGridKeyDown}
          className="min-w-max space-y-2"
        >
        {drumKit.map((drum, drumIdx) => (
          <div
            key={drum}
            role="row"
            className="grid grid-cols-[5rem_repeat(16,1.5rem)] items-center gap-1"
          >
            <span role="rowheader" className="text-xs font-bold uppercase text-[var(--color-sand-2)]">{drum}</span>
            {Array.from({ length: 16 }).map((_, step) => (
              <div key={step} role="gridcell">
                <button
                  ref={(element) => {
                    cellRefs.current[drumIdx] ??= [];
                    cellRefs.current[drumIdx][step] = element;
                  }}
                  type="button"
                  {...getDrumStepProps(
                    t("theory.drumStepLabel")
                      .replace("{drum}", drum)
                      .replace("{step}", String(step + 1)),
                    pattern[drumIdx][step],
                    focusedCell.row === drumIdx && focusedCell.column === step,
                  )}
                  onFocus={() => setFocusedCell({ row: drumIdx, column: step })}
                  onClick={() => toggleCell(drumIdx, step)}
                  className={`h-6 w-6 rounded border text-[8px] font-bold transition ${
                    pattern[drumIdx][step]
                      ? step % 4 === 0
                        ? "border-[var(--color-copper)] bg-[var(--color-copper)] text-white"
                        : "border-[var(--color-mint)] bg-[var(--color-mint)]/80 text-black"
                      : "border-white/10 bg-white/5"
                  }`}
                >
                  {pattern[drumIdx][step] ? "x" : ""}
                </button>
              </div>
            ))}
          </div>
        ))}
        </div>
      </div>
    </div>
  );
}

export function ScaleInstrumentVisuals({
  notes,
  root,
  onPlayNote,
  voice,
}: {
  notes: string[];
  root: string;
  onPlayNote: (note: string) => void;
  voice: KeyboardVoice;
}) {
  const { t } = useI18n();
  const [instrument, setInstrument] = useState<ScaleInstrumentId>("piano");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {SCALE_INSTRUMENT_IDS.map((id) => {
          const Icon = SCALE_INSTRUMENT_ICONS[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => setInstrument(id)}
              className={`glass-pill inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold uppercase tracking-[0.18em] transition ${
                instrument === id
                  ? "glass-pill-active text-[var(--color-foreground)]"
                  : "text-[var(--color-sand-2)] hover:-translate-y-0.5"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {scaleInstrumentLabel(id)}
            </button>
          );
        })}
        <InfoTooltip
          content="Switch between different instrument visualizations to see how the scale appears on piano, guitar fretboard, bass, or drum patterns."
          position="bottom"
          size="sm"
        />
      </div>

      {instrument === "piano" && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Piano className="h-4 w-4 text-[var(--color-brass)]" />
            <h3 className="text-lg font-black">{t("theory.pianoKeyboard")}</h3>
            <InfoTooltip
              content="Visual representation of the scale on a piano keyboard. Copper notes are the root, mint notes are other scale degrees. Click keys to hear individual notes."
              position="right"
              size="md"
            />
          </div>
          <PianoKeyboard activeNotes={notes} onNotePlay={(note) => onPlayNote(note)} voice={voice} />
        </div>
      )}

      {instrument === "guitar" && <GuitarFretboard notes={notes} root={root} />}

      {instrument === "bass" && <BassFretboard notes={notes} root={root} />}

      {instrument === "drums" && <DrumPattern notes={notes} />}
    </div>
  );
}

export function ScaleTheory({
  intervals,
  intervalNames,
  notes,
  root,
}: {
  intervals: number[];
  intervalNames: Record<number, string>;
  notes: string[];
  root: string;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <div>
        <h4 className="mb-2 text-sm font-bold uppercase tracking-wider">{t("theory.intervals")}</h4>
        <div className="grid gap-2 md:grid-cols-2">
          {intervals.map((interval) => (
            <div key={interval} className="flex items-center gap-2 text-sm">
              <span className="w-6 font-bold text-[var(--color-copper)]">{interval}</span>
              <span className="text-[var(--color-sand-2)]">{intervalNames[interval] || ""}</span>
            </div>
          ))}
        </div>
      </div>
      <div>
        <h4 className="mb-2 text-sm font-bold uppercase tracking-wider">{t("theory.notes")}</h4>
        <div className="flex flex-wrap gap-2">
          {notes.map((note) => (
            <span key={note} className={`glass-pill px-2 py-1 text-sm font-bold ${note === root ? "text-[var(--color-copper)]" : ""}`}>
              {note}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
