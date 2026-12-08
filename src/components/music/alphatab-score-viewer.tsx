"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlphaTabApi,
  LayoutMode,
  ScrollMode,
  exporter,
  midi,
  synth,
  type model,
} from "@coderline/alphatab";
import {
  Download,
  Eye,
  EyeOff,
  FileAudio,
  FileMusic,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Play,
  Printer,
  RotateCcw,
  Square,
  Volume2,
} from "lucide-react";

import { useI18n } from "@/components/language-provider";
import { alphaTabScoreToAscii } from "@/lib/music/alphatab-ascii";
import { downloadFileBlob } from "@/lib/music/client";
import { exportAlphaTabScoreToMusicXML } from "@/lib/music/musicxml-export";
import { readStored, writeStored } from "@/lib/persist";
import {
  DEFAULT_ALPHATAB_SCORE_PREFERENCES,
  sanitizeAlphaTabScorePreferences,
  type AlphaTabScorePreferences,
  type AlphaTabSyncPointPreference,
} from "@/lib/music/alphatab-score-preferences";

type AlphaTabScoreViewerProps = {
  fileName: string;
  bytes: Uint8Array;
  preferenceStorageKey: string | null;
  onLoadStateChange: (loaded: boolean) => void;
  onAsciiChange: (ascii: string) => void;
};

type TrackMix = { muted: boolean; solo: boolean; volume: number; pan: number; transpose: number };
type OutputDevice = Awaited<ReturnType<AlphaTabApi["enumerateOutputDevices"]>>[number];

function createTrackMixes(tracks: model.Track[], preferences: AlphaTabScorePreferences): TrackMix[] {
  return tracks.map((track, trackIndex) => {
    const saved = preferences.trackMixes.find((mix) => mix.trackIndex === trackIndex && mix.name === track.name);
    return {
      muted: saved?.muted ?? track.playbackInfo.isMute,
      solo: saved?.solo ?? track.playbackInfo.isSolo,
      volume: saved?.volume ?? 1,
      pan: saved?.pan ?? track.playbackInfo.balance,
      transpose: saved?.transpose ?? 0,
    };
  });
}

