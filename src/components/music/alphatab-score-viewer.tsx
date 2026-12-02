"use client";

import { useEffect, useRef, useState } from "react";
import { AlphaTabApi, synth } from "@coderline/alphatab";

import { useI18n } from "@/components/language-provider";
import { alphaTabScoreToAscii } from "@/lib/music/alphatab-ascii";

type AlphaTabScoreViewerProps = {
  fileName: string;
  bytes: Uint8Array;
  onLoadStateChange: (loaded: boolean) => void;
  onAsciiChange: (ascii: string) => void;
};

export function AlphaTabScoreViewer({
  fileName,
  bytes,
  onLoadStateChange,
  onAsciiChange,
}: AlphaTabScoreViewerProps) {
  const { t } = useI18n();
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<AlphaTabApi | null>(null);
  const [scoreLoaded, setScoreLoaded] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [trackCount, setTrackCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const api = new AlphaTabApi(host, {
      core: {
        fontDirectory: "/alphatab/font/",
      },
      player: {
        enablePlayer: true,
        enableCursor: true,
        soundFont: "/alphatab/soundfont/sonivox.sf2",
      },
    });
    apiRef.current = api;

    let disposed = false;
    let hasLoadedScore = false;
    api.scoreLoaded.on((score) => {
      if (disposed) return;
      hasLoadedScore = true;
      api.renderTracks(score.tracks);
      setTrackCount(score.tracks.length);
      setScoreLoaded(true);
      onLoadStateChange(true);
      onAsciiChange(alphaTabScoreToAscii(score));
    });
    api.playerReady.on(() => {
      if (!disposed) setPlayerReady(true);
    });
    api.playerStateChanged.on((event) => {
      if (!disposed) setIsPlaying(event.state === synth.PlayerState.Playing);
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
  }, [bytes, fileName, onAsciiChange, onLoadStateChange, t]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="glass-pill px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => apiRef.current?.playPause()}
          disabled={!playerReady}
        >
          {isPlaying ? t("tab.scorePause") : t("tab.scorePlay")}
        </button>
        <button
          type="button"
          className={`glass-pill px-3 py-2 text-xs font-bold ${isLooping ? "glass-pill-active text-[var(--color-mint)]" : ""}`}
          onClick={() => {
            const api = apiRef.current;
            if (!api) return;
            api.isLooping = !api.isLooping;
            setIsLooping(api.isLooping);
          }}
          disabled={!playerReady}
          aria-pressed={isLooping}
        >
          {t("tab.scoreLoop")}
        </button>
        <button
          type="button"
          className="glass-pill px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => apiRef.current?.stop()}
          disabled={!playerReady}
        >
          {t("common.stop")}
        </button>
        {trackCount > 0 && (
          <span className="text-xs text-[var(--color-sand-2)]">
            {trackCount} {t("tab.scoreTracks")}
          </span>
        )}
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-red-400/30 bg-red-950/30 p-3 text-sm text-red-200">
          {t("tab.scoreLoadError")}: {error}
        </p>
      ) : !scoreLoaded ? (
        <p role="status" className="text-sm text-[var(--color-sand-2)]">
          {t("tab.scoreLoading")}
        </p>
      ) : null}

      <div
        ref={hostRef}
        aria-label={`${t("tab.scoreViewer")}: ${fileName}`}
        className="max-h-[70vh] overflow-auto rounded-xl bg-white p-3 text-black"
      />
    </div>
  );
}
