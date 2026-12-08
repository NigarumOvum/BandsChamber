import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { TheoryLabClientWrapper } from "@/components/music/theory-lab-client-wrapper";
import { ProgressionClientWrapper } from "@/components/music/progression-client-wrapper";

const title = "Free Music Theory Toolkit & Songwriting Workspace";
const description =
  "Explore scales, chords, and progressions with interactive music tools in BandsChamber Studio's free songwriting workspace.";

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
      description="Scales, chords, and progressions."
    >
      <TheoryLabClientWrapper />
      <ProgressionClientWrapper />
    </AppShell>
  );
}
