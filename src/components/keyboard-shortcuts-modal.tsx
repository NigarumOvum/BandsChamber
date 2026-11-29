"use client";

import { useEffect, useState } from "react";
import { Keyboard, X } from "lucide-react";
import { useI18n } from "@/components/language-provider";

export interface ShortcutItem {
  keys: string[];
  description: string;
  category: "Global" | "Tab Studio" | "Navigation";
}

const SHORTCUTS: ShortcutItem[] = [
  { keys: ["Space"], description: "Play / Stop audio playback", category: "Global" },
  { keys: ["⌘", "K"], description: "Open Command Palette / Search", category: "Global" },
  { keys: ["?"], description: "Open Keyboard Shortcuts Help", category: "Global" },
  { keys: ["⌘", "Z"], description: "Undo edit", category: "Tab Studio" },
  { keys: ["⌘", "⇧", "Z"], description: "Redo edit", category: "Tab Studio" },
  { keys: ["0 – 9"], description: "Fret number entry on active cell", category: "Tab Studio" },
  { keys: ["-"], description: "Clear active fret cell (rest)", category: "Tab Studio" },
  { keys: ["←", "→"], description: "Navigate previous / next measure beat", category: "Tab Studio" },
  { keys: ["Esc"], description: "Close dialog or modal", category: "Navigation" },
];

export function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const categories = ["Global", "Tab Studio", "Navigation"] as const;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard Shortcuts"
        className="panel glass-shine w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-modal-surface)] p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4 mb-4">
          <div className="flex items-center gap-2 text-[var(--color-mint)]">
            <Keyboard className="h-5 w-5" />
            <h3 className="text-lg font-black tracking-tight text-[var(--color-foreground)]">
              Keyboard Shortcuts
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-sand-2)] transition hover:text-[var(--color-foreground)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          {categories.map((cat) => {
            const items = SHORTCUTS.filter((s) => s.category === cat);
            return (
              <div key={cat} className="space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-[var(--color-brass)]">
                  {cat}
                </div>
                <div className="space-y-1.5">
                  {items.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg bg-white/[0.03] px-3 py-2 text-xs border border-white/5"
                    >
                      <span className="text-[var(--color-sand-1)]">{item.description}</span>
                      <div className="flex items-center gap-1">
                        {item.keys.map((k, kIdx) => (
                          <kbd
                            key={kIdx}
                            className="rounded border border-white/20 bg-black/40 px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--color-mint)] shadow-sm"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 border-t border-[var(--color-border)] pt-3 text-right">
          <button
            type="button"
            onClick={onClose}
            className="glass-pill px-4 py-1.5 text-xs font-black uppercase tracking-wider"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
