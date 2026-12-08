"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Spinner,
  useDisclosure,
} from "@heroui/react";
import {
  Book,
  CopyPlus,
  Eraser,
  Hash,
  Music2,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { useProductionSong } from "@/components/music/production-song-context";
import { readStoredRaw, removeStored, useCurrentUserId, userKey, writeStored } from "@/lib/persist";
import { StudioSidebar } from "@/components/music/studio-sidebar";
import { GlassSurface } from "@/components/ui/glass-surface";
import { countLineSyllables, transposeLyricsChords } from "@/lib/music/lyrics-helpers";
import {
  createSong,
  deleteSong,
  fetchProjects,
  fetchSongDetail,
  fetchSongs,
  saveSongPart,
  updateSong,
} from "@/lib/music/client";
import type { MusicProjectRecord, MusicSongDetail, MusicSongSummary } from "@/lib/music/types";
import { opaqueModalProps } from "@/lib/ui/modal-styles";

function lyricsStats(text: string) {
  const lines = text.split("\n").filter((line) => line.trim()).length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const syllables = (text.toLowerCase().match(/[aeiouáéíóúü]+/g) || []).length;
  const estSeconds = words > 0 ? Math.max(5, Math.round(syllables / 3.2)) : 0;
  return { lines, words, syllables, estSeconds };
}

export function LyricsLibraryClient({ showLibrary = true }: { showLibrary?: boolean }) {
  const { selectedSongId: hubSongId, setSelectedSongId: setHubSongId } = useProductionSong();
  const [songs, setSongs] = useState<MusicSongSummary[]>([]);
  const [projects, setProjects] = useState<MusicProjectRecord[]>([]);
  const [selectedSong, setSelectedSong] = useState<MusicSongDetail | null>(null);
  const [selectedSongId, setSelectedSongId] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingLyrics, setSavingLyrics] = useState(false);
  const [search, setSearch] = useState("");
  const [genre, setGenre] = useState("");
  const [language, setLanguage] = useState("");
  const [dirty, setDirty] = useState(false);
  const [showSyllableGuide, setShowSyllableGuide] = useState(false);
  const savedSnapshotRef = useRef("");
  const userId = useCurrentUserId();
  const [lyricsDraftAvailable, setLyricsDraftAvailable] = useState(false);
  const discardedLyricsRef = useRef<string | null>(null);
  const lyricsDraftKey = userId && selectedSongId ? userKey(userId, `lyrics_draft:${selectedSongId}`) : null;

  const { isOpen: deleteOpen, onOpenChange: onDeleteOpenChange, onOpen: openDelete, onClose: closeDelete } = useDisclosure();

  const filteredSongs = useMemo(() => {
    const query = search.trim().toLowerCase();
    const genreQuery = genre.trim().toLowerCase();
    const languageQuery = language.trim().toLowerCase();
    return songs.filter((song) => {
      if (query && !song.title.toLowerCase().includes(query)) return false;
      if (genreQuery && !(song.genre || "").toLowerCase().includes(genreQuery)) return false;
      if (languageQuery && !(song.language || "").toLowerCase().includes(languageQuery)) return false;
      return true;
    });
  }, [songs, search, genre, language]);

  const stats = useMemo(() => lyricsStats(selectedSong?.song.lyrics_text ?? ""), [selectedSong]);

  function snapshotLyrics(song: MusicSongDetail) {
    return JSON.stringify({
      lyrics: song.song.lyrics_text ?? "",
      structure: song.song.structure_text ?? "",
    });
  }

  async function loadSong(songId: string, syncHub = true) {
    if (dirty && songId !== selectedSongId) {
      const proceed = window.confirm("You have unsaved changes. Discard them and switch songs?");
      if (!proceed) return;
      window.dispatchEvent(new CustomEvent("production-studio:dirty-state", {
        detail: { editorId: `lyrics:${selectedSongId}`, dirty: false },
      }));
    }
    setLoading(true);
    try {
      const songPayload = await fetchSongDetail(songId);
      setSelectedSong(songPayload.song);
      setSelectedSongId(songId);
      savedSnapshotRef.current = snapshotLyrics(songPayload.song);
      setDirty(false);
      if (syncHub && hubSongId !== songId) {
        setHubSongId(songId);
      }
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function loadProjects() {
    try {
      const payload = await fetchProjects();
      setProjects(payload.projects);
    } catch {
      setProjects([]);
    }
  }

  async function loadLibrary() {
    try {
      const payload = await fetchSongs();
      setSongs(payload.songs);
      await loadProjects();
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  async function createNewSong() {
    try {
      const response = await createSong({
        title: "New Song",
      });
      toast.success("Song created");
      await loadLibrary();
      const listPayload = await fetchSongs();
      setSongs(listPayload.songs);
      await loadSong(response.song.song.id);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const payload = await fetchSongs();
        if (cancelled) return;
        setSongs(payload.songs);
        try {
          const projectsPayload = await fetchProjects();
          if (!cancelled) setProjects(projectsPayload.projects);
        } catch {
          if (!cancelled) setProjects([]);
        }
        const initialId = hubSongId || payload.songs[0]?.id;
        if (initialId) {
          await loadSong(initialId, false);
        } else {
          setLoading(false);
        }
      } catch (error) {
        toast.error((error as Error).message);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hubSongId || hubSongId === selectedSongId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSong(hubSongId, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hubSongId]);

  useEffect(() => {
    if (!selectedSong) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDirty(false);
      return;
    }
    setDirty(snapshotLyrics(selectedSong) !== savedSnapshotRef.current);
  }, [selectedSong]);

  useEffect(() => {
    if (!selectedSongId) return;
    window.dispatchEvent(new CustomEvent("production-studio:dirty-state", {
      detail: { editorId: `lyrics:${selectedSongId}`, dirty },
    }));
  }, [dirty, selectedSongId]);

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // Autosave unsaved lyrics locally (per user + song); clean up once saved.
  useEffect(() => {
    if (!lyricsDraftKey) return;
    if (!selectedSong || !dirty) {
      if (!selectedSong) return;
      removeStored(lyricsDraftKey);
      return;
    }
    const snapshot = snapshotLyrics(selectedSong);
    if (snapshot === discardedLyricsRef.current) return;
    const timer = window.setTimeout(
      () => writeStored(lyricsDraftKey, { snapshot, at: Date.now() }),
      800,
    );
    return () => window.clearTimeout(timer);
  }, [selectedSong, dirty, lyricsDraftKey]);

  // Surface a restore banner when a local draft differs from the server version.
  useEffect(() => {
    discardedLyricsRef.current = null;
    let available = false;
    try {
      if (lyricsDraftKey && savedSnapshotRef.current) {
        const raw = readStoredRaw(lyricsDraftKey);
        if (raw) {
          const draft = JSON.parse(raw) as { snapshot?: string };
          available = Boolean(draft.snapshot) && draft.snapshot !== savedSnapshotRef.current;
        }
      }
    } catch {
      available = false;
    }
    setLyricsDraftAvailable(available);
  }, [lyricsDraftKey, selectedSongId]);

  function restoreLyricsDraft() {
    if (!lyricsDraftKey || !selectedSong) return;
    try {
      const raw = readStoredRaw(lyricsDraftKey);
      if (!raw) return;
      const draft = JSON.parse(raw) as { snapshot?: { lyrics?: string; structure?: string } | string };
      const parsed = typeof draft.snapshot === "string" ? JSON.parse(draft.snapshot) : draft.snapshot;
      if (!parsed) return;
      setSelectedSong({
        ...selectedSong,
        song: {
          ...selectedSong.song,
          lyrics_text: parsed.lyrics ?? selectedSong.song.lyrics_text,
          structure_text: parsed.structure ?? selectedSong.song.structure_text,
        },
      });
      discardedLyricsRef.current = null;
      setLyricsDraftAvailable(false);
      toast.success("Draft restored — keep editing, it keeps autosaving");
    } catch {
      toast.error("Could not restore draft");
    }
  }

  function discardLyricsDraft() {
    if (lyricsDraftKey) removeStored(lyricsDraftKey);
    discardedLyricsRef.current = selectedSong ? snapshotLyrics(selectedSong) : null;
    setLyricsDraftAvailable(false);
    toast.message("Draft discarded");
  }

  // persistSectionText function - Kept for reuse later (Song Sections moved to Song Studio)
  // async function persistSectionText(index: number, text: string) {
  //   if (!selectedSong) return;
  //   const section = selectedSong.sections[index];
  //   if (!section) return;
  //   try {
  //     const payload = await saveSongPart(selectedSong.song.id, {
  //       kind: "section",
  //       name: section.name,
  //       text,
  //       json: section.json,
  //     });
  //     setSelectedSong(payload.song);
  //     savedSnapshotRef.current = snapshotLyrics(payload.song);
  //     setDirty(false);
  //     toast.success(`Section "${section.name}" saved`);
  //   } catch (error) {
  //     toast.error((error as Error).message);
  //   }
  // }

  async function duplicateSong() {
    if (!selectedSong) return;
    try {
      const source = selectedSong;
      const payload = await createSong({
        title: `${source.song.title} (copy)`,
        topic: source.song.topic,
        emotion: source.song.emotion,
        genre: source.song.genre,
        language: source.song.language,
        reference_text: source.song.reference_text,
        lyrics_text: source.song.lyrics_text,
        song_json: source.song.song_json,
        melody_json: source.song.melody_json,
        midi_blueprints_json: source.song.midi_blueprints_json,
        production_json: source.song.production_json,
        metadata_json: source.song.metadata_json,
        bpm: source.song.bpm,
        musical_key: source.song.musical_key,
        structure_text: source.song.structure_text,
        hook_summary: source.song.hook_summary,
        vocal_style: source.song.vocal_style,
        instrumentation: source.song.instrumentation,
        mood_tags_json: source.song.mood_tags_json,
        sections: source.sections.map((item) => ({ name: item.name, text: item.text, json: item.json })),
        layers: source.layers.map((item) => ({ name: item.name, text: item.text, json: item.json })),
      });
      toast.success("Song duplicated");
      const listPayload = await fetchSongs();
      setSongs(listPayload.songs);
      await loadProjects();
      setHubSongId(payload.song.song.id);
      await loadSong(payload.song.song.id, false);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  const persistLyrics = useCallback(async (reportFailure = false) => {
    if (!selectedSong) return;
    setSavingLyrics(true);
    try {
      const payload = await updateSong(selectedSong.song.id, {
        lyrics_text: selectedSong.song.lyrics_text,
        structure_text: selectedSong.song.structure_text,
      });
      setSelectedSong(payload.song);
      savedSnapshotRef.current = snapshotLyrics(payload.song);
      setDirty(false);
      toast.success("Lyrics saved");
    } catch (error) {
      toast.error((error as Error).message);
      if (reportFailure) throw error;
    } finally {
      setSavingLyrics(false);
    }
  }, [selectedSong]);

  useEffect(() => {
    const handleSaveRequest = (event: Event) => {
      if (!dirty) return;
      const promises = (event as CustomEvent<{ promises?: Promise<void>[] }>).detail?.promises;
      promises?.push(persistLyrics(true));
    };
    window.addEventListener("production-studio:save-request", handleSaveRequest);
    return () => window.removeEventListener("production-studio:save-request", handleSaveRequest);
  }, [dirty, persistLyrics]);

  async function clearLyrics() {
    if (!selectedSong) return;
    setSelectedSong({
      ...selectedSong,
      song: { ...selectedSong.song, lyrics_text: "", structure_text: "" },
    });
  }

  async function removeSong(song?: MusicSongSummary) {
    const songId = song?.id || selectedSongId;
    if (!songId) return;
    try {
      await deleteSong(songId);
      window.dispatchEvent(new CustomEvent("production-studio:dirty-state", {
        detail: { editorId: `lyrics:${songId}`, dirty: false },
      }));
      toast.success("Song deleted");
      const payload = await fetchSongs();
      setSongs(payload.songs);
      const nextId = payload.songs.find((s) => s.id !== songId)?.id ?? "";
      if (nextId) {
        await loadSong(nextId);
      } else {
        setSelectedSong(null);
        setSelectedSongId("");
        setHubSongId("");
      }
      closeDelete();
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  function updateLyricsField(field: "lyrics_text" | "structure_text", value: string) {
    setSelectedSong((current) =>
      current ? { ...current, song: { ...current.song, [field]: value } } : current,
    );
  }

  function handleTranspose(semitones: number) {
    if (!selectedSong?.song.lyrics_text) return;
    const transposed = transposeLyricsChords(selectedSong.song.lyrics_text, semitones);
    updateLyricsField("lyrics_text", transposed);
    setDirty(true);
    toast.success(semitones > 0 ? `Transposed chords +${semitones} st` : `Transposed chords ${semitones} st`);
  }

  return (
    <div className={showLibrary ? "grid gap-6 xl:grid-cols-[300px_minmax(0,1fr)]" : "min-w-0"}>
      {showLibrary && (
        <StudioSidebar
          songs={songs}
          projects={projects}
          selectedSongId={selectedSongId}
          search={search}
          onSearchChange={setSearch}
          onSearchSubmit={() => {}}
          onRefresh={() => void loadLibrary()}
          onNew={() => void createNewSong()}
          onSelectSong={(id) => void loadSong(id)}
          onDeleteSong={(song) => removeSong(song)}
          catalogMode
          genre={genre}
          onGenreChange={setGenre}
          language={language}
          onLanguageChange={setLanguage}
        />
      )}

      <section className={showLibrary ? "space-y-6" : "min-w-0 space-y-6"}>
        {lyricsDraftAvailable && selectedSong ? (
          <GlassSurface className="panel flex flex-wrap items-center justify-between gap-2 rounded-[1.25rem] border border-[var(--color-brass)]/30 bg-[var(--color-brass)]/5 p-3">
            <p className="text-xs text-[var(--color-sand-1)]">
              Unsaved lyrics were autosaved locally. Restore the draft or discard it.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={restoreLyricsDraft}
                className="glass-pill px-3 py-1.5 text-[10px] font-black uppercase tracking-widest"
              >
                Restore draft
              </button>
              <button
                type="button"
                onClick={discardLyricsDraft}
                className="glass-pill px-3 py-1.5 text-[10px] font-black uppercase tracking-widest"
              >
                Discard
              </button>
            </div>
          </GlassSurface>
        ) : null}
        {loading ? (
          <GlassSurface className="panel flex min-h-[320px] items-center justify-center rounded-[1.75rem] p-6">
            <Spinner color="danger" />
          </GlassSurface>
        ) : selectedSong ? (
          <>
            <GlassSurface className="panel rounded-[2rem] border border-white/5 bg-zinc-900/10 p-6">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Book className="h-5 w-5 text-[var(--color-brass)]" />
                  <div>
                    <h2 className="text-3xl font-black tracking-tighter">{selectedSong.song.title}</h2>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-sand-2)]">
                      {selectedSong.song.genre || "No genre"} · {selectedSong.song.language || "No language"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {dirty ? (
                    <span className="rounded-full border border-[var(--color-warning-border)] bg-[var(--color-warning-surface)] px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[var(--color-berry)]">
                      Unsaved
                    </span>
                  ) : null}
                  <Button
                    radius="full"
                    variant="bordered"
                    startContent={<CopyPlus className="h-3.5 w-3.5" />}
                    onPress={() => void duplicateSong()}
                  >
                    Duplicate
                  </Button>
                  <Button
                    radius="full"
                    variant="bordered"
                    startContent={<Eraser className="h-3.5 w-3.5" />}
                    onPress={() => void clearLyrics()}
                  >
                    Clear
                  </Button>
                  <Button
                    radius="full"
                    color="danger"
                    variant="light"
                    startContent={<Trash2 className="h-3.5 w-3.5" />}
                    onPress={openDelete}
                  >
                    Delete song
                  </Button>
                  <Button
                    radius="full"
                    className="bg-[var(--color-copper)] text-white"
                    startContent={<Save className="h-3.5 w-3.5" />}
                    isLoading={savingLyrics}
                    onPress={() => void persistLyrics()}
                  >
                    Save lyrics
                  </Button>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="glass-pill px-3 py-1 text-[10px] font-bold uppercase tracking-widest">{stats.lines} lines</span>
                <span className="glass-pill px-3 py-1 text-[10px] font-bold uppercase tracking-widest">{stats.words} words</span>
                <span className="glass-pill px-3 py-1 text-[10px] font-bold uppercase tracking-widest">{stats.syllables} syllables</span>
                <span className="glass-pill px-3 py-1 text-[10px] font-bold uppercase tracking-widest">
                  ~{Math.floor(stats.estSeconds / 60)}:{String(stats.estSeconds % 60).padStart(2, "0")} est. duration
                </span>
                <button
                  type="button"
                  onClick={() => setShowSyllableGuide((prev) => !prev)}
                  className={`glass-pill flex items-center gap-1 px-3 py-1 text-[10px] font-black uppercase tracking-widest transition ${
                    showSyllableGuide ? "border-[var(--color-mint)] bg-[var(--color-mint)]/20 text-[var(--color-mint)]" : "text-[var(--color-sand-2)]"
                  }`}
                >
                  <Hash className="h-3 w-3" />
                  {showSyllableGuide ? "Syllables Guide ON" : "Syllables Guide"}
                </button>
                <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/20 px-2 py-0.5 text-[10px] font-bold">
                  <Music2 className="h-3 w-3 text-[var(--color-brass)]" />
                  <span className="text-[var(--color-sand-2)] uppercase tracking-wider text-[9px] mr-1">Transpose Chords:</span>
                  <button
                    type="button"
                    onClick={() => handleTranspose(-1)}
                    className="px-1.5 py-0.5 rounded hover:bg-white/10 text-[var(--color-sand-1)] hover:text-white"
                    title="Transpose chords down 1 semitone (-1 st)"
                  >
                    -1 st
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTranspose(1)}
                    className="px-1.5 py-0.5 rounded hover:bg-white/10 text-[var(--color-sand-1)] hover:text-white"
                    title="Transpose chords up 1 semitone (+1 st)"
                  >
                    +1 st
                  </button>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  <label className="field-group relative block">
                    <span className="field-label">Lyrics</span>
                    <textarea
                      className="field min-h-72"
                      value={selectedSong.song.lyrics_text ?? ""}
                      onChange={(e) => updateLyricsField("lyrics_text", e.target.value)}
                      placeholder="Verse, chorus, bridge... Format chords with brackets, e.g. [C] or [Am7]"
                    />
                  </label>

                  {/* Syllables Guide Drawer / Inspector */}
                  {showSyllableGuide && (
                    <div className="rounded-xl border border-white/10 bg-black/30 p-3 max-h-52 overflow-y-auto space-y-1.5">
                      <div className="text-[10px] font-black uppercase tracking-wider text-[var(--color-mint)] mb-1">
                        Line-by-Line Syllable Breakdown
                      </div>
                      {(selectedSong.song.lyrics_text ?? "").split("\n").map((line, idx) => {
                        const count = countLineSyllables(line);
                        if (!line.trim()) return <div key={idx} className="h-2" />;
                        return (
                          <div key={idx} className="flex items-center gap-2 text-xs font-mono">
                            <span className="w-6 shrink-0 rounded bg-white/10 px-1 py-0.5 text-center text-[10px] font-bold text-[var(--color-studio-accent-text)]">
                              {count}
                            </span>
                            <span className="truncate text-[var(--color-sand-1)]">{line}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <label className="field-group relative">
                  <span className="field-label">Structure</span>
                  <textarea
                    className="field min-h-72"
                    value={selectedSong.song.structure_text ?? ""}
                    onChange={(e) => updateLyricsField("structure_text", e.target.value)}
                    placeholder="Intro · Verse · Chorus · Bridge · Outro"
                  />
                </label>
              </div>
            </GlassSurface>

            {/* Song sections moved to Song Studio - Sections tab */}
          </>
        ) : (
          <GlassSurface className="panel rounded-[1.75rem] p-6 text-sm text-[var(--color-sand-2)]">
            No songs selected. Create one in the Song tab.
          </GlassSurface>
        )}
      </section>

      <Modal isOpen={deleteOpen} onOpenChange={onDeleteOpenChange} placement="center" {...opaqueModalProps}>
        <ModalContent>
          {(onClose) => (
            <>
              <ModalHeader>Delete song</ModalHeader>
              <ModalBody>
                <p className="text-sm text-[var(--color-sand-2)]">
                  Permanently delete <strong className="text-[var(--color-foreground)]">{selectedSong?.song.title}</strong>?
                  Lyrics and structure will be removed.
                </p>
              </ModalBody>
              <ModalFooter>
                <Button variant="light" onPress={onClose}>Cancel</Button>
                <Button color="danger" onPress={() => void removeSong()}>Delete song</Button>
              </ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>
    </div>
  );
}

export function ProductionStudioLyricsClient() {
  return <LyricsLibraryClient showLibrary={false} />;
}
