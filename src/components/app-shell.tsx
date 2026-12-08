import type { ReactNode } from "react";
import { AudioWaveform, Music, Music2, WandSparkles } from "lucide-react";

import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";

import { AppNavLinks, type AppNavIconId } from "@/components/app-nav-links";
import { AppFooter } from "@/components/app-footer";
import { GlobalSearchDialog } from "@/components/global-search-dialog";
import { HeaderAccountLink } from "@/components/header-bits";
import { LanguageSwitcher } from "@/components/language-provider";
import { PageTransition } from "@/components/page-transition";
import { ThemeToggle } from "@/components/theme-toggle";
import { GlassSurface } from "@/components/ui/glass-surface";
import { SkipLink } from "@/components/skip-link";
import { getCurrentUser } from "@/lib/auth";

const PAGE_ICONS: Record<string, ReactNode> = {
  "Music Toolkit": <Music className="h-5 w-5 text-[var(--color-copper)]" />,
  "Production Studio": <Music2 className="h-5 w-5 text-[var(--color-berry)]" />,
  "Audio DAW": <AudioWaveform className="h-5 w-5 text-[var(--color-copper)]" />,
  "Prompt Library": <WandSparkles className="h-5 w-5 text-[var(--color-purple)]" />,
};

type NavItemConfig = {
  href: string;
  label: string;
  icon: AppNavIconId;
  requiresUser?: boolean;
  email?: string;
};

const PROMPT_LIBRARY_NAV_EMAIL = "b.pdrn.rdz@gmail.com";

const navItems: NavItemConfig[] = [
  { href: "/production-studio", label: "Production Studio", icon: "production", requiresUser: true },
  { href: "/daw", label: "Audio DAW", icon: "daw", requiresUser: true },
  { href: "/prompt-library", label: "Prompt Library", icon: "prompt-library", requiresUser: true, email: PROMPT_LIBRARY_NAV_EMAIL },
];

export type ToolkitNavLink = {
  href: string;
  label: string;
  /** i18n key used by AppNavLinks to translate the label */
  icon: AppNavIconId;
};

type AppShellProps = {
  title: string;
  eyebrow: string;
  description: string;
  children: ReactNode;
  aside?: ReactNode;
  requireLogin?: boolean;
  hidePageHeader?: boolean;
  quickActions?: ReactNode;
  /** Extra nav links injected between the main nav links and the right controls (e.g. harmony, progressions) */
  toolkitLinks?: ReactNode;
  /** Slot rendered inline with the page title — used for the fullscreen toggle */
  titleSlot?: ReactNode;
};

export async function AppShell({
  title,
  eyebrow,
  description,
  children,
  aside,
  requireLogin = false,
  hidePageHeader = false,
  quickActions,
  toolkitLinks,
  titleSlot,
}: AppShellProps) {
  const user = await getCurrentUser();
  if (requireLogin && !user) {
    redirect("/login");
  }

  const visibleNavItems = navItems.filter((item) => {
    if (item.requiresUser && !user) return false;
    return !item.email || user?.email.trim().toLowerCase() === item.email;
  });

  const navLinks = visibleNavItems.map(({ href, label, icon }) => ({ href, label, icon }));

  return (
    <div className="grain min-h-screen flex flex-col">
      <SkipLink />
      {/* ── Sticky top navbar ─────────────────────────────────── */}
      <header className="sticky top-0 z-20 w-full animate-fade-up">
        <GlassSurface className="panel glass-shine w-full border-b border-[var(--color-border)]/50 px-3 sm:px-5 lg:px-6">
          <div className="mx-auto flex min-h-12 w-full max-w-7xl flex-wrap items-center gap-2 py-1 sm:h-12 sm:flex-nowrap sm:gap-3 sm:py-0">

          {/* Logo */}
          <Link href="/" className="flex shrink-0 items-center gap-2.5 min-w-0">
            <Image
              src="/icons/icon-192x192.png"
              alt="BandsChamber Studio logo"
              width={32}
              height={32}
              priority
              className="h-8 w-8 shrink-0 rounded-lg shadow-xs"
            />
            <div className="hidden min-w-0 sm:block">
              <div className="eyebrow text-[0.55rem] leading-none">Studio Hub</div>
              <div className="truncate text-sm font-black tracking-tight text-[var(--color-foreground)]">
                BandsChamber Studio
              </div>
            </div>
          </Link>

          {/* Divider */}
          <div className="hidden h-5 w-px shrink-0 bg-[var(--color-border)] sm:block" />

          {/* Nav links: toolkit first, then the signed-in studio destinations */}
          <nav className="order-3 w-full min-w-0 flex-none overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:order-none sm:flex-1">
            <div className="flex items-center gap-1.5 px-0.5">
              {toolkitLinks}
              <AppNavLinks items={navLinks} />
            </div>
          </nav>

          {/* Right controls — compact icon cluster */}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {user ? <GlobalSearchDialog /> : null}
            {quickActions}
            <LanguageSwitcher />
            <HeaderAccountLink name={user?.name || user?.email || null} />
            <ThemeToggle />
          </div>
          </div>
        </GlassSurface>
      </header>

      {/* ── Page content ──────────────────────────────────────── */}
      <div className="flex flex-1 flex-col px-3 py-4 sm:px-5 lg:px-6">
        <PageTransition className="mx-auto flex w-full max-w-7xl flex-col gap-4">

          <main id="main-content" tabIndex={-1} className={aside ? "page-grid" : "space-y-4"}>
            {aside ? (
              <aside>
                <GlassSurface className="panel rounded-[1.25rem] p-3">{aside}</GlassSurface>
              </aside>
            ) : null}
            <section className="space-y-4">
              {!hidePageHeader ? (
                <div className="flex items-center justify-between gap-3 px-2 sm:px-4">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2.5">
                      {PAGE_ICONS[title] && (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-surface-strong)] border border-[var(--color-border)]">
                          {PAGE_ICONS[title]}
                        </div>
                      )}
                      <div className="flex flex-col sm:flex-row sm:items-baseline gap-0 sm:gap-3">
                        <span className="eyebrow text-[0.6rem] opacity-60 uppercase tracking-[0.2em]">{eyebrow}</span>
                        <h1 className="text-lg sm:text-xl font-black tracking-tight text-[var(--color-foreground)]">{title}</h1>
                      </div>
                    </div>
                    <p className="text-xs text-[var(--color-sand-2)] opacity-80 line-clamp-1">{description}</p>
                  </div>
                  {titleSlot ? <div className="shrink-0">{titleSlot}</div> : null}
                </div>
              ) : null}
              {children}
            </section>
          </main>

          <AppFooter />
        </PageTransition>
      </div>
    </div>
  );
}
