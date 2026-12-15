const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export type PitchDetection = {
  frequency: number;
  note: string;
  cents: number;
};

export function frequencyToNote(frequency: number): { note: string; cents: number } {
  if (!Number.isFinite(frequency) || frequency <= 0) {
    return { note: "—", cents: 0 };
  }

  const midi = 12 * Math.log2(frequency / 440) + 69;
  const rounded = Math.round(midi);
  const cents = Math.round((midi - rounded) * 100);
  const note = NOTE_NAMES[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;

  return {
    note: `${note}${octave}`,
    cents,
  };
}

/**
 * Detect fundamental pitch using Normalized Square Difference Function (NSDF)
 * with DC removal, an RMS silence gate, first-major-peak selection (octave
 * protection), and parabolic sub-sample interpolation.
 */
export function detectPitchAutocorrelation(buffer: Float32Array, sampleRate: number): PitchDetection | null {
  const n = buffer.length;
  if (n < 32 || sampleRate <= 0) {
    return null;
  }

  // Remove DC offset and check RMS energy.
  let mean = 0;
  for (let i = 0; i < n; i += 1) {
    mean += buffer[i];
  }
  mean /= n;

  const centered = new Float32Array(n);
  let energy = 0;
  for (let i = 0; i < n; i += 1) {
    const v = buffer[i] - mean;
    centered[i] = v;
    energy += v * v;
  }

  const rms = Math.sqrt(energy / n);
  if (rms < 0.005) {
    return null;
  }

  const minPeriod = Math.max(2, Math.floor(sampleRate / 1200));
  // Support down to 27 Hz (below 5-string bass B0 at 30.87 Hz) when buffer has >= 2 periods;
  // fall back to 60 Hz for smaller 2048-sample buffers.
  const targetMinHz = n >= 4096 ? 27 : 60;
  const maxPeriod = Math.floor(sampleRate / targetMinHz);
  if (maxPeriod >= n - 2 || minPeriod >= maxPeriod) {
    return null;
  }

  // Compute NSDF across lags [minPeriod - 1, maxPeriod + 1] so peak neighbors exist for interpolation.
  const startLag = Math.max(1, minPeriod - 1);
  const endLag = Math.min(n - 2, maxPeriod + 1);
  const nsdf = new Float32Array(endLag + 1);

  for (let tau = startLag; tau <= endLag; tau += 1) {
    let acf = 0;
    let m = 0;
    const limit = n - tau;
    for (let i = 0; i < limit; i += 1) {
      const a = centered[i];
      const b = centered[i + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }

  // Collect positive-lobe peaks (McLeod Pitch Method key maxima) after the initial
  // zero-lag lobe crosses <= 0, avoiding false peaks on the tau=0 downward slope.
  const peaks: Array<{ tau: number; value: number }> = [];
  let seenZeroCrossing = false;
  let inPositive = false;
  let lobeBestTau = -1;
  let lobeBestVal = -Infinity;

  for (let tau = minPeriod; tau <= maxPeriod; tau += 1) {
    const val = nsdf[tau];
    if (!seenZeroCrossing) {
      if (val <= 0) {
        seenZeroCrossing = true;
      }
      continue;
    }

    if (val > 0) {
      if (!inPositive) {
        inPositive = true;
        lobeBestTau = tau;
        lobeBestVal = val;
      } else if (val > lobeBestVal) {
        lobeBestTau = tau;
        lobeBestVal = val;
      }
    } else if (inPositive) {
      peaks.push({ tau: lobeBestTau, value: lobeBestVal });
      inPositive = false;
    }
  }
  if (inPositive && lobeBestTau >= 0) {
    peaks.push({ tau: lobeBestTau, value: lobeBestVal });
  }

  if (peaks.length === 0) {
    return null;
  }

  let globalMax = -Infinity;
  for (const peak of peaks) {
    if (peak.value > globalMax) {
      globalMax = peak.value;
    }
  }

  if (globalMax < 0.55) {
    return null;
  }

  const threshold = globalMax * 0.85;
  const chosen = peaks.find((peak) => peak.value >= threshold) ?? peaks[0];
  let refinedTau = chosen.tau;

  if (chosen.tau > startLag && chosen.tau < endLag) {
    const y0 = nsdf[chosen.tau - 1];
    const y1 = nsdf[chosen.tau];
    const y2 = nsdf[chosen.tau + 1];
    const denom = 2 * (y0 - 2 * y1 + y2);
    if (Math.abs(denom) > 1e-12) {
      const shift = Math.max(-0.5, Math.min(0.5, (y0 - y2) / denom));
      refinedTau += shift;
    }
  }

  const frequency = sampleRate / refinedTau;
  const { note, cents } = frequencyToNote(frequency);

  return {
    frequency,
    note,
    cents,
  };
}
