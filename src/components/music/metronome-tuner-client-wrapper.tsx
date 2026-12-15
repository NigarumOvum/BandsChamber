"use client";

import dynamic from "next/dynamic";

// Wrap MetronomeTunerSection in a client component so `next/dynamic` with `ssr: false` works.
// The home page is a Server Component and cannot use `dynamic({ ssr: false })` directly.
const MetronomeTunerSection = dynamic(
  () => import("@/components/music/metronome-tuner-section").then((m) => m.MetronomeTunerSection),
  { ssr: false },
);

export function MetronomeTunerClientWrapper() {
  return <MetronomeTunerSection />;
}
