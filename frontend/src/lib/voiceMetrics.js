// Voice-delivery metrics from raw analysis frames (pure, testable).
// A frame is { rms, pitch } sampled ~every 100ms while speaking:
//   rms   = loudness (0..~1), pitch = fundamental frequency Hz or null.
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const round2 = (v) => Math.round(v * 100) / 100;

function bandScore(value, idealLo, idealHi, hardLo, hardHi) {
  // 1 inside [idealLo, idealHi], linear down to 0 at the hard bounds.
  if (value >= idealLo && value <= idealHi) return 1;
  if (value < idealLo) return hardLo >= value ? 0 : (value - hardLo) / Math.max(1e-9, idealLo - hardLo);
  return hardHi <= value ? 0 : (hardHi - value) / Math.max(1e-9, hardHi - idealHi);
}

/**
 * frames: [{ rms, pitch }] at ~100ms intervals (voiced or silent).
 * Returns plain-language delivery metrics + a 0-100 delivery score:
 * comfortable pauses, expressive (not monotone) pitch, steady loudness,
 * and no very long silences. Pure function — no DOM, no audio APIs.
 */
export function computeDeliveryMetrics(frames, { frameSec = 0.1 } = {}) {
  const list = Array.isArray(frames) ? frames : [];
  if (!list.length) {
    return {
      silenceRatio: null, longestPauseSec: null, pitchMean: null,
      pitchVariability: null, loudnessCv: null, deliveryScore: null,
    };
  }
  const silent = list.map((f) => (f?.rms ?? 0) < 0.02);
  const silenceCount = silent.filter(Boolean).length;
  const silenceRatio = silenceCount / list.length;

  let longestPauseSec = 0;
  let run = 0;
  for (const s of silent) {
    run = s ? run + frameSec : 0;
    if (run > longestPauseSec) longestPauseSec = run;
  }

  const pitches = list.map((f) => f?.pitch).filter((p) => typeof p === "number" && p > 0);
  const pitchMean = pitches.length ? pitches.reduce((a, b) => a + b, 0) / pitches.length : null;
  const pitchStd = pitches.length > 1 && pitchMean
    ? Math.sqrt(pitches.reduce((s, p) => s + (p - pitchMean) ** 2, 0) / pitches.length)
    : 0;
  const pitchVariability = pitchMean ? pitchStd / pitchMean : null;

  const voicedRms = list.filter((f) => (f?.rms ?? 0) >= 0.02).map((f) => f.rms);
  const loudMean = voicedRms.length ? voicedRms.reduce((a, b) => a + b, 0) / voicedRms.length : 0;
  const loudStd = voicedRms.length > 1
    ? Math.sqrt(voicedRms.reduce((s, v) => s + (v - loudMean) ** 2, 0) / voicedRms.length)
    : 0;
  const loudnessCv = loudMean > 0 ? loudStd / loudMean : null;

  const silenceScore = bandScore(silenceRatio, 0.08, 0.3, 0, 0.55);
  const pitchScore = pitchVariability === null ? 0.5 : bandScore(pitchVariability, 0.06, 0.28, 0, 0.45);
  const loudScore = loudnessCv === null ? 0.5 : bandScore(loudnessCv, 0.25, 0.8, 0.05, 1.2);
  // "Long stretch of silence" means ~5s+ continuously silent — normal
  // between-word pauses (1-3s) are thinking time, not a delivery problem.
  const pauseScore = longestPauseSec <= 5 ? 1 : longestPauseSec <= 7 ? 0.7 : 0.35;
  const deliveryScore = Math.round(
    clamp01(silenceScore * 0.35 + pitchScore * 0.25 + loudScore * 0.2 + pauseScore * 0.2) * 100
  );

  return {
    silenceRatio: round2(silenceRatio),
    longestPauseSec: round2(longestPauseSec),
    pitchMean: pitchMean === null ? null : Math.round(pitchMean),
    pitchVariability: pitchVariability === null ? null : round2(pitchVariability),
    loudnessCv: loudnessCv === null ? null : round2(loudnessCv),
    deliveryScore,
  };
}

/** One-line plain-English summary of delivery metrics (for the feedback card). */
export function describeDelivery(metrics) {
  if (!metrics || metrics.deliveryScore === null) return null;
  const parts = [];
  if (metrics.longestPauseSec >= 5) parts.push(`a long pause of about ${Math.round(metrics.longestPauseSec)} seconds`);
  if (metrics.pitchVariability !== null && metrics.pitchVariability < 0.05) parts.push("a fairly monotone pitch");
  else if (metrics.pitchVariability !== null && metrics.pitchVariability > 0.3) parts.push("pitch jumping around a lot");
  if (metrics.silenceRatio !== null && metrics.silenceRatio > 0.45) parts.push("long stretches of silence");
  if (metrics.loudnessCv !== null && metrics.loudnessCv < 0.12) parts.push("very even volume — lifts emphasis if you vary it");
  return {
    score: metrics.deliveryScore,
    summary: parts.length
      ? `Heard: ${parts.join(", ")}.`
      : "Sounded steady — comfortable pace, natural pauses, expressive pitch.",
  };
}
