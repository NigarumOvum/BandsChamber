"use client";

import { useI18n } from "@/components/language-provider";
import { MetronomeCard } from "@/components/music/metronome-card";
import { TunerCard } from "@/components/music/tuner-client";

export function MetronomeTunerSection() {
  const { t } = useI18n();

  return (
    <section
      aria-label={t("toolkit.metronomeTuner")}
      className="grid items-start gap-4 lg:grid-cols-2"
    >
      <MetronomeCard />
      <TunerCard />
    </section>
  );
}
