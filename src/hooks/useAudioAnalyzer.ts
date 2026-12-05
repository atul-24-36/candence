import { useEffect, useRef } from 'react';
import { AudioMetrics } from '../types/visualizer';

const FFT_SIZE = 2048;
const BIN_COUNT = FFT_SIZE / 2;

export function useAudioAnalyzer(
  audioRef: React.RefObject<HTMLAudioElement | null>,
  isPlaying: boolean
) {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const connectedElementRef = useRef<HTMLAudioElement | null>(null);
  const frequencyDataRef = useRef<Uint8Array<ArrayBuffer>>(new Uint8Array(BIN_COUNT));

  // Mutable live metrics updated at 60fps without triggering React re-renders
  const metricsRef = useRef<AudioMetrics>({
    bass: 0,
    lowBass: 0,
    mids: 0,
    treble: 0,
    volume: 0,
    beatImpulse: 0,
    dropImpulse: 0,
    isBeat: false,
    isHeavyDrop: false,
    isTrebleSpike: false,
    spectrum: frequencyDataRef.current,
  });

  // Beat / heavy drop / treble spike detector history
  const bassEnergyHistoryRef = useRef<number[]>([]);
  const lowBassHistoryRef = useRef<number[]>([]);
  const trebleHistoryRef = useRef<number[]>([]);
  const prevLowBassRef = useRef<number>(0);
  const prevTrebleRef = useRef<number>(0);
  const lastBeatTimeRef = useRef<number>(0);
  const lastDropTimeRef = useRef<number>(0);
  const lastTrebleTimeRef = useRef<number>(0);

  const ensureAudioGraph = async () => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      audioCtxRef.current = new AudioCtx();
    }

    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    if (!analyserRef.current) {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0.74;
      analyser.minDecibels = -90;
      analyser.maxDecibels = -12;
      analyserRef.current = analyser;
    }

    // Only create MediaElementAudioSourceNode once per <audio> element
    if (connectedElementRef.current !== audioEl) {
      if (sourceRef.current) {
        sourceRef.current.disconnect();
      }
      const source = ctx.createMediaElementSource(audioEl);
      source.connect(analyserRef.current);
      analyserRef.current.connect(ctx.destination);
      sourceRef.current = source;
      connectedElementRef.current = audioEl;
    }
  };

  useEffect(() => {
    if (isPlaying) {
      void ensureAudioGraph();
    }
  }, [isPlaying]);

  useEffect(() => {
    let rafId = 0;

    const tick = (now: number) => {
      const analyser = analyserRef.current;
      const ctx = audioCtxRef.current;
      const data = frequencyDataRef.current;
      const metrics = metricsRef.current;

      if (analyser && ctx && isPlaying) {
        analyser.getByteFrequencyData(data);

        const sampleRate = ctx.sampleRate || 44100;
        const binHz = sampleRate / FFT_SIZE;

        // Frequency band splits:
        // Heavy Bass Drop: 20 - 120 Hz
        // Bass: 20 - 150 Hz
        // Mids: 150 - 4000 Hz
        // Treble: 4000 - 20000 Hz
        const lowBassStart = Math.max(1, Math.floor(20 / binHz));
        const lowBassEnd = Math.min(BIN_COUNT - 1, Math.ceil(120 / binHz));

        const bassStart = lowBassStart;
        const bassEnd = Math.min(BIN_COUNT - 1, Math.ceil(150 / binHz));

        const midsStart = bassEnd + 1;
        const midsEnd = Math.min(BIN_COUNT - 1, Math.ceil(4000 / binHz));

        const trebleStart = midsEnd + 1;
        const trebleEnd = Math.min(BIN_COUNT - 1, Math.floor(20000 / binHz));

        let lowBassSum = 0;
        let lowBassCount = 0;
        for (let i = lowBassStart; i <= lowBassEnd; i++) {
          lowBassSum += data[i];
          lowBassCount++;
        }

        let bassSum = 0;
        let bassCount = 0;
        for (let i = bassStart; i <= bassEnd; i++) {
          bassSum += data[i];
          bassCount++;
        }

        let midsSum = 0;
        let midsCount = 0;
        for (let i = midsStart; i <= midsEnd; i++) {
          midsSum += data[i];
          midsCount++;
        }

        let trebleSum = 0;
        let trebleCount = 0;
        for (let i = trebleStart; i <= trebleEnd; i++) {
          trebleSum += data[i];
          trebleCount++;
        }

        const rawLowBass = lowBassCount > 0 ? lowBassSum / (lowBassCount * 255) : 0;
        const rawBass = bassCount > 0 ? bassSum / (bassCount * 255) : 0;
        const rawMids = midsCount > 0 ? midsSum / (midsCount * 255) : 0;
        const rawTreble = trebleCount > 0 ? trebleSum / (trebleCount * 255) : 0;

        // Smooth attack / release for organic visual response
        metrics.lowBass = metrics.lowBass * 0.5 + rawLowBass * 0.5;
        metrics.bass = metrics.bass * 0.55 + rawBass * 0.45;
        metrics.mids = metrics.mids * 0.6 + rawMids * 0.4;
        metrics.treble = metrics.treble * 0.52 + rawTreble * 0.48;
        metrics.volume =
          metrics.bass * 0.48 + metrics.mids * 0.34 + metrics.treble * 0.18;

        // Standard Bass Beat Detection (20 - 150 Hz)
        const bassHistory = bassEnergyHistoryRef.current;
        const avgBass =
          bassHistory.length > 0
            ? bassHistory.reduce((acc, v) => acc + v, 0) / bassHistory.length
            : 0;
        bassHistory.push(rawBass);
        if (bassHistory.length > 26) bassHistory.shift();

        const isBeat =
          rawBass > 0.32 &&
          rawBass > avgBass * 1.22 &&
          now - lastBeatTimeRef.current > 180;

        if (isBeat) {
          lastBeatTimeRef.current = now;
          metrics.beatImpulse = Math.min(1, Math.max(metrics.beatImpulse, rawBass * 1.15));
          metrics.isBeat = true;
        } else {
          metrics.beatImpulse *= 0.89;
          metrics.isBeat = false;
        }

        // Heavy Bass Drop Detection (20 - 120 Hz sudden spike)
        const lowHistory = lowBassHistoryRef.current;
        const avgLowBass =
          lowHistory.length > 0
            ? lowHistory.reduce((acc, v) => acc + v, 0) / lowHistory.length
            : 0;
        lowHistory.push(rawLowBass);
        if (lowHistory.length > 30) lowHistory.shift();

        const lowDelta = rawLowBass - prevLowBassRef.current;
        prevLowBassRef.current = rawLowBass;

        const isHeavyDrop =
          rawLowBass > 0.44 &&
          rawLowBass > avgLowBass * 1.28 &&
          lowDelta > 0.045 &&
          now - lastDropTimeRef.current > 240;

        if (isHeavyDrop) {
          lastDropTimeRef.current = now;
          metrics.dropImpulse = 1.0;
          metrics.isHeavyDrop = true;
        } else {
          metrics.dropImpulse *= 0.86;
          metrics.isHeavyDrop = false;
        }

        // High Treble / Snare Spike Detection (4000 - 20000 Hz)
        const trebleHistory = trebleHistoryRef.current;
        const avgTreble =
          trebleHistory.length > 0
            ? trebleHistory.reduce((acc, v) => acc + v, 0) / trebleHistory.length
            : 0;
        trebleHistory.push(rawTreble);
        if (trebleHistory.length > 22) trebleHistory.shift();

        const trebleDelta = rawTreble - prevTrebleRef.current;
        prevTrebleRef.current = rawTreble;

        const isTrebleSpike =
          rawTreble > 0.16 &&
          rawTreble > avgTreble * 1.32 &&
          trebleDelta > 0.025 &&
          now - lastTrebleTimeRef.current > 220;

        if (isTrebleSpike) {
          lastTrebleTimeRef.current = now;
          metrics.isTrebleSpike = true;
        } else {
          metrics.isTrebleSpike = false;
        }
      } else {
        metrics.lowBass *= 0.92;
        metrics.bass *= 0.92;
        metrics.mids *= 0.92;
        metrics.treble *= 0.92;
        metrics.volume *= 0.92;
        metrics.beatImpulse *= 0.9;
        metrics.dropImpulse *= 0.88;
        metrics.isBeat = false;
        metrics.isHeavyDrop = false;
        metrics.isTrebleSpike = false;
        for (let i = 0; i < data.length; i++) {
          data[i] = Math.floor(data[i] * 0.88);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  return { metricsRef, ensureAudioGraph };
}
