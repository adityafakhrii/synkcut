import { useEffect, useMemo, useState } from "react";
import { toAssetUrl } from "../lib/tauriBridge";

const waveformCache = new Map<string, number[]>();

interface AudioWaveformBarProps {
  audioPath: string | null;
  playheadPercent: number;
  barCount?: number;
}

/**
 * Decodes local voiceover WAV/MP3 via Web Audio API into crisp studio RMS waveform bars.
 * Cached by audioPath so switching scenes or scrubbing incurs zero re-decode cost.
 */
export default function AudioWaveformBar({
  audioPath,
  playheadPercent,
  barCount = 96,
}: AudioWaveformBarProps) {
  const [peaks, setPeaks] = useState<number[] | null>(() =>
    audioPath ? waveformCache.get(audioPath) ?? null : null
  );

  useEffect(() => {
    if (!audioPath) {
      setPeaks(null);
      return;
    }
    const cached = waveformCache.get(audioPath);
    if (cached) {
      setPeaks(cached);
      return;
    }

    let cancelled = false;
    const url = toAssetUrl(audioPath);

    (async () => {
      try {
        const resp = await fetch(url);
        if (!resp.ok) return;
        const buf = await resp.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(buf);
        const channel = decoded.getChannelData(0);
        const step = Math.max(1, Math.floor(channel.length / barCount));
        const raw: number[] = [];
        let maxRms = 0.001;

        for (let i = 0; i < barCount; i++) {
          const start = i * step;
          const end = Math.min(channel.length, start + step);
          let sum = 0;
          const sampleStride = Math.max(1, Math.floor((end - start) / 64));
          let count = 0;
          for (let j = start; j < end; j += sampleStride) {
            const v = channel[j];
            sum += v * v;
            count++;
          }
          const rms = Math.sqrt(sum / Math.max(1, count));
          raw.push(rms);
          if (rms > maxRms) maxRms = rms;
        }
        ctx.close().catch(() => {});

        const normalized = raw.map((v) => Math.max(0.12, Math.min(1, v / maxRms)));
        waveformCache.set(audioPath, normalized);
        if (!cancelled) setPeaks(normalized);
      } catch {
        // Fallback silently to subtle cadence bars
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [audioPath, barCount]);

  const bars = useMemo(() => {
    if (peaks && peaks.length > 0) return peaks;
    // Subtle deterministic studio cadence when audio hasn't been attached yet
    return Array.from({ length: barCount }, (_, i) => {
      const wave = 0.25 + 0.35 * Math.abs(Math.sin(i * 0.42) * Math.cos(i * 0.17));
      return Number(wave.toFixed(2));
    });
  }, [peaks, barCount]);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-1 bottom-1 flex items-center gap-[2px] overflow-hidden rounded-md px-1"
      aria-hidden="true"
    >
      {bars.map((amp, i) => {
        const barPct = ((i + 0.5) / bars.length) * 100;
        const played = barPct <= playheadPercent;
        return (
          <span
            key={i}
            className="flex-1 rounded-full transition-colors duration-75"
            style={{
              height: `${Math.round(amp * 100)}%`,
              backgroundColor: played ? "var(--accent)" : "var(--border-strong)",
              opacity: played ? 0.85 : 0.48,
            }}
          />
        );
      })}
    </div>
  );
}
