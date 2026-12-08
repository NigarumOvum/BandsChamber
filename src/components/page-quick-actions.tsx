"use client";

import { Keyboard } from "lucide-react";

import { useI18n } from "@/components/language-provider";

export const PAGE_QUICK_ACTIONS_EVENT = "bandschamber:page-quick-actions";

export function PageQuickActionsButton({ pageId }: { pageId: string }) {
  const { t } = useI18n();
  const label = t("studio.quickActions");

  return (
    <button
      type="button"
      onClick={() => {
        window.dispatchEvent(
          new CustomEvent(PAGE_QUICK_ACTIONS_EVENT, { detail: { pageId } }),
        );
      }}
      className="glass-pill inline-flex h-8 w-8 items-center justify-center rounded-full transition hover:-translate-y-0.5 hover:text-[var(--color-foreground)]"
      title={label}
      aria-label={label}
    >
      <Keyboard className="h-3.5 w-3.5 text-[var(--color-sand-2)]" />
    </button>
  );
}
