import { AppShell } from "@/components/app-shell";
import { ProductionStudioClient } from "@/components/music/production-studio-client";
import { PageQuickActionsButton } from "@/components/page-quick-actions";
import { PRODUCTION_STUDIO_TABS, resolveProductionStudioTab } from "@/lib/hub-access";

type ProductionStudioPageProps = {
  searchParams: Promise<{ tab?: string; songId?: string; projectId?: string }>;
};

export default async function ProductionStudioPage({ searchParams }: ProductionStudioPageProps) {
  const allowedTabs = PRODUCTION_STUDIO_TABS.map(({ id, label }) => ({ id, label }));
  const { tab, songId, projectId } = await searchParams;
  const initialTab = resolveProductionStudioTab(tab, allowedTabs);

  return (
    <AppShell
      title="Production Studio"
      eyebrow="Song workspace"
      description="Lyrics and rhymes, notation and partitures, and browser audio sessions in one place."
      requireLogin
      hidePageHeader
      quickActions={<PageQuickActionsButton pageId="production-studio" />}
    >
      <ProductionStudioClient
        allowedTabs={allowedTabs.map((entry) => ({
          id: entry.id,
          label: entry.label,
        }))}
        initialTab={initialTab}
        initialSongId={songId}
        initialProjectId={projectId}
      />
    </AppShell>
  );
}
