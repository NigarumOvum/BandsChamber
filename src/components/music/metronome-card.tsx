"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, FastForward, Pause, Play, VolumeX } from "lucide-react";

import { CollapsibleCard } from "@/components/collapsible-card";
import { InfoTooltip } from "@/components/info-tooltip";
import { useAudio } from "@/components/music/audio-provider";
import { useI18n } from "@/components/language-provider";
import { useCurrentUserId, usePersistentState } from "@/lib/persist";
import {
  calculateTapTempoBpm,
  clampBpm,
  getBeatsPerBar,
  isAccentBeat,
  MAX_METRONOME_BPM,
  MIN_METRONOME_BPM,
  TIME_SIGNATURES,
  type TimeSignature,
} from "@/lib/music/metronome";
import { playMetronomeSound, type MetronomeSoundType } from "@/lib/music/metronome-sound";

const SOUND_TYPES: readonly MetronomeSoundType[] = [
  "digital",
  "woodblock",
  "cowbell",
  "mechanical",
  "rimshot",
];

type SoundTimbreKey =
  | "metro.timbre.digital"
  | "metro.timbre.woodblock"
  | "metro.timbre.cowbell"
  | "metro.timbre.mechanical"
  | "metro.timbre.rimshot";

const SOUND_LABEL_KEYS: Record<MetronomeSoundType, SoundTimbreKey> = {
  digital: "metro.timbre.digital",
  woodblock: "metro.timbre.woodblock",
  cowbell: "metro.timbre.cowbell",
  mechanical: "metro.timbre.mechanical",
  rimshot: "metro.timbre.rimshot",
};

const QUICK_BPM_PRESETS = [40, 60, 80, 100, 120, 140, 160, 180, 200] as const;

type MetronomePhase = "idle" | "count-in" | "active" | "muted";

