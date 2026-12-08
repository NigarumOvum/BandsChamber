"use client";

import Link from "next/link";
import { LogIn, User } from "lucide-react";

import { useI18n } from "@/components/language-provider";
import { GlassSurface } from "@/components/ui/glass-surface";

export function HeaderAccountLink({ name }: { name: string | null }) {
  const { t } = useI18n();
  const isSignedIn = Boolean(name);
  const label = isSignedIn ? t("nav.manageAccount") : t("auth.login");
  return (
    <Link
      href={isSignedIn ? "/account" : "/login"}
      className="glass-pill inline-flex h-8 w-8 items-center justify-center rounded-full transition hover:-translate-y-0.5 hover:text-[var(--color-foreground)]"
      title={isSignedIn ? `${label} · ${name}` : label}
      aria-label={label}
    >
      {isSignedIn
        ? <User className="h-3.5 w-3.5 text-[var(--color-sand-2)]" />
        : <LogIn className="h-3.5 w-3.5 text-[var(--color-sand-2)]" />}
    </Link>
  );
}

export function FreeAccessBanner() {
  const { t } = useI18n();
  const message = t("free.message");
  const highlight = t("free.freeAccess");
  const parts = message.split(highlight);
  return (
    <GlassSurface className="panel glass-shine flex flex-wrap items-center justify-between gap-3 rounded-[1.25rem] p-4">
      <p className="text-xs text-[var(--color-sand-1)]">
        {parts.length === 2 ? (
          <>
            {parts[0]}
            <span className="font-black text-[var(--color-brass)]">{highlight}</span>
            {parts[1]}
          </>
        ) : (
          message
        )}
      </p>
      <div className="flex gap-2">
        <Link
          href="/membership"
          className="glass-pill px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-[var(--color-brass)] transition hover:brightness-110"
        >
          {t("free.viewPlans")}
        </Link>
        <Link
          href="/account"
          className="glass-pill px-4 py-1.5 text-[10px] font-black uppercase tracking-widest transition hover:text-[var(--color-foreground)]"
        >
          {t("free.requestAccess")}
        </Link>
      </div>
    </GlassSurface>
  );
}
