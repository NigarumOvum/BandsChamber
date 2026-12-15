import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { MetronomeTunerClientWrapper } from "@/components/music/metronome-tuner-client-wrapper";
import { TheoryLabClientWrapper } from "@/components/music/theory-lab-client-wrapper";
import { ProgressionClientWrapper } from "@/components/music/progression-client-wrapper";

const title = "Free Music Theory Toolkit & Songwriting Workspace";
const description =
  "Practice with a pro metronome and tuner, and explore scales, chords, and progressions in BandsChamber Studio's free songwriting workspace.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    title,
    description,
    url: "/",
  },
  twitter: {
    card: "summary",
    title,
    description,
  },
};

export default function Home() {
  return (
    <AppShell
      title="Music Toolkit"
      eyebrow="Theory and practice"
      description="Metronome, tuner, scales, chords, and progressions."
    >
      <MetronomeTunerClientWrapper />
      <TheoryLabClientWrapper />
      <ProgressionClientWrapper />
    </AppShell>
  );
}
