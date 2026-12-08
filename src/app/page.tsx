import { AppShell } from "@/components/app-shell";
import { TheoryLabClientWrapper } from "@/components/music/theory-lab-client-wrapper";
import { ProgressionClientWrapper } from "@/components/music/progression-client-wrapper";

export default function Home() {
  return (
    <AppShell
      title="Music Toolkit"
      eyebrow="Theory and practice"
      description="Scales, chords, and progressions."
    >
      <TheoryLabClientWrapper />
      <ProgressionClientWrapper />
    </AppShell>
  );
}