export function MetronomeCard() {
  const { getAudioContext } = useAudio();
  const { t } = useI18n();
  const userId = useCurrentUserId();

  const [isOpen, setIsOpen] = usePersistentState("toolkit_metronome_open", true, { userId });
  const [bpm, setBpm] = usePersistentState("helpers_bpm", 120, { userId });
  const [isPlaying, setIsPlaying] = useState(false);
  const [timeSignature, setTimeSignature] = usePersistentState<TimeSignature>(
    "helpers_signature",
    "4/4",
    { userId },
  );
  const [subdivision, setSubdivision] = usePersistentState<1 | 2 | 3 | 4 | 6>(
    "helpers_subdivision",
    1,
    { userId },
  );
  const [soundType, setSoundType] = usePersistentState<MetronomeSoundType>(
    "helpers_sound",
    "digital",
    { userId },
  );
  const [beatCount, setBeatCount] = useState(0);
  const [phase, setPhase] = useState<MetronomePhase>("idle");
  const [clickVolume, setClickVolume] = usePersistentState("helpers_click_volume", 0.75, { userId });
  const [countInBars, setCountInBars] = usePersistentState("helpers_count_in", 0, { userId });
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  const [accentFlash, setAccentFlash] = useState(false);

  // Speed Trainer Mode
  const [speedTrainer, setSpeedTrainer] = useState(false);
  const [trainerInc, setTrainerInc] = useState(2);
  const [trainerEveryBars, setTrainerEveryBars] = useState(4);
  const [trainerTargetBpm, setTrainerTargetBpm] = useState(160);

  // Gap / Mute Training Mode
  const [gapTraining, setGapTraining] = useState(false);
  const [gapPlayBars, setGapPlayBars] = useState(3);
  const [gapMuteBars, setGapMuteBars] = useState(1);

  const subdivisionName =
    subdivision === 1
      ? t("metro.quarter")
      : subdivision === 2
        ? t("metro.eighths")
        : subdivision === 3
          ? t("metro.triplets")
          : subdivision === 4
            ? t("metro.sixteenths")
            : t("metro.sextuplets");

  const nextStepTimeRef = useRef(0);
  const schedulerTimerRef = useRef<number | null>(null);
  const stepRef = useRef(0);
  const lastRampedBarRef = useRef(-1);
  const uiTimersRef = useRef<Set<number>>(new Set());

  // Keep live settings in a ref so adjusting parameters mid-playback never resets the bar or count-in.
  const settingsRef = useRef({
    bpm,
    timeSignature,
    subdivision,
    soundType,
    clickVolume,
    countInBars,
    speedTrainer,
    trainerInc,
    trainerEveryBars,
    trainerTargetBpm,
    gapTraining,
    gapPlayBars,
    gapMuteBars,
  });
  useEffect(() => {
    settingsRef.current = {
      bpm,
      timeSignature,
      subdivision,
      soundType,
      clickVolume,
      countInBars,
      speedTrainer,
      trainerInc,
      trainerEveryBars,
      trainerTargetBpm,
      gapTraining,
      gapPlayBars,
      gapMuteBars,
    };
  });

  const clearUiTimers = useCallback(() => {
    for (const id of uiTimersRef.current) {
      window.clearTimeout(id);
    }
    uiTimersRef.current.clear();
  }, []);

  const scheduleUiUpdate = useCallback((delayMs: number, callback: () => void) => {
    const id = window.setTimeout(() => {
      uiTimersRef.current.delete(id);
      callback();
    }, Math.max(0, delayMs));
    uiTimersRef.current.add(id);
  }, []);

  const scheduleMetronome = useCallback(() => {
    const ctx = getAudioContext();
    const s = settingsRef.current;
    const beatsPerBar = getBeatsPerBar(s.timeSignature);
    const baseInterval = 60 / clampBpm(s.bpm);
    const stepInterval = baseInterval / s.subdivision;
    const scheduleAhead = 0.12;

    while (nextStepTimeRef.current < ctx.currentTime + scheduleAhead) {
      const stepTime = nextStepTimeRef.current;
      const delayMs = (stepTime - ctx.currentTime) * 1000;
      const countInSteps = s.countInBars * beatsPerBar * s.subdivision;
      const step = stepRef.current;
      const inCountIn = step < countInSteps;

      if (inCountIn) {
        const countBeat = Math.floor(step / s.subdivision) % beatsPerBar;
        if (step % s.subdivision === 0) {
          const isAccent = countBeat === 0;
          playMetronomeSound(ctx, s.soundType, isAccent, s.clickVolume * 0.6, stepTime, false);
          scheduleUiUpdate(delayMs, () => {
            setPhase("count-in");
            setBeatCount(countBeat);
            if (isAccent) {
              setAccentFlash(true);
              scheduleUiUpdate(80, () => setAccentFlash(false));
            }
          });
        }
      } else {
        const activeStep = step - countInSteps;
        const totalStepsInBar = beatsPerBar * s.subdivision;
        const currentBar = Math.floor(activeStep / totalStepsInBar);
        const beatInBar = Math.floor((activeStep % totalStepsInBar) / s.subdivision);
        const isSubdivisionStep = activeStep % s.subdivision !== 0;

        // Gap / Mute practice logic
        let shouldSound = true;
        if (s.gapTraining) {
          const cycle = currentBar % (s.gapPlayBars + s.gapMuteBars);
          if (cycle >= s.gapPlayBars) shouldSound = false;
        }

        // Speed Trainer logic (auto-ramp BPM)
        if (
          s.speedTrainer &&
          currentBar > lastRampedBarRef.current &&
          currentBar > 0 &&
          currentBar % s.trainerEveryBars === 0
        ) {
          lastRampedBarRef.current = currentBar;
          const next = clampBpm(Math.min(s.trainerTargetBpm, s.bpm + s.trainerInc));
          s.bpm = next;
          scheduleUiUpdate(delayMs, () => {
            setBpm(next);
          });
        }

        const isAccent = isAccentBeat(beatInBar, s.timeSignature);

        if (isSubdivisionStep) {
          if (shouldSound) {
            playMetronomeSound(ctx, s.soundType, false, s.clickVolume * 0.35, stepTime, true);
          }
        } else {
          if (shouldSound) {
            playMetronomeSound(ctx, s.soundType, isAccent, s.clickVolume, stepTime, false);
          }
          scheduleUiUpdate(delayMs, () => {
            setPhase(shouldSound ? "active" : "muted");
            setBeatCount(beatInBar);
            if (shouldSound && isAccent) {
              setAccentFlash(true);
              scheduleUiUpdate(80, () => setAccentFlash(false));
            }
          });
        }
      }

      stepRef.current += 1;
      nextStepTimeRef.current += stepInterval;
    }
  }, [getAudioContext, scheduleUiUpdate, setBpm]);

  useEffect(() => {
    if (!isPlaying) {
      if (schedulerTimerRef.current) {
        window.clearInterval(schedulerTimerRef.current);
        schedulerTimerRef.current = null;
      }
      clearUiTimers();
      stepRef.current = 0;
      lastRampedBarRef.current = -1;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBeatCount(0);
      setPhase("idle");
      setAccentFlash(false);
      return;
    }

    const ctx = getAudioContext();
    stepRef.current = 0;
    lastRampedBarRef.current = -1;
    nextStepTimeRef.current = ctx.currentTime + 0.05;
    scheduleMetronome();
    schedulerTimerRef.current = window.setInterval(scheduleMetronome, 25);

    return () => {
      if (schedulerTimerRef.current) {
        window.clearInterval(schedulerTimerRef.current);
        schedulerTimerRef.current = null;
      }
      clearUiTimers();
    };
  }, [isPlaying, scheduleMetronome, getAudioContext, clearUiTimers]);

  function handleTapTempo() {
    const now = performance.now();
    setTapTimes((current) => {
      const recent = [...current, now].filter((time) => now - time < 2500);
      const nextBpm = calculateTapTempoBpm(recent);
      if (nextBpm !== null) {
        setBpm(nextBpm);
      }
      return recent;
    });
  }

  const tappedBpm = useMemo(() => calculateTapTempoBpm(tapTimes), [tapTimes]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          "button, a, [role='button'], input, select, textarea, [contenteditable='true']",
        )
      ) {
        return;
      }
      event.preventDefault();
      setIsPlaying((current) => !current);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const beatsPerBar = getBeatsPerBar(timeSignature);

  return (
    <CollapsibleCard
      isOpen={isOpen}
      onToggle={setIsOpen}
      title={t("metro.title")}
      subtitle={`${bpm} BPM · ${timeSignature} · ${subdivisionName} · ${t(SOUND_LABEL_KEYS[soundType]).toUpperCase()}`}
      eyebrow={t("metro.eyebrow")}
      icon={<Activity className="h-5 w-5 text-[var(--color-mint)]" />}
      badge={
        <div className="flex items-center gap-1.5">
          {phase === "count-in" ? (
            <span className="rounded-full border border-[var(--color-info-border)] bg-[var(--color-info-surface)] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[var(--color-copper)]">
              {t("metro.countInActive")}
            </span>
          ) : phase === "muted" ? (
            <span className="rounded-full border border-[var(--color-warning-border)] bg-[var(--color-warning-surface)] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[var(--color-brass)]">
              {t("metro.mutedBar")}
            </span>
          ) : null}
          <div
            aria-hidden="true"
            className={`h-2.5 w-2.5 rounded-full transition-all ${
              isPlaying
                ? accentFlash
                  ? "scale-150 bg-[var(--color-foreground)] shadow-[0_0_12px_var(--color-mint)]"
                  : "bg-[var(--color-mint)] shadow-[0_0_10px_var(--color-mint)]"
                : "bg-[var(--color-stroke)]"
            }`}
          />
        </div>
      }
      headerActions={
        <div className="flex items-center gap-2">
          <InfoTooltip content={t("metro.help")} position="left" />
          <button
            type="button"
            onClick={() => setIsPlaying((current) => !current)}
            className={`glass-pill flex h-8 w-8 items-center justify-center rounded-full transition-all ${
              isPlaying
                ? "bg-red-500 text-white shadow-lg shadow-red-500/30"
                : "bg-[var(--color-mint)] text-white dark:text-[#0e151c] shadow-lg shadow-cyan-500/20"
            }`}
            aria-label={isPlaying ? t("metro.stop") : t("metro.start")}
            title={isPlaying ? `${t("metro.stop")} (Space)` : `${t("metro.start")} (Space)`}
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
            )}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-col items-center gap-3 py-1">
          {/* BPM Display + Controls + Tap Tempo in one row */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setBpm((b) => clampBpm(b - 5))}
              className="glass-pill flex h-8 w-8 items-center justify-center text-xs font-black text-[var(--color-sand-2)] hover:text-[var(--color-foreground)]"
              aria-label="-5 BPM"
              title="-5 BPM"
            >
              -5
            </button>
            <button
              type="button"
              onClick={() => setBpm((b) => clampBpm(b - 1))}
              className="glass-pill flex h-8 w-8 items-center justify-center text-sm font-black text-[var(--color-sand-2)] hover:text-[var(--color-foreground)]"
              aria-label="-1 BPM"
              title="-1 BPM"
            >
              -1
            </button>
            <div className="flex items-baseline gap-1.5 text-5xl font-black tabular-nums tracking-tighter text-[var(--color-foreground)]">
              {bpm}
              <span className="text-xs font-bold text-[var(--color-sand-2)]">BPM</span>
            </div>
            <button
              type="button"
              onClick={() => setBpm((b) => clampBpm(b + 1))}
              className="glass-pill flex h-8 w-8 items-center justify-center text-sm font-black text-[var(--color-sand-2)] hover:text-[var(--color-foreground)]"
              aria-label="+1 BPM"
              title="+1 BPM"
            >
              +1
            </button>
            <button
              type="button"
              onClick={() => setBpm((b) => clampBpm(b + 5))}
              className="glass-pill flex h-8 w-8 items-center justify-center text-xs font-black text-[var(--color-sand-2)] hover:text-[var(--color-foreground)]"
              aria-label="+5 BPM"
              title="+5 BPM"
            >
              +5
            </button>

            <div className="h-6 w-px bg-[var(--color-border)]" />

            {/* Tap Tempo inline */}
            <button
              type="button"
              onClick={handleTapTempo}
              className="glass-pill px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-[var(--color-foreground)] hover:border-[var(--color-mint)]"
              title={t("metro.tapTempo")}
            >
              {t("metro.tap")} {tappedBpm ? `· ${tappedBpm}` : ""}
            </button>

            {/* Play / Pause button */}
            <button
              type="button"
              onClick={() => setIsPlaying((current) => !current)}
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-all ${
                isPlaying
                  ? "border border-red-500/40 bg-red-500/15 text-red-500 shadow-[0_0_16px_rgba(239,68,68,0.25)]"
                  : "bg-[var(--color-mint)] text-white dark:text-[#0e151c] shadow-lg shadow-cyan-500/20 hover:scale-105"
              }`}
              aria-label={isPlaying ? t("metro.stop") : t("metro.start")}
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              )}
            </button>
          </div>

          {/* Sound Timbre Selector */}
          <div className="flex flex-wrap items-center justify-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--color-surface-soft)] p-1">
            {SOUND_TYPES.map((sound) => (
              <button
                key={sound}
                type="button"
                aria-pressed={soundType === sound}
                onClick={() => setSoundType(sound)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                  soundType === sound
                    ? "bg-[var(--color-mint)] text-white dark:text-[#0e151c] shadow-sm"
                    : "text-[var(--color-sand-2)] hover:text-[var(--color-foreground)]"
                }`}
              >
                {t(SOUND_LABEL_KEYS[sound])}
              </button>
            ))}
          </div>

          {/* Meter, Subdivision & Count-in */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <label className="field-group">
              <span className="field-label">{t("metro.signature")}</span>
              <select
                value={timeSignature}
                onChange={(event) => setTimeSignature(event.target.value as TimeSignature)}
                className="field py-1 text-xs font-bold"
              >
                {TIME_SIGNATURES.map((sig) => (
                  <option key={sig} value={sig}>
                    {sig}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-group">
              <span className="field-label">{t("metro.subdivision")}</span>
              <select
                value={subdivision}
                onChange={(event) => setSubdivision(Number(event.target.value) as 1 | 2 | 3 | 4 | 6)}
                className="field py-1 text-xs font-bold"
              >
                <option value={1}>{t("metro.quarter")} (1x)</option>
                <option value={2}>{t("metro.eighths")} (2x)</option>
                <option value={3}>{t("metro.triplets")} (3x)</option>
                <option value={4}>{t("metro.sixteenths")} (4x)</option>
                <option value={6}>{t("metro.sextuplets")} (6x)</option>
              </select>
            </label>
            <label className="field-group">
              <span className="field-label">{t("metro.countIn")}</span>
              <select
                value={countInBars}
                onChange={(event) => setCountInBars(Number(event.target.value))}
                className="field py-1 text-xs font-bold"
              >
                <option value={0}>{t("metro.countOff")}</option>
                <option value={1}>{t("metro.countBars").replace("{n}", "1")}</option>
                <option value={2}>{t("metro.countBarsPlural").replace("{n}", "2")}</option>
              </select>
            </label>
          </div>

          {/* Beat Indicator Matrix */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 py-0.5">
            {Array.from({ length: beatsPerBar }, (_, i) => {
              const isCurrent = isPlaying && beatCount === i;
              const isAccent = isAccentBeat(i, timeSignature);
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setIsPlaying((current) => !current)}
                  className={`flex flex-col items-center gap-0.5 transition-all ${
                    isCurrent ? (isAccent ? "scale-125" : "scale-110") : "opacity-65 hover:opacity-100"
                  }`}
                  aria-label={t("metro.beatLabel").replace("{n}", String(i + 1))}
                >
                  <div
                    className={`h-2.5 rounded-full transition-all ${
                      isCurrent
                        ? isAccent
                          ? "w-7 bg-[var(--color-copper)] shadow-[0_0_12px_var(--color-copper)]"
                          : "w-5 bg-[var(--color-mint)] shadow-[0_0_8px_var(--color-mint)]"
                        : isAccent
                          ? "w-2.5 bg-[var(--color-brass)]/70"
                          : "w-2 bg-[var(--color-stroke)]"
                    }`}
                  />
                  <span className="text-[9px] font-mono font-black text-[var(--color-sand-2)]">
                    {i + 1}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Tempo Slider & Volume */}
          <div className="grid w-full gap-2 sm:grid-cols-2">
            <label className="field-group">
              <span className="field-label">
                {t("metro.tempoSlider").replace("{bpm}", String(bpm))}
              </span>
              <input
                type="range"
                min={MIN_METRONOME_BPM}
                max={MAX_METRONOME_BPM}
                value={bpm}
                onChange={(event) => setBpm(clampBpm(parseInt(event.target.value, 10)))}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[var(--color-stroke)] accent-[var(--color-mint)]"
              />
            </label>
            <label className="field-group">
              <span className="field-label">
                {t("metro.clickVolume").replace("{pct}", String(Math.round(clickVolume * 100)))}
              </span>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.05"
                value={clickVolume}
                onChange={(event) => setClickVolume(Number(event.target.value))}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[var(--color-stroke)] accent-[var(--color-mint)]"
              />
            </label>
          </div>

          {/* Quick BPM Presets */}
          <div className="flex flex-wrap justify-center gap-1">
            {QUICK_BPM_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={bpm === preset}
                onClick={() => setBpm(preset)}
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest transition ${
                  bpm === preset
                    ? "border-[var(--color-mint)] bg-[var(--color-mint)] text-white dark:text-[#0e151c]"
                    : "border-[var(--color-border)] text-[var(--color-sand-2)] hover:text-[var(--color-foreground)]"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          {/* Speed Trainer & Gap Practice */}
          <div className="grid w-full gap-2 rounded-[1.25rem] border border-[var(--color-border)] bg-[var(--color-surface-soft)] p-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-black text-[var(--color-foreground)]">
                  <FastForward className="h-3.5 w-3.5 text-[var(--color-brass)]" />
                  <span>{t("metro.speedTrainer")}</span>
                </div>
                <input
                  type="checkbox"
                  checked={speedTrainer}
                  aria-label={t("metro.speedTrainer")}
                  onChange={(e) => setSpeedTrainer(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--color-mint)]"
                />
              </div>
              {speedTrainer ? (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                  <span className="text-[var(--color-sand-2)]">+</span>
                  <select
                    aria-label="BPM increment"
                    value={trainerInc}
                    onChange={(e) => setTrainerInc(Number(e.target.value))}
                    className="rounded border border-[var(--color-border)] bg-[var(--color-surface-strong)] px-1.5 py-0.5 font-bold text-[var(--color-foreground)]"
                  >
                    <option value={1}>1 BPM</option>
                    <option value={2}>2 BPM</option>
                    <option value={5}>5 BPM</option>
                  </select>
                  <span className="text-[var(--color-sand-2)]">{t("metro.every")}</span>
                  <select
                    aria-label="Bars interval"
                    value={trainerEveryBars}
                    onChange={(e) => setTrainerEveryBars(Number(e.target.value))}
                    className="rounded border border-[var(--color-border)] bg-[var(--color-surface-strong)] px-1.5 py-0.5 font-bold text-[var(--color-foreground)]"
                  >
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                    <option value={4}>4</option>
                    <option value={8}>8</option>
                  </select>
                  <span className="text-[var(--color-sand-2)]">{t("metro.upTo")}</span>
                  <input
                    type="number"
                    aria-label="Target BPM"
                    value={trainerTargetBpm}
                    onChange={(e) => setTrainerTargetBpm(clampBpm(Number(e.target.value) || 200))}
                    className="w-12 rounded border border-[var(--color-border)] bg-[var(--color-surface-strong)] px-1.5 py-0.5 text-center font-bold text-[var(--color-foreground)]"
                    min={MIN_METRONOME_BPM}
                    max={MAX_METRONOME_BPM}
                  />
                  <span className="text-[var(--color-sand-2)]">BPM</span>
                </div>
              ) : (
                <p className="text-[10px] text-[var(--color-sand-2)]">{t("metro.speedDesc")}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-black text-[var(--color-foreground)]">
                  <VolumeX className="h-3.5 w-3.5 text-amber-500" />
                  <span>{t("metro.gapTraining")}</span>
                </div>
                <input
                  type="checkbox"
                  checked={gapTraining}
                  aria-label={t("metro.gapTraining")}
                  onChange={(e) => setGapTraining(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--color-mint)]"
                />
              </div>
              {gapTraining ? (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                  <span className="text-[var(--color-sand-2)]">{t("metro.playBars")}</span>
                  <select
                    aria-label={t("metro.playBars")}
                    value={gapPlayBars}
                    onChange={(e) => setGapPlayBars(Number(e.target.value))}
                    className="rounded border border-[var(--color-border)] bg-[var(--color-surface-strong)] px-1.5 py-0.5 font-bold text-[var(--color-foreground)]"
                  >
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                    <option value={4}>4</option>
                  </select>
                  <span className="text-[var(--color-sand-2)]">{t("metro.muteBars")}</span>
                  <select
                    aria-label={t("metro.muteBars")}
                    value={gapMuteBars}
                    onChange={(e) => setGapMuteBars(Number(e.target.value))}
                    className="rounded border border-[var(--color-border)] bg-[var(--color-surface-strong)] px-1.5 py-0.5 font-bold text-[var(--color-foreground)]"
                  >
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                  </select>
                </div>
              ) : (
                <p className="text-[10px] text-[var(--color-sand-2)]">{t("metro.gapDesc")}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </CollapsibleCard>
  );
}
