"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioWaveform,
  FileText,
  FolderKanban,
  Keyboard,
  Layers,
  LoaderCircle,
  Music,
  Music2,
  Search,
  Sparkles,
  User,
  WandSparkles,
  X,
} from "lucide-react";

import { useI18n } from "@/components/language-provider";
import { KeyboardShortcutsModal } from "@/components/keyboard-shortcuts-modal";
import { searchWorkspace, type WorkspaceSearchResult } from "@/lib/music/client";

const kindLabelKeys: Record<WorkspaceSearchResult["kind"], "globalSearch.song" | "globalSearch.project" | "globalSearch.prompt"> = {
  song: "globalSearch.song",
  project: "globalSearch.project",
  prompt: "globalSearch.prompt",
};

const kindIcons = {
  song: FileText,
  project: FolderKanban,
  prompt: Search,
} satisfies Record<WorkspaceSearchResult["kind"], typeof Search>;

type CommandPaletteItem = {
  id: string;
  title: string;
  description: string;
  href?: string;
  isAction?: boolean;
  icon: typeof Search;
  category: "Tools" | "Actions";
};

const STUDIO_COMMAND_TOOLS: CommandPaletteItem[] = [
  {
    id: "tool-production",
    title: "Production Studio",
    description: "Song catalog, bands, lyrics, notation & arrangements",
    href: "/production-studio",
    icon: Music2,
    category: "Tools",
  },
  {
    id: "tool-tab-studio",
    title: "Tab Studio",
    description: "Interactive multi-fretboard grid, ASCII notation & MIDI export",
    href: "/tab-studio",
    icon: Layers,
    category: "Tools",
  },
  {
    id: "tool-daw",
    title: "Audio DAW",
    description: "Multi-track audio & MIDI browser digital audio workstation",
    href: "/daw",
    icon: AudioWaveform,
    category: "Tools",
  },
  {
    id: "tool-theory",
    title: "Music Theory Lab",
    description: "Interactive scales, chord voicings, fretboard & piano",
    href: "/theory-lab",
    icon: Sparkles,
    category: "Tools",
  },
  {
    id: "tool-progressions",
    title: "Chord Progressions",
    description: "Harmonic presets, cadence analysis & send-to-tab bridge",
    href: "/progressions",
    icon: Music,
    category: "Tools",
  },
  {
    id: "tool-prompts",
    title: "Prompt Library",
    description: "Songwriting assistance templates with local LLM",
    href: "/prompt-library",
    icon: WandSparkles,
    category: "Tools",
  },
  {
    id: "tool-account",
    title: "Account & Settings",
    description: "Profile, access permissions & membership plan",
    href: "/account",
    icon: User,
    category: "Tools",
  },
  {
    id: "action-shortcuts",
    title: "Keyboard Shortcuts Help",
    description: "View global & studio hotkey cheat sheet (?)",
    isAction: true,
    icon: Keyboard,
    category: "Actions",
  },
];