function wavBlob(chunks: Float32Array[], sampleRate: number): Blob {
  const sampleCount = chunks.reduce((count, chunk) => count + chunk.length, 0);
  const dataLength = sampleCount * Float32Array.BYTES_PER_ELEMENT;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);
  const writeText = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };

  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 3, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2 * Float32Array.BYTES_PER_ELEMENT, true);
  view.setUint16(32, 2 * Float32Array.BYTES_PER_ELEMENT, true);
  view.setUint16(34, 32, true);
  writeText(36, "data");
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (const sample of chunk) {
      view.setFloat32(offset, sample, true);
      offset += Float32Array.BYTES_PER_ELEMENT;
    }
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export function AlphaTabScoreViewer({
  fileName,
  bytes,
  preferenceStorageKey,
  onLoadStateChange,
  onAsciiChange,
}: AlphaTabScoreViewerProps) {
  const { t } = useI18n();
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<AlphaTabApi | null>(null);
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const mediaUrlRef = useRef<string | null>(null);
  const [scoreLoaded, setScoreLoaded] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [trackCount, setTrackCount] = useState(0);
  const [tracks, setTracks] = useState<model.Track[]>([]);
  const [trackMixes, setTrackMixes] = useState<TrackMix[]>([]);
  const [visibleTrackIndexes, setVisibleTrackIndexes] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isExportingAudio, setIsExportingAudio] = useState(false);
  const [showAdvancedControls, setShowAdvancedControls] = useState(false);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(LayoutMode.Page);
  const [notation, setNotation] = useState({ tabs: true, standard: true, slash: false, numbered: false });
  const [scale, setScale] = useState(1);
  const [spacingRatio, setSpacingRatio] = useState(1.414);
  const [stretchForce, setStretchForce] = useState(1);
  const [lastSystemFillThreshold, setLastSystemFillThreshold] = useState(1);
  const [scrollMode, setScrollMode] = useState<ScrollMode>(ScrollMode.OffScreen);
  const [hideDynamics, setHideDynamics] = useState(false);
  const [showChordDiagrams, setShowChordDiagrams] = useState(true);
  const [position, setPosition] = useState({ tick: 0, endTick: 0 });
  const [startBar, setStartBar] = useState(1);
  const [endBar, setEndBar] = useState(1);
  const [rangeSelected, setRangeSelected] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [tripletFeel, setTripletFeel] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [masterVolume, setMasterVolume] = useState(1);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<"audio" | "video">("audio");
  const [mediaDuration, setMediaDuration] = useState(0);
  const [mediaTime, setMediaTime] = useState(0);
  const [mediaOffset, setMediaOffset] = useState(0);
  const [syncPoints, setSyncPoints] = useState<AlphaTabSyncPointPreference[]>([]);
  const [isMediaSyncing, setIsMediaSyncing] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [outputDevices, setOutputDevices] = useState<OutputDevice[]>([]);
  const [outputDeviceId, setOutputDeviceId] = useState("");
  const [recentMidiNotes, setRecentMidiNotes] = useState<number[]>([]);
  const [soundFontName, setSoundFontName] = useState<string | null>(null);
  const totalTicks = useMemo(
    () => tracks[0]?.score.masterBars.reduce((end, bar) => Math.max(end, bar.start + bar.calculateDuration()), 0) ?? 0,
    [tracks],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    setScoreLoaded(false);
    setPlayerReady(false);
    setPreferencesLoaded(false);
    const preferences = preferenceStorageKey
      ? sanitizeAlphaTabScorePreferences(readStored<unknown>(preferenceStorageKey, null))
      : DEFAULT_ALPHATAB_SCORE_PREFERENCES;
    setPreferencesLoaded(true);
    const api = new AlphaTabApi(host, {
      core: {
        fontDirectory: "/alphatab/font/",
        includeNoteBounds: true,
      },
      display: {
        layoutMode: preferences.layoutMode,
        scale: preferences.scale,
        spacingRatio: preferences.spacingRatio,
        stretchForce: preferences.stretchForce,
        lastSystemFillThreshold: preferences.lastSystemFillThreshold,
      },
      player: {
        enablePlayer: true,
        enableCursor: true,
        enableSeekToClick: true,
        enablePlaybackRangeSelection: true,
        soundFont: "/alphatab/soundfont/sonivox.sf2",
        scrollMode: preferences.scrollMode,
        playTripletFeel: preferences.tripletFeel,
      },
    });
    apiRef.current = api;

    let disposed = false;
    let hasLoadedScore = false;
    api.scoreLoaded.on((score) => {
      if (disposed || hasLoadedScore) return;
      hasLoadedScore = true;
      const loadedTracks = score.tracks;
      setTracks(loadedTracks);
      setTrackCount(loadedTracks.length);
      setTrackMixes(createTrackMixes(loadedTracks, preferences));
      const visibleIndexes = preferences.visibilityConfigured
        ? loadedTracks.flatMap((track, index) =>
            preferences.visibleTrackNames.includes(track.name) ? [index] : [])
        : loadedTracks.map((_, index) => index);
      setVisibleTrackIndexes(visibleIndexes);
      setLayoutMode(preferences.layoutMode);
      setNotation({
        tabs: preferences.tabs,
        standard: preferences.standard,
        slash: preferences.slash,
        numbered: preferences.numbered,
      });
      setScale(preferences.scale);
      setSpacingRatio(preferences.spacingRatio);
      setStretchForce(preferences.stretchForce);
      setLastSystemFillThreshold(preferences.lastSystemFillThreshold);
      setScrollMode(preferences.scrollMode);
      setHideDynamics(preferences.hideDynamics);
      setShowChordDiagrams(preferences.showChordDiagrams);
      setMasterVolume(preferences.masterVolume);
      setPlaybackSpeed(preferences.playbackSpeed);
      setMetronome(preferences.metronome);
      setCountIn(preferences.countIn);
      setTripletFeel(preferences.tripletFeel);
      setIsLooping(preferences.isLooping);
      setMediaOffset(preferences.mediaOffset);
      setSyncPoints(preferences.syncPoints);
      for (const track of loadedTracks) {
        for (const staff of track.staves) {
          staff.showTablature = preferences.tabs;
          staff.showStandardNotation = preferences.standard;
          staff.showSlash = preferences.slash;
          staff.showNumbered = preferences.numbered;
        }
      }
      score.stylesheet.hideDynamics = preferences.hideDynamics;
      score.stylesheet.globalDisplayChordDiagramsInScore = preferences.showChordDiagrams;
      if (preferences.syncPoints.length > 0) {
        score.applyFlatSyncPoints(preferences.syncPoints.flatMap((point) =>
          point.barIndex < score.masterBars.length
            ? [{
                barIndex: point.barIndex,
                millisecondOffset: point.millisecondOffset,
                barPosition: 0,
                barOccurence: 0,
              }]
            : [],
        ));
        api.updateSyncPoints();
      }
      loadedTracks.forEach((track, index) => {
        const mix = preferences.trackMixes.find((item) => item.trackIndex === index && item.name === track.name);
        if (!mix) return;
        api.changeTrackMute([track], mix.muted);
        api.changeTrackSolo([track], mix.solo);
        api.changeTrackVolume([track], mix.volume);
        api.changeTrackTranspositionPitch([track], mix.transpose);
        track.playbackInfo.balance = mix.pan;
      });
      setPosition({ tick: 0, endTick: score.masterBars.reduce(
        (end, bar) => Math.max(end, bar.start + bar.calculateDuration()),
        0,
      ) });
      const resolvedStartBar = Math.min(Math.max(preferences.startBar, 1), score.masterBars.length);
      const resolvedEndBar = Math.min(Math.max(preferences.endBar, resolvedStartBar), score.masterBars.length);
      setStartBar(resolvedStartBar);
      setEndBar(resolvedEndBar);
      setRangeSelected(false);
      if (preferences.isLooping && score.masterBars.length > 0) {
        const firstBar = score.masterBars[resolvedStartBar - 1];
        const lastBar = score.masterBars[resolvedEndBar - 1];
        if (firstBar && lastBar) {
          api.playbackRange = {
            startTick: firstBar.start,
            endTick: lastBar.start + lastBar.calculateDuration(),
          };
          api.isLooping = true;
        }
      }
      api.renderTracks(visibleIndexes.map((index) => loadedTracks[index]).filter(Boolean));
      setScoreLoaded(true);
      onLoadStateChange(true);
      onAsciiChange(alphaTabScoreToAscii(score));
    });
    api.playerReady.on(() => {
      if (disposed) return;
      if (api.player) {
        api.player.masterVolume = preferences.masterVolume;
        api.player.playbackSpeed = preferences.playbackSpeed;
        api.player.metronomeVolume = preferences.metronome ? 0.65 : 0;
        api.player.countInVolume = preferences.countIn ? 0.65 : 0;
      }
      setPlayerReady(true);
      api.player!.midiEventsPlayedFilter = [midi.MidiEventType.NoteOn];
      api.player!.midiEventsPlayed.on((event) => {
        const noteKeys = event.events.flatMap((midiEvent) =>
          midiEvent instanceof midi.NoteEvent && midiEvent.type === midi.MidiEventType.NoteOn
            ? [midiEvent.noteKey]
            : [],
        );
        if (noteKeys.length > 0) setRecentMidiNotes((current) => [...noteKeys, ...current].slice(0, 8));
      });
      api.player?.positionChanged.on((event) => {
        if (!disposed) setPosition({ tick: event.currentTick, endTick: event.endTick });
      });
    });
    api.playerStateChanged.on((event) => {
      if (!disposed && (!mediaRef.current || mediaRef.current.paused)) {
        setIsPlaying(event.state === synth.PlayerState.Playing);
      }
    });
    api.playbackRangeHighlightChanged.on((event) => {
      if (!disposed) setRangeSelected(Boolean(event.startBeat && event.endBeat));
    });
    api.noteMouseDown.on((note) => {
      if (!disposed && api.player) api.playNote(note);
    });
    api.error.on((loadError) => {
      if (disposed) return;
      setError(loadError.message);
      if (!hasLoadedScore) onLoadStateChange(false);
    });

    if (fileName.toLowerCase().endsWith(".atex")) {
      api.tex(new TextDecoder().decode(bytes));
    } else if (!api.load(bytes)) {
      setError(t("tab.scoreLoadError"));
      onLoadStateChange(false);
    }

    return () => {
      disposed = true;
      api.destroy();
      apiRef.current = null;
    };
  }, [bytes, fileName, onAsciiChange, onLoadStateChange, preferenceStorageKey, t]);

  useEffect(() => () => {
    if (mediaUrlRef.current) URL.revokeObjectURL(mediaUrlRef.current);
  }, []);

  useEffect(() => {
    if (!scoreLoaded || !preferencesLoaded || !preferenceStorageKey) return;
    const timerId = window.setTimeout(() => {
      writeStored(preferenceStorageKey, sanitizeAlphaTabScorePreferences({
        version: 1,
        trackMixes: trackMixes.flatMap((mix, trackIndex) => {
          const track = tracks[trackIndex];
          return track ? [{ ...mix, trackIndex, name: track.name }] : [];
        }),
        visibleTrackNames: visibleTrackIndexes.flatMap((index) => tracks[index] ? [tracks[index].name] : []),
        visibilityConfigured: true,
        layoutMode,
        tabs: notation.tabs,
        standard: notation.standard,
        slash: notation.slash,
        numbered: notation.numbered,
        scale,
        spacingRatio,
        stretchForce,
        lastSystemFillThreshold,
        masterVolume,
        playbackSpeed,
        metronome,
        countIn,
        tripletFeel,
        isLooping,
        startBar,
        endBar,
        scrollMode,
        hideDynamics,
        showChordDiagrams,
        mediaOffset,
        syncPoints,
      }));
    }, 350);
    return () => window.clearTimeout(timerId);
  }, [
    countIn,
    endBar,
    hideDynamics,
    isLooping,
    lastSystemFillThreshold,
    layoutMode,
    masterVolume,
    mediaOffset,
    metronome,
    notation,
    playbackSpeed,
    preferenceStorageKey,
    preferencesLoaded,
    scale,
    scoreLoaded,
    scrollMode,
    showChordDiagrams,
    spacingRatio,
    startBar,
    stretchForce,
    syncPoints,
    trackMixes,
    tracks,
    tripletFeel,
    visibleTrackIndexes,
  ]);

  const getSyncAnchors = useCallback(() => {
    const score = apiRef.current?.score;
    if (!score) return [];
    return syncPoints.flatMap((point) => {
      const bar = score.masterBars[point.barIndex];
      return bar ? [{
        tick: bar.start,
        mediaMs: point.millisecondOffset,
        scoreMs: point.scoreMillisecondOffset,
      }] : [];
    }).sort((left, right) => left.mediaMs - right.mediaMs);
  }, [syncPoints]);

  const mapMediaTimeToScoreTime = useCallback((mediaMs: number): number | null => {
    const anchors = getSyncAnchors().filter((anchor) => anchor.scoreMs !== undefined);
    if (anchors.length === 0) return null;
    if (anchors.length === 1) {
      return anchors[0]!.scoreMs! + mediaMs - anchors[0]!.mediaMs;
    }
    const rightIndex = mediaMs <= anchors[0]!.mediaMs
      ? 1
      : mediaMs >= anchors[anchors.length - 1]!.mediaMs
        ? anchors.length - 1
        : anchors.findIndex((anchor) => anchor.mediaMs >= mediaMs);
    const left = anchors[rightIndex - 1]!;
    const right = anchors[rightIndex]!;
    if (left.mediaMs === right.mediaMs) return left.scoreMs!;
    const ratio = (mediaMs - left.mediaMs) / (right.mediaMs - left.mediaMs);
    return Math.max(0, left.scoreMs! + ratio * (right.scoreMs! - left.scoreMs!));
  }, [getSyncAnchors]);

  const mapScoreTimeToMediaTime = useCallback((scoreMs: number): number | null => {
    const anchors = getSyncAnchors()
      .filter((anchor) => anchor.scoreMs !== undefined)
      .sort((left, right) => left.scoreMs! - right.scoreMs!);
    if (anchors.length === 0) return null;
    if (anchors.length === 1) {
      return Math.max(0, anchors[0]!.mediaMs + scoreMs - anchors[0]!.scoreMs!);
    }
    const rightIndex = scoreMs <= anchors[0]!.scoreMs!
      ? 1
      : scoreMs >= anchors[anchors.length - 1]!.scoreMs!
        ? anchors.length - 1
        : anchors.findIndex((anchor) => anchor.scoreMs! >= scoreMs);
    const left = anchors[rightIndex - 1]!;
    const right = anchors[rightIndex]!;
    if (left.scoreMs === right.scoreMs) return left.mediaMs;
    const ratio = (scoreMs - left.scoreMs!) / (right.scoreMs! - left.scoreMs!);
    return Math.max(0, left.mediaMs + ratio * (right.mediaMs - left.mediaMs));
  }, [getSyncAnchors]);

  const mapMediaTimeToTick = useCallback((mediaMs: number): number | null => {
    const anchors = getSyncAnchors();
    if (anchors.length < 2) return null;
    const rightIndex = mediaMs <= anchors[0]!.mediaMs
      ? 1
      : mediaMs >= anchors[anchors.length - 1]!.mediaMs
        ? anchors.length - 1
        : anchors.findIndex((anchor) => anchor.mediaMs >= mediaMs);
    const leftIndex = rightIndex - 1;
    const left = anchors[leftIndex]!;
    const right = anchors[rightIndex]!;
    if (left.mediaMs === right.mediaMs) return left.tick;
    const ratio = (mediaMs - left.mediaMs) / (right.mediaMs - left.mediaMs);
    return Math.max(0, Math.round(left.tick + ratio * (right.tick - left.tick)));
  }, [getSyncAnchors]);

  const mapTickToMediaTime = useCallback((tick: number): number | null => {
    const anchors = getSyncAnchors().sort((left, right) => left.tick - right.tick);
    if (anchors.length < 2) return null;
    const rightIndex = tick <= anchors[0]!.tick
      ? 1
      : tick >= anchors[anchors.length - 1]!.tick
        ? anchors.length - 1
        : anchors.findIndex((anchor) => anchor.tick >= tick);
    const leftIndex = rightIndex - 1;
    const left = anchors[leftIndex]!;
    const right = anchors[rightIndex]!;
    if (left.tick === right.tick) return left.mediaMs;
    const ratio = (tick - left.tick) / (right.tick - left.tick);
    return Math.max(0, left.mediaMs + ratio * (right.mediaMs - left.mediaMs));
  }, [getSyncAnchors]);

  useEffect(() => {
    if (!mediaUrl || !isMediaSyncing) return;

    const syncPosition = () => {
      const media = mediaRef.current;
      const api = apiRef.current;
      if (!media || !api?.score || !api.player || media.paused) return;
      const anchoredScoreTime = mapMediaTimeToScoreTime(media.currentTime * 1000);
      const anchoredTick = mapMediaTimeToTick(media.currentTime * 1000);
      if (anchoredScoreTime !== null) {
        api.player.timePosition = anchoredScoreTime;
      } else if (anchoredTick !== null) {
        api.player.tickPosition = anchoredTick;
      } else {
        api.player.timePosition = Math.max(0, (media.currentTime + mediaOffset) * 1000);
      }
      const range = api.player.playbackRange;
      if (api.player.isLooping && range && api.player.tickPosition >= range.endTick) {
        api.player.tickPosition = range.startTick;
        const anchoredMediaMs = mapScoreTimeToMediaTime(api.player.timePosition) ??
          mapTickToMediaTime(range.startTick);
        media.currentTime = anchoredMediaMs !== null
          ? anchoredMediaMs / 1000
          : Math.max(0, api.player.timePosition / 1000 - mediaOffset);
      }
    };
    const intervalId = window.setInterval(syncPosition, 50);
    return () => window.clearInterval(intervalId);
  }, [
    isMediaSyncing,
    mapMediaTimeToScoreTime,
    mapMediaTimeToTick,
    mapScoreTimeToMediaTime,
    mapTickToMediaTime,
    mediaOffset,
    mediaUrl,
    syncPoints,
  ]);

  const renderVisibleTracks = useCallback((indexes: number[]) => {
    const api = apiRef.current;
    if (!api?.score) return;
    setVisibleTrackIndexes(indexes);
    api.renderTracks(indexes.map((index) => api.score!.tracks[index]).filter(Boolean));
  }, []);

  function regeneratePlayerMidi(api: AlphaTabApi, mixes: TrackMix[] = trackMixes) {
    const score = api.score;
    if (!score) return;
    const player = api.player;
    const wasPlaying = isPlaying && !(mediaRef.current && isMediaSyncing);
    const tickPosition = player?.tickPosition ?? 0;
    player?.pause();
    const generatedMidi = new midi.MidiFile();
    const handler = new midi.AlphaSynthMidiFileHandler(generatedMidi);
    new midi.MidiFileGenerator(score, api.settings, handler).generate();
    player?.loadMidiFile(generatedMidi);
    mixes.forEach((mix, trackIndex) => {
      const currentTrack = score.tracks[trackIndex];
      if (!currentTrack) return;
      api.changeTrackMute([currentTrack], mix.muted);
      api.changeTrackSolo([currentTrack], mix.solo);
      api.changeTrackVolume([currentTrack], mix.volume);
      api.changeTrackTranspositionPitch([currentTrack], mix.transpose);
    });
    if (player) {
      player.tickPosition = tickPosition;
      if (wasPlaying) player.play();
    }
  }

  function setTrackMix(index: number, patch: Partial<TrackMix>) {
    const api = apiRef.current;
    const track = api?.score?.tracks[index];
    if (!api || !track) return;

    const updatedMixes = trackMixes.map((mix, item) => item === index ? { ...mix, ...patch } : mix);
    setTrackMixes(updatedMixes);
    if (patch.muted !== undefined) api.changeTrackMute([track], patch.muted);
    if (patch.solo !== undefined) api.changeTrackSolo([track], patch.solo);
    if (patch.volume !== undefined) api.changeTrackVolume([track], patch.volume);
    if (patch.transpose !== undefined) api.changeTrackTranspositionPitch([track], patch.transpose);
    if (patch.pan !== undefined) {
      // AlphaTab's mutable model is used to regenerate MIDI with the new pan.
      // eslint-disable-next-line react-hooks/immutability
      track.playbackInfo.balance = patch.pan;
      regeneratePlayerMidi(api, updatedMixes);
    }
  }

  function updateNotation(nextNotation: Partial<typeof notation>) {
    const api = apiRef.current;
    if (!api?.score) return;
    const updated = { ...notation, ...nextNotation };
    if (!updated.tabs && !updated.standard) return;
    for (const track of api.score.tracks) {
      for (const staff of track.staves) {
        // AlphaTab renders notation from these mutable staff display flags.
        // eslint-disable-next-line react-hooks/immutability
        staff.showTablature = updated.tabs;
        staff.showStandardNotation = updated.standard;
        staff.showSlash = updated.slash;
        staff.showNumbered = updated.numbered;
      }
    }
    setNotation(updated);
    api.render();
  }

  function updateRenderSettings(next: {
    layoutMode?: LayoutMode;
    scale?: number;
    spacingRatio?: number;
    stretchForce?: number;
    lastSystemFillThreshold?: number;
  }) {
    const api = apiRef.current;
    if (!api) return;
    if (next.layoutMode !== undefined) {
      setLayoutMode(next.layoutMode);
      api.settings.display.layoutMode = next.layoutMode;
    }
    if (next.scale !== undefined) {
      setScale(next.scale);
      api.settings.display.scale = next.scale;
    }
    if (next.spacingRatio !== undefined) {
      setSpacingRatio(next.spacingRatio);
      api.settings.display.spacingRatio = next.spacingRatio;
    }
    if (next.stretchForce !== undefined) {
      setStretchForce(next.stretchForce);
      api.settings.display.stretchForce = next.stretchForce;
    }
    if (next.lastSystemFillThreshold !== undefined) {
      setLastSystemFillThreshold(next.lastSystemFillThreshold);
      api.settings.display.lastSystemFillThreshold = next.lastSystemFillThreshold;
    }
    api.render();
  }

  function setPlaybackRange() {
    const api = apiRef.current;
    const score = api?.score;
    if (!api || !score || score.masterBars.length === 0) return;
    const first = score.masterBars[Math.max(0, startBar - 1)];
    const last = score.masterBars[Math.min(score.masterBars.length - 1, endBar - 1)];
    if (!first || !last || first.start > last.start) return;
    api.playbackRange = {
      startTick: first.start,
      endTick: last.start + last.calculateDuration(),
    };
    api.isLooping = true;
    setIsLooping(true);
  }

  function addMediaSyncPoint() {
    const api = apiRef.current;
    const media = mediaRef.current;
    if (!api?.score || !api.player || !media) return;
    const barIndex = api.score.masterBars.reduce(
      (selected, bar, index) => bar.start <= api.player!.tickPosition ? index : selected,
      0,
    );
    const nextPoints = [
      ...syncPoints.filter((point) => point.barIndex !== barIndex),
      {
        barIndex,
        millisecondOffset: Math.round(media.currentTime * 1000),
        scoreMillisecondOffset: api.player.timePosition,
      },
    ].sort((left, right) => left.barIndex - right.barIndex);
    setSyncPoints(nextPoints);
    api.score.applyFlatSyncPoints(nextPoints.map((point) => ({
      barIndex: point.barIndex,
      millisecondOffset: point.millisecondOffset,
      barPosition: 0,
      barOccurence: 0,
    })));
    api.updateSyncPoints();
  }

  function removeMediaSyncPoint(barIndex: number) {
    const api = apiRef.current;
    const nextPoints = syncPoints.filter((point) => point.barIndex !== barIndex);
    setSyncPoints(nextPoints);
    if (api?.score) {
      api.score.applyFlatSyncPoints(nextPoints.map((point) => ({
        barIndex: point.barIndex,
        millisecondOffset: point.millisecondOffset,
        barPosition: 0,
        barOccurence: 0,
      })));
      api.updateSyncPoints();
    }
  }

  function handleMediaFile(file?: File) {
    if (!file) return;
    if (mediaUrlRef.current) URL.revokeObjectURL(mediaUrlRef.current);
    const url = URL.createObjectURL(file);
    mediaUrlRef.current = url;
    setMediaUrl(url);
    setMediaKind(file.type.startsWith("video/") ? "video" : "audio");
    setMediaDuration(0);
    setMediaTime(0);
    setIsMediaSyncing(true);
    if (apiRef.current?.player) apiRef.current.player.pause();
    setIsPlaying(false);
  }

  async function loadSoundFont(file?: File) {
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) {
      setError("SoundFont files must be 100 MB or smaller.");
      return;
    }
    try {
      const api = apiRef.current;
      if (!api || !playerReady) throw new Error("The score player is not ready.");
      const loaded = api.loadSoundFont(new Uint8Array(await file.arrayBuffer()), false);
      if (!loaded) throw new Error("AlphaTab could not load this SoundFont file.");
      setSoundFontName(file.name);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t("tab.scoreLoadError"));
    }
  }

  async function enumerateOutputDevices() {
    try {
      const devices = await apiRef.current?.enumerateOutputDevices();
      if (!devices) return;
      setOutputDevices(devices);
    } catch (deviceError) {
      setError(deviceError instanceof Error ? deviceError.message : t("tab.scoreLoadError"));
    }
  }

  async function selectOutputDevice(deviceId: string) {
    const api = apiRef.current;
    if (!api) return;
    try {
      const device = outputDevices.find((item) => item.deviceId === deviceId) ?? null;
      await api.setOutputDevice(device);
      setOutputDeviceId(deviceId);
    } catch (deviceError) {
      setError(deviceError instanceof Error ? deviceError.message : t("tab.scoreLoadError"));
    }
  }

  function togglePlayback() {
    const api = apiRef.current;
    const media = mediaRef.current;
    if (media && isMediaSyncing) {
      if (media.paused) {
        api?.player?.pause();
        void media.play().catch((playError: unknown) => {
          setError(playError instanceof Error ? playError.message : t("tab.scoreLoadError"));
        });
      } else {
        media.pause();
      }
      return;
    }
    api?.playPause();
  }

  function stopPlayback() {
    const media = mediaRef.current;
    if (media && isMediaSyncing) {
      media.pause();
      media.currentTime = 0;
    }
    apiRef.current?.stop();
    setIsPlaying(false);
  }

  async function exportAudio() {
    const api = apiRef.current;
    if (!api?.score) return;
    setIsExportingAudio(true);
    let audioExporter: Awaited<ReturnType<AlphaTabApi["exportAudio"]>> | null = null;
    try {
      const settings = new synth.AudioExportOptions();
      settings.sampleRate = 44100;
      settings.masterVolume = 0.8;
      settings.metronomeVolume = metronome ? 0.5 : 0;
      audioExporter = await api.exportAudio(settings);
      const chunks: Float32Array[] = [];
      while (true) {
        const chunk = await audioExporter.render(500);
        if (!chunk) break;
        chunks.push(chunk.samples);
      }
      downloadFileBlob(`${fileName.replace(/\.[^.]+$/, "")}.wav`, wavBlob(chunks, settings.sampleRate));
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : t("tab.scoreExportError"));
    } finally {
      audioExporter?.destroy();
      setIsExportingAudio(false);
    }
  }

  function exportGuitarPro() {
    const api = apiRef.current;
    if (!api?.score) return;
    try {
      const data = new exporter.Gp7Exporter().export(api.score, api.settings);
      const buffer = new ArrayBuffer(data.byteLength);
      new Uint8Array(buffer).set(data);
      downloadFileBlob(`${fileName.replace(/\.[^.]+$/, "")}.gp`, new Blob([buffer], { type: "application/octet-stream" }));
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : t("tab.scoreExportError"));
    }
  }

  function exportAlphaTex() {
    const api = apiRef.current;
    if (!api?.score) return;
    try {
      const text = new exporter.AlphaTexExporter().exportToString(api.score, api.settings);
      downloadFileBlob(`${fileName.replace(/\.[^.]+$/, "")}.atex`, new Blob([text], { type: "text/plain;charset=utf-8" }));
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : t("tab.scoreExportError"));
    }
  }

  function exportMusicXml() {
    const api = apiRef.current;
    if (!api?.score) return;
    try {
      const xml = exportAlphaTabScoreToMusicXML(api.score);
      downloadFileBlob(
        `${fileName.replace(/\.[^.]+$/, "")}.musicxml`,
        new Blob([xml], { type: "application/vnd.recordare.musicxml+xml" }),
      );
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : t("tab.scoreExportError"));
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="glass-pill px-3 py-2 text-xs font-bold disabled:opacity-50"
          onClick={togglePlayback}
          disabled={!playerReady && !(mediaUrl && isMediaSyncing)}
        >
          {isPlaying ? <Pause className="mr-1 inline h-3.5 w-3.5" /> : <Play className="mr-1 inline h-3.5 w-3.5" />}
          {isPlaying ? t("tab.scorePause") : t("tab.scorePlay")}
        </button>
        <button
          type="button"
          className="glass-pill px-3 py-2 text-xs font-bold disabled:opacity-50"
          onClick={() => {
            const api = apiRef.current;
            const beat = api?.tickCache?.findBeat(
              new Set(visibleTrackIndexes),
              api.player?.tickPosition ?? position.tick,
            )?.beat;
            if (api && beat) api.playBeat(beat);
          }}
          disabled={!playerReady || visibleTrackIndexes.length === 0}
        >
          <Music2 className="mr-1 inline h-3.5 w-3.5" />{t("tab.scoreAuditionBeat")}
        </button>
        <button
          type="button"
          className={`glass-pill px-3 py-2 text-xs font-bold ${isLooping ? "glass-pill-active text-[var(--color-mint)]" : ""}`}
          onClick={() => {
            const api = apiRef.current;
            if (!api) return;
            api.isLooping = !api.isLooping;
            if (!api.isLooping) api.playbackRange = null;
            setIsLooping(api.isLooping);
          }}
          disabled={!playerReady}
          aria-pressed={isLooping}
        >
          {t("tab.scoreLoop")}
        </button>
        <button
          type="button"
          className="glass-pill px-3 py-2 text-xs font-bold disabled:opacity-50"
          onClick={stopPlayback}
          disabled={!playerReady}
        >
          <Square className="mr-1 inline h-3.5 w-3.5" />{t("common.stop")}
        </button>
        {trackCount > 0 && <span className="text-xs text-[var(--color-sand-2)]">{trackCount} {t("tab.scoreTracks")}</span>}
        <button
          type="button"
          className="glass-pill px-3 py-2 text-xs font-bold"
          onClick={() => setShowAdvancedControls((current) => !current)}
          aria-expanded={showAdvancedControls}
        >
          {showAdvancedControls ? <Minimize2 className="mr-1 inline h-3.5 w-3.5" /> : <Maximize2 className="mr-1 inline h-3.5 w-3.5" />}
          {t("tab.scoreAdvanced")}
        </button>
      </div>

      {scoreLoaded && (
        <div className="space-y-3 rounded-xl border border-white/10 bg-black/10 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs">
              {t("tab.scoreSeek")}
              <input
                type="range"
                min={0}
                max={Math.max(totalTicks, 1)}
                value={Math.min(position.tick, totalTicks)}
                onChange={(event) => {
                  const api = apiRef.current;
                  if (api?.player) {
                    api.player.tickPosition = Number(event.target.value);
                    if (mediaRef.current && isMediaSyncing) {
                      const anchoredMediaMs = mapScoreTimeToMediaTime(api.player.timePosition) ??
                        mapTickToMediaTime(api.player.tickPosition);
                      mediaRef.current.currentTime = anchoredMediaMs !== null
                        ? anchoredMediaMs / 1000
                        : Math.max(0, api.player.timePosition / 1000 - mediaOffset);
                    }
                  }
                }}
                className="w-40 accent-[var(--color-mint)]"
              />
            </label>
            <label className="flex items-center gap-2 text-xs">
              {t("tab.scoreSpeed")}
              <input
                type="range"
                min={0.5}
                max={1.5}
                step={0.05}
                value={playbackSpeed}
                onChange={(event) => {
                  const speed = Number(event.target.value);
                  setPlaybackSpeed(speed);
                  if (apiRef.current?.player) apiRef.current.player.playbackSpeed = speed;
                  if (mediaRef.current) mediaRef.current.playbackRate = speed;
                }}
                className="w-24 accent-[var(--color-mint)]"
              />
              <span>{playbackSpeed.toFixed(2)}×</span>
            </label>
            <label className="flex items-center gap-2 text-xs">
              {t("tab.scoreMasterVolume")}
              <input
                type="range"
                min={0}
                max={3}
                step={0.05}
                value={masterVolume}
                onChange={(event) => {
                  const volume = Number(event.target.value);
                  setMasterVolume(volume);
                  if (apiRef.current?.player) apiRef.current.player.masterVolume = volume;
                }}
                className="w-24 accent-[var(--color-mint)]"
              />
              {Math.round(masterVolume * 100)}%
            </label>
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={metronome}
                onChange={(event) => {
                  setMetronome(event.target.checked);
                  if (apiRef.current?.player) apiRef.current.player.metronomeVolume = event.target.checked ? 0.65 : 0;
                }}
              />
              {t("tab.scoreMetronome")}
            </label>
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={countIn}
                onChange={(event) => {
                  setCountIn(event.target.checked);
                  if (apiRef.current?.player) apiRef.current.player.countInVolume = event.target.checked ? 0.65 : 0;
                }}
              />
              {t("tab.scoreCountIn")}
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span>{t("tab.scoreRange")}</span>
            <select className="field w-20 py-1 text-xs" value={startBar} onChange={(event) => setStartBar(Number(event.target.value))}>
              {Array.from({ length: tracks[0]?.score.masterBars.length ?? 0 }, (_, index) => index + 1)
                .map((bar) => <option key={bar} value={bar}>{bar}</option>)}
            </select>
            <span>–</span>
            <select className="field w-20 py-1 text-xs" value={endBar} onChange={(event) => setEndBar(Number(event.target.value))}>
              {Array.from({ length: tracks[0]?.score.masterBars.length ?? 0 }, (_, index) => index + 1)
                .map((bar) => <option key={bar} value={bar}>{bar}</option>)}
            </select>
            <button type="button" className="glass-pill px-2 py-1 font-bold" onClick={setPlaybackRange}>{t("tab.scoreLoopRange")}</button>
            {rangeSelected && (
              <button
                type="button"
                className="glass-pill px-2 py-1"
                onClick={() => {
                  const api = apiRef.current;
                  if (!api) return;
                  api.applyPlaybackRangeFromHighlight();
                  api.isLooping = true;
                  setIsLooping(true);
                }}
              >
                {t("tab.scoreUseSelection")}
              </button>
            )}
            <button
              type="button"
              className="glass-pill px-2 py-1"
              onClick={() => {
                apiRef.current?.clearPlaybackRangeHighlight();
                if (apiRef.current) {
                  apiRef.current.playbackRange = null;
                  apiRef.current.isLooping = false;
                }
                setIsLooping(false);
              }}
            >
              <RotateCcw className="mr-1 inline h-3 w-3" />{t("tab.scoreClearRange")}
            </button>
          </div>
        </div>
      )}

      {showAdvancedControls && scoreLoaded && (
        <div className="space-y-4 rounded-xl border border-white/10 bg-black/10 p-3">
          <section className="space-y-2">
            <h4 className="text-xs font-bold">{t("tab.scoreTracks")}</h4>
            {tracks.map((track, index) => {
              const mix = trackMixes[index];
              if (!mix) return null;
              const visible = visibleTrackIndexes.includes(index);
              return (
                <div key={`${index}-${track.name}`} className="flex flex-wrap items-center gap-2 border-t border-white/5 pt-2 text-xs">
                  <button
                    type="button"
                    className="glass-pill p-1.5"
                    aria-label={`${visible ? t("tab.scoreHideTrack") : t("tab.scoreShowTrack")} ${track.name}`}
                    onClick={() => renderVisibleTracks(visible
                      ? visibleTrackIndexes.filter((item) => item !== index)
                      : [...visibleTrackIndexes, index].sort((a, b) => a - b))}
                  >
                    {visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>
                  <span className="min-w-24 flex-1 font-semibold">{track.name}</span>
                  <button type="button" className="glass-pill px-2 py-1" onClick={() => setTrackMix(index, { muted: !mix.muted })}>
                    {mix.muted ? t("tab.scoreUnmute") : t("tab.scoreMute")}
                  </button>
                  <button type="button" className="glass-pill px-2 py-1" onClick={() => setTrackMix(index, { solo: !mix.solo })}>
                    {mix.solo ? t("tab.scoreUnsolo") : t("tab.scoreSolo")}
                  </button>
                  <label className="flex items-center gap-1">
                    <Volume2 className="h-3.5 w-3.5" />
                    <input type="range" min={0} max={3} step={0.05} value={mix.volume}
                      onChange={(event) => setTrackMix(index, { volume: Number(event.target.value) })} className="w-20" />
                  </label>
                  <label className="flex items-center gap-1">
                    {t("tab.scorePan")}
                    <input type="range" min={0} max={16} step={1} value={mix.pan}
                      onChange={(event) => setTrackMix(index, { pan: Number(event.target.value) })} className="w-16" />
                  </label>
                  <label className="flex items-center gap-1">
                    {t("tab.scoreTranspose")}
                    <select className="field w-16 py-1" value={mix.transpose}
                      onChange={(event) => setTrackMix(index, { transpose: Number(event.target.value) })}>
                      {Array.from({ length: 25 }, (_, semitone) => semitone - 12)
                        .map((semitone) => <option key={semitone} value={semitone}>{semitone > 0 ? `+${semitone}` : semitone}</option>)}
                    </select>
                  </label>
                </div>
              );
            })}
          </section>

          <section className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-3 text-xs">
            <label className="flex items-center gap-2">
              {t("tab.scoreLayout")}
              <select className="field py-1" value={layoutMode} onChange={(event) => updateRenderSettings({ layoutMode: Number(event.target.value) as LayoutMode })}>
                <option value={LayoutMode.Page}>{t("tab.scorePageLayout")}</option>
                <option value={LayoutMode.Horizontal}>{t("tab.scoreHorizontalLayout")}</option>
                <option value={LayoutMode.Parchment}>Parchment</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              {t("tab.scoreZoom")}
              <input type="range" min={0.6} max={1.6} step={0.05} value={scale}
                onChange={(event) => updateRenderSettings({ scale: Number(event.target.value) })} />
              {Math.round(scale * 100)}%
            </label>
            <label className="flex items-center gap-2">
              {t("tab.scoreSpacing")}
              <input type="range" min={1.2} max={2} step={0.05} value={spacingRatio}
                onChange={(event) => updateRenderSettings({ spacingRatio: Number(event.target.value) })} />
              {spacingRatio.toFixed(2)}
            </label>
            <label className="flex items-center gap-2">
              {t("tab.scoreStretch")}
              <input type="range" min={0.1} max={2} step={0.05} value={stretchForce}
                onChange={(event) => updateRenderSettings({ stretchForce: Number(event.target.value) })} />
              {stretchForce.toFixed(2)}
            </label>
            <label className="flex items-center gap-2">
              {t("tab.scoreLastFill")}
              <input type="range" min={0} max={1} step={0.05} value={lastSystemFillThreshold}
                onChange={(event) => updateRenderSettings({ lastSystemFillThreshold: Number(event.target.value) })} />
              {Math.round((1 - lastSystemFillThreshold) * 100)}%
            </label>
            <label className="flex items-center gap-2">
              {t("tab.scoreScrollMode")}
              <select
                className="field py-1"
                value={scrollMode}
                onChange={(event) => {
                  const nextMode = Number(event.target.value) as ScrollMode;
                  setScrollMode(nextMode);
                  if (apiRef.current) {
                    apiRef.current.settings.player.scrollMode = nextMode;
                    apiRef.current.render();
                  }
                }}
              >
                <option value={ScrollMode.Off}>Off</option>
                <option value={ScrollMode.Continuous}>Continuous</option>
                <option value={ScrollMode.OffScreen}>Off-screen</option>
                <option value={ScrollMode.Smooth}>Smooth</option>
              </select>
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={notation.tabs} onChange={(event) => updateNotation({ tabs: event.target.checked })} />
              {t("tab.scoreTablature")}
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={notation.standard} onChange={(event) => updateNotation({ standard: event.target.checked })} />
              {t("tab.scoreStandardNotation")}
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={notation.slash} onChange={(event) => updateNotation({ slash: event.target.checked })} />
              {t("tab.scoreSlashNotation")}
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={notation.numbered} onChange={(event) => updateNotation({ numbered: event.target.checked })} />
              {t("tab.scoreNumberedNotation")}
            </label>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={hideDynamics}
                onChange={(event) => {
                  const hidden = event.target.checked;
                  setHideDynamics(hidden);
                  if (apiRef.current?.score) {
                    apiRef.current.score.stylesheet.hideDynamics = hidden;
                    apiRef.current.render();
                  }
                }}
              />
              {t("tab.scoreHideDynamics")}
            </label>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={showChordDiagrams}
                onChange={(event) => {
                  const shown = event.target.checked;
                  setShowChordDiagrams(shown);
                  if (apiRef.current?.score) {
                    apiRef.current.score.stylesheet.globalDisplayChordDiagramsInScore = shown;
                    apiRef.current.render();
                  }
                }}
              />
              {t("tab.scoreChordDiagrams")}
            </label>
            <label className="flex items-center gap-1">
              {t("tab.scoreSwingFeel")}
              <input
                type="checkbox"
                checked={tripletFeel}
                onChange={(event) => {
                  const enabled = event.target.checked;
                  setTripletFeel(enabled);
                  if (apiRef.current) {
                    apiRef.current.settings.player.playTripletFeel = enabled;
                    regeneratePlayerMidi(apiRef.current);
                  }
                }}
              />
            </label>
            <button type="button" className="glass-pill px-2 py-1" onClick={() => apiRef.current?.print()}>
              <Printer className="mr-1 inline h-3.5 w-3.5" />{t("tab.scorePrint")}
            </button>
          </section>

          <section className="space-y-2 border-t border-white/10 pt-3 text-xs">
            <label className="flex flex-wrap items-center gap-2">
              {t("tab.scoreSyncMedia")}
              <input type="file" accept="audio/*,video/*" onChange={(event) => handleMediaFile(event.target.files?.[0])} />
              <input type="checkbox" checked={isMediaSyncing} disabled={!mediaUrl}
                onChange={(event) => {
                  const enabled = event.target.checked;
                  setIsMediaSyncing(enabled);
                  if (!enabled) mediaRef.current?.pause();
                }} />
              {t("tab.scoreEnableSync")}
            </label>
            {mediaUrl && (
              <div className="space-y-2">
                <label className="flex items-center gap-2">
                  {t("tab.scoreMediaTimeline")}
                  <input
                    type="range"
                    min={0}
                    max={Math.max(mediaDuration, 0.1)}
                    step={0.05}
                    value={Math.min(mediaTime, mediaDuration || 0)}
                    onChange={(event) => {
                      const nextTime = Number(event.target.value);
                      setMediaTime(nextTime);
                      if (mediaRef.current) mediaRef.current.currentTime = nextTime;
                    }}
                    disabled={mediaDuration <= 0}
                    className="min-w-40 flex-1 accent-[var(--color-mint)]"
                    aria-label={t("tab.scoreMediaTimeline")}
                  />
                  <span>{mediaTime.toFixed(1)}s / {mediaDuration.toFixed(1)}s</span>
                </label>
                <div className="relative h-2 rounded-full bg-white/10" aria-hidden="true">
                  {mediaDuration > 0 && syncPoints.map((point) => (
                    <span
                      key={point.barIndex}
                      className="absolute top-0 h-2 w-0.5 bg-[var(--color-brass)]"
                      style={{
                        left: `${Math.min(100, point.millisecondOffset / (mediaDuration * 1000) * 100)}%`,
                      }}
                    />
                  ))}
                </div>
                <label className="flex items-center gap-2">
                  {t("tab.scoreMediaOffset")}
                  <input type="range" min={-10} max={10} step={0.1} value={mediaOffset}
                    onChange={(event) => setMediaOffset(Number(event.target.value))} />
                  {mediaOffset.toFixed(1)}s
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="glass-pill px-2 py-1"
                    onClick={addMediaSyncPoint}
                    disabled={!playerReady}
                  >
                    {t("tab.scoreAddSyncPoint")}
                  </button>
                  {syncPoints.map((point) => (
                    <span key={point.barIndex} className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-1">
                      {point.barIndex + 1} · {(point.millisecondOffset / 1000).toFixed(2)}s
                      <button
                        type="button"
                        aria-label={`${t("tab.scoreRemoveSyncPoint")} ${point.barIndex + 1}`}
                        className="text-red-300"
                        onClick={() => removeMediaSyncPoint(point.barIndex)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                {mediaKind === "audio" ? (
                  <audio
                    ref={(element) => { mediaRef.current = element; }}
                    src={mediaUrl}
                    controls
                    className="w-full"
                    onLoadedMetadata={(event) => {
                      setMediaDuration(event.currentTarget.duration || 0);
                      setMediaTime(event.currentTarget.currentTime);
                    }}
                    onTimeUpdate={(event) => setMediaTime(event.currentTarget.currentTime)}
                    onPlay={() => {
                      apiRef.current?.player?.pause();
                      setIsPlaying(true);
                    }}
                    onPause={() => setIsPlaying(false)}
                  />
                ) : (
                  <video
                    ref={(element) => { mediaRef.current = element; }}
                    src={mediaUrl}
                    controls
                    className="max-h-64 w-full"
                    onLoadedMetadata={(event) => {
                      setMediaDuration(event.currentTarget.duration || 0);
                      setMediaTime(event.currentTarget.currentTime);
                    }}
                    onTimeUpdate={(event) => setMediaTime(event.currentTarget.currentTime)}
                    onPlay={() => {
                      apiRef.current?.player?.pause();
                      setIsPlaying(true);
                    }}
                    onPause={() => setIsPlaying(false)}
                  />
                )}
              </div>
            )}
          </section>

          <section className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-3 text-xs">
            <label className="flex items-center gap-2">
              {t("tab.scoreSoundFont")}
              <input
                type="file"
                accept=".sf2,.sf3,audio/x-soundfont"
                onChange={(event) => void loadSoundFont(event.target.files?.[0])}
              />
            </label>
            {soundFontName && <span>{soundFontName}</span>}
            <button type="button" className="glass-pill px-2 py-1" onClick={() => void enumerateOutputDevices()}>
              {t("tab.scoreOutputDevice")}
            </button>
            {outputDevices.length > 0 && (
              <select
                className="field py-1"
                value={outputDeviceId}
                onChange={(event) => void selectOutputDevice(event.target.value)}
              >
                <option value="">Default</option>
                {outputDevices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>{device.label}</option>
                ))}
              </select>
            )}
            {recentMidiNotes.length > 0 && (
              <span className="rounded-full bg-[var(--color-mint)]/10 px-2 py-1" aria-live="polite">
                {t("tab.scoreMidiActivity")}: {recentMidiNotes.join(" · ")}
              </span>
            )}
          </section>

          <section className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
            <button type="button" className="glass-pill px-2 py-1 text-xs" onClick={exportGuitarPro}>
              <Download className="mr-1 inline h-3.5 w-3.5" />{t("tab.scoreExportGp")}
            </button>
            <button type="button" className="glass-pill px-2 py-1 text-xs" onClick={exportAlphaTex}>
              <FileMusic className="mr-1 inline h-3.5 w-3.5" />{t("tab.scoreExportTex")}
            </button>
            <button type="button" className="glass-pill px-2 py-1 text-xs" onClick={exportMusicXml}>
              <FileMusic className="mr-1 inline h-3.5 w-3.5" />{t("tab.scoreExportMusicXml")}
            </button>
            <button type="button" className="glass-pill px-2 py-1 text-xs" onClick={() => apiRef.current?.downloadMidi()}>
              <Music2 className="mr-1 inline h-3.5 w-3.5" />{t("tab.scoreExportMidi")}
            </button>
            <button type="button" className="glass-pill px-2 py-1 text-xs" onClick={() => void exportAudio()} disabled={isExportingAudio}>
              <FileAudio className="mr-1 inline h-3.5 w-3.5" />{isExportingAudio ? t("tab.scoreExporting") : t("tab.scoreExportWav")}
            </button>
          </section>
        </div>
      )}

      {error ? (
        <p role="alert" className="rounded-xl border border-red-400/30 bg-red-950/30 p-3 text-sm text-red-200">
          {t("tab.scoreLoadError")}: {error}
        </p>
      ) : !scoreLoaded ? (
        <p role="status" className="text-sm text-[var(--color-sand-2)]">{t("tab.scoreLoading")}</p>
      ) : null}

      <div
        ref={hostRef}
        aria-label={`${t("tab.scoreViewer")}: ${fileName}`}
        className="max-h-[70vh] overflow-auto rounded-xl bg-white p-3 text-black"
      />
    </div>
  );
}
