"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

/** Exposed playback controls for the alphaTab player. */
export interface AlphaTabPlayerControls {
  playing: boolean;
  offsetMs: number;
  play: () => void;
  pause: () => void;
  stop: () => void;
  seek: (ms: number) => void;
  /** Change the playback tempo in BPM. */
  setTempo: (bpm: number) => void;
  changeTrackMute: (trackIndex: number, muted: boolean) => void;
  changeTrackSolo: (trackIndex: number, soloed: boolean) => void;
  changeTrackVolume: (trackIndex: number, volume: number) => void;
}

export interface AlphaTabPlayerProps {
  /** alphaTab-supported content. Use `toAlphaTex(...)` for our grid. */
  content: string;
  /** How `content` is encoded: "alphatex" | "musicxml" | "grid" */
  format: "alphatex" | "musicxml" | "grid" | "gp3" | "gp4" | "gp5" | "gpx" | "gp" | "mxl";
  /** Sync the parent on playback changes */
  onPlayingChange?: (playing: boolean, state: "playing" | "paused" | "stopped" | "ended") => void;
  /** Sync the parent on position change (currentTime in ms) */
  onPositionChange?: (currentTimeMs: number, totalMs: number) => void;
  /** Callback when alphaTab is ready */
  onReady?: () => void;
  className?: string;
  tabIndex?: number;
  /** Imperative playback controls exposed via `forwardRef`. */
  controls: AlphaTabPlayerControls;
}

let alphaTabModule: any = null;

function getAlphaTab(): Promise<any> {
  if (!alphaTabModule) {
    alphaTabModule = import("@coderline/alphatab");
  }
  return alphaTabModule;
}

const AlphaTabPlayerImpl = forwardRef<AlphaTabPlayerControls, AlphaTabPlayerProps>(
  function AlphaTabPlayer(
    {
      content,
      format,
      onPlayingChange,
      onPositionChange,
      onReady,
      className = "",
      tabIndex,
      controls,
    }: AlphaTabPlayerProps,
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const apiRef = useRef<any>(null);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [beatMs, setBeatMs] = useState(0);
    const [totalMs, setTotalMs] = useState(0);
    const [progress, setProgress] = useState(0); // 0..1
    const [playing, setPlaying] = useState(false);

    const setupEvents = useCallback(() => {
      const api = apiRef.current;
      if (!api) return;

      const subscribe = <K extends keyof any>(event: K, handler: any) => {
        const emitter = api[event];
        if (emitter && typeof emitter.on === "function") {
          emitter.on(handler);
          return () => emitter.off(handler);
        }
        return undefined;
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const onPlaying = (state: any) => {
        const playing = state === "playing" || state === "started" || state === "running";
        onPlayingChange?.(playing, state as any);
      };

      // alphaTab state emitter
      subscribe("stateChanged", (e: any) => {
        const st = e?.newState ?? e?.state ?? api.state;
        onPlaying(st);
        setPlaying(st === "playing" || st === "started" || st === "running");
      });

      // alphaTab finished event
      subscribe("finished", () => {
        setPlaying(false);
        onPlayingChange?.(false, "ended");
      });

      // alphaTab position changed (ms)
      subscribe("positionChanged", (e: any) => {
        const cur = e?.currentTime ?? api.currentTime;
        const tot = e?.endTime ?? api.totalTime;
        if (cur != null && tot != null && tot > 0) {
          setBeatMs(cur);
          setTotalMs(tot);
          setProgress(cur / tot);
        }
        onPositionChange?.(cur ?? 0, tot ?? 0);
      });
    }, [onPlayingChange, onPositionChange, onReady]);

    useEffect(() => {
      (async () => {
        try {
          const mod = await getAlphaTab();
          const container = containerRef.current;
          if (!container) return;

          const api = new mod.AlphaTabApi(container, {
            display: {
              scale: 1.0,
              showStandardNotation: true,
              showTablature: true,
              showPiano: false,
              showSlashNotation: false,
              showNumberedNotation: false,
              showFretboard: false,
              layoutMode: "Page",
            },
            player: {
              tempo: 120,
              countIn: false,
              metronome: false,
              outputMode: "WebAudioAudioWorklets",
            },
            core: {},
            notation: {},
            importer: {},
          });

          apiRef.current = api;
          setupEvents();
          setReady(true);
          onReady?.();
        } catch (err: any) {
          setError(err?.message || String(err));
        }
      })();
    }, [format, setupEvents]);

    // Reload when score content changes.
    const prevContent = useRef(content);
    useEffect(() => {
      const api = apiRef.current;
      if (!api || !ready) return;
      if (content === prevContent.current) return;
      prevContent.current = content;
      try {
        if (format === "alphatex") {
          api.tex(content);
        } else {
          const bytes = new TextEncoder().encode(content);
          api.load(bytes, [0]);
        }
      } catch (err: any) {
        setError(err?.message || String(err));
      }
    }, [content, format, ready]);

    useImperativeHandle<AlphaTabPlayerControls, AlphaTabPlayerControls>(ref, () => ({
      play: () => {
        const api = apiRef.current;
        if (api) api.play();
      },
      pause: () => {
        const api = apiRef.current;
        if (api) api.pause();
      },
      stop: () => {
        const api = apiRef.current;
        if (api) api.stop();
      },
      seek: (posMs: number) => {
        const api = apiRef.current;
        if (api) api.seek(posMs);
      },
      setTempo: (bpm: number) => {
        const api = apiRef.current;
        if (api) api.tempo = bpm;
      },
      changeTrackMute: (trackIndex: number, muted: boolean) => {
        const api = apiRef.current;
        if (api) {
          const tracks = api.score?.tracks ?? [];
          if (trackIndex >= 0 && trackIndex < tracks.length) {
            api.changeTrackMute([tracks[trackIndex]], muted);
          }
        }
      },
      changeTrackSolo: (trackIndex: number, soloed: boolean) => {
        const api = apiRef.current;
        if (api) {
          const tracks = api.score?.tracks ?? [];
          if (trackIndex >= 0 && trackIndex < tracks.length) {
            api.changeTrackSolo([tracks[trackIndex]], soloed);
          }
        }
      },
      changeTrackVolume: (trackIndex: number, volume: number) => {
        const api = apiRef.current;
        if (api) {
          const tracks = api.score?.tracks ?? [];
          if (trackIndex >= 0 && trackIndex < tracks.length) {
            api.changeTrackVolume([tracks[trackIndex]], volume);
          }
        }
      },
      playing: playing,
      offsetMs: beatMs,
    }), [format, playing]);

    return (
      <div
        ref={containerRef}
        className={`alpha-tab-player relative w-full overflow-hidden rounded-xl border border-white/10 bg-black/20 ${className}`}
        tabIndex={tabIndex}
        aria-label="alphaTab notation player"
      >
        {!ready && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-[var(--color-sand-2)]">
            Loading notation…
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center rounded p-4 text-xs text-red-400">
            {error}
          </div>
        )}
        {ready && (
          <div className="absolute inset-0">
            <div
              className="h-full w-full"
              data-alpha-tab-canvas
              dangerouslySetInnerHTML={{ __html: "" }}
            />
          </div>
        )}
      </div>
    );
  },
);

export { AlphaTabPlayerImpl as AlphaTabPlayer };