export function GlobalSearchDialog() {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<WorkspaceSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const wasOpenRef = useRef(false);

  function close() {
    setIsOpen(false);
    setQuery("");
    setResults([]);
    setErrorMessage("");
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (event.key === "Escape" && isOpen) {
        event.preventDefault();
        close();
      } else if (event.key === "?" && !isOpen && !isShortcutsOpen) {
        const target = event.target as HTMLElement | null;
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
          return;
        }
        event.preventDefault();
        setIsShortcutsOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, isShortcutsOpen]);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
      wasOpenRef.current = true;
    } else if (wasOpenRef.current) {
      triggerRef.current?.focus();
      wasOpenRef.current = false;
    }
  }, [isOpen]);

  // Debounced search for songs / projects / prompts
  useEffect(() => {
    const normalizedQuery = query.trim();
    if (!isOpen || normalizedQuery.length < 2) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsLoading(true);
      setErrorMessage("");
      void searchWorkspace(normalizedQuery, controller.signal)
        .then((payload) => setResults(payload.results))
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setResults([]);
            setErrorMessage(error instanceof Error ? error.message : "Search failed");
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsLoading(false);
        });
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, query]);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return STUDIO_COMMAND_TOOLS;
    return STUDIO_COMMAND_TOOLS.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={t("globalSearch.label")}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        title={`${t("globalSearch.open")} (Cmd/Ctrl+K)`}
        className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-sand-2)] transition hover:text-[var(--color-foreground)]"
      >
        <Search className="h-4 w-4" />
      </button>

      {isOpen ? (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center bg-black/65 px-3 pt-[10vh] backdrop-blur-sm sm:px-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={t("globalSearch.label")}
            ref={dialogRef}
            onKeyDown={(event) => {
              if (event.key !== "Tab" || !dialogRef.current) return;
              const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
              );
              const first = focusable[0];
              const last = focusable[focusable.length - 1];
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
              }
            }}
            className="panel glass-shine w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-modal-surface)] shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-[var(--color-border)] px-4">
              <Search className="h-5 w-5 shrink-0 text-[var(--color-brass)]" aria-hidden="true" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setResults([]);
                  setIsLoading(false);
                  setErrorMessage("");
                }}
                placeholder="Search tools, songs, chords, or press ? for shortcuts..."
                aria-label={t("globalSearch.label")}
                aria-describedby="workspace-search-hint"
                className="h-14 min-w-0 flex-1 bg-transparent text-base text-[var(--color-foreground)] outline-none placeholder:text-[var(--color-sand-2)]"
              />
              {isLoading ? (
                <LoaderCircle className="h-4 w-4 animate-spin text-[var(--color-sand-2)]" aria-label="Searching" />
              ) : null}
              <button
                type="button"
                onClick={close}
                aria-label={t("globalSearch.close")}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--color-sand-2)] hover:text-[var(--color-foreground)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between px-4 pt-3 text-xs text-[var(--color-sand-2)]">
              <p id="workspace-search-hint">
                {query.trim().length >= 2 ? "Searching workspace and tools..." : "Quick tools & actions"}
              </p>
              <kbd className="hidden sm:inline-block rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-mono text-[var(--color-mint)]">
                Press ? for shortcuts
              </kbd>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2" aria-live="polite" aria-busy={isLoading}>
              {/* Filtered Studio Tools */}
              {filteredTools.length > 0 && (
                <div className="mb-3 space-y-1">
                  <div className="px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[var(--color-brass)]">
                    Workspaces & Navigation
                  </div>
                  <ul className="space-y-1">
                    {filteredTools.map((tool) => {
                      const Icon = tool.icon;
                      if (tool.isAction) {
                        return (
                          <li key={tool.id}>
                            <button
                              type="button"
                              onClick={() => {
                                close();
                                setIsShortcutsOpen(true);
                              }}
                              className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-mint)]"
                            >
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-mint)]/10 text-[var(--color-mint)]">
                                <Icon className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-[var(--color-foreground)]">
                                  {tool.title}
                                </span>
                                <span className="block truncate text-xs text-[var(--color-sand-2)]">
                                  {tool.description}
                                </span>
                              </span>
                              <kbd className="rounded border border-white/20 bg-black/40 px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--color-mint)]">
                                ?
                              </kbd>
                            </button>
                          </li>
                        );
                      }
                      return (
                        <li key={tool.id}>
                          <a
                            href={tool.href}
                            onClick={close}
                            className="flex min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-mint)]"
                          >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/5 text-[var(--color-brass)]">
                              <Icon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-[var(--color-foreground)]">
                                {tool.title}
                              </span>
                              <span className="block truncate text-xs text-[var(--color-sand-2)]">
                                {tool.description}
                              </span>
                            </span>
                            <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-[var(--color-sand-2)]">
                              Tool
                            </span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {/* Workspace search results */}
              {query.trim().length >= 2 && (
                <div>
                  <div className="px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[var(--color-mint)]">
                    Workspace Items
                  </div>
                  {errorMessage ? (
                    <p role="alert" className="px-3 py-4 text-center text-sm text-red-300">
                      {errorMessage}
                    </p>
                  ) : isLoading && results.length === 0 ? (
                    <p className="px-3 py-4 text-center text-sm text-[var(--color-sand-2)]">
                      {t("globalSearch.loading")}
                    </p>
                  ) : results.length === 0 ? (
                    <p className="px-3 py-4 text-center text-sm text-[var(--color-sand-2)]">
                      {t("globalSearch.empty")}
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {results.map((result) => {
                        const Icon = kindIcons[result.kind];
                        return (
                          <li key={`${result.kind}:${result.id}`}>
                            <a
                              href={result.href}
                              onClick={close}
                              className="flex min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-mint)]"
                            >
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/5 text-[var(--color-brass)]">
                                <Icon className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-[var(--color-foreground)]">
                                  {result.title}
                                </span>
                                <span className="block truncate text-xs text-[var(--color-sand-2)]">
                                  {result.description}
                                </span>
                              </span>
                              <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-[var(--color-sand-2)]">
                                {t(kindLabelKeys[result.kind])}
                              </span>
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      ) : null}

      <KeyboardShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />
    </>
  );
}
