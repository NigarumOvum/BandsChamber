import { AppShell } from "@/components/app-shell";
import { DawClient } from "@/components/music/daw-client";
import { ProductionSongProvider } from "@/components/music/production-song-context";

export default function DawPage() {
  return (
    <AppShell
      title="Audio DAW"
      eyebrow="Studio workspace"
      description="Arrange MIDI and audio assets in private, band, or song-scoped projects."
      requireLogin
    >
      <ProductionSongProvider>
        <DawClient />
      </ProductionSongProvider>
    </AppShell>
  );
}
