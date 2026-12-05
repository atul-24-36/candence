import { useEffect, useRef } from 'react';
import {
  AnimationStyle,
  AudioMetrics,
  VisualPreset,
  WordAnchorsSnapshot,
} from '../types/visualizer';

interface VisualizerCanvasProps {
  preset: VisualPreset;
  animationStyle: AnimationStyle;
  metricsRef: React.RefObject<AudioMetrics>;
  wordAnchorsRef: React.RefObject<WordAnchorsSnapshot>;
  isPlaying: boolean;
}

const MUSICAL_GLYPHS = ['♪', '♫', '♬', '𝄞', '𝄢'] as const;
const SILK_THREAD_COUNT = 22;

interface SilkThread {
  phaseOffset: number;
  freqA: number;
  freqB: number;
  ampScale: number;
  spreadOffset: number;
  lineWidth: number;
  alphaBase: number;
  colorMix: number;
}

interface FloatingNote {
  glyph: string;
  progress: number; // 0..1 along the flowing ribbon (bottom -> top or top -> bottom)
  speed: number;
  lateralOffset: number; // perpendicular drift from ribbon centerline
  vx: number;
  vy: number;
  burst: boolean;
  x: number;
  y: number;
  depth: number; // 0 = far/blurred, 1 = mid, 2 = foreground crisp glow
  size: number;
  rotation: number;
  rotSpeed: number;
  phase: number;
  alpha: number;
  decay: number;
  colorMix: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  speed: number;
  alpha: number;
  lineWidth: number;
}

interface ThemePalette {
  primaryRgb: string;
  secondaryRgb: string;
  highlightRgb: string;
}

function getThemePalette(preset: VisualPreset): ThemePalette {
  switch (preset) {
    case 'monochrome-silk':
      return {
        primaryRgb: '228, 228, 231', // Silver silk
        secondaryRgb: '148, 163, 184', // Cool slate silver
        highlightRgb: '255, 255, 255', // Crisp white
      };
    case 'cyberpunk':
      return {
        primaryRgb: '34, 211, 238', // Electric cyan
        secondaryRgb: '244, 63, 94', // Neon magenta-rose
        highlightRgb: '236, 254, 255', // Bright cyan-white
      };
    case 'warm-gold':
      return {
        primaryRgb: '251, 191, 36', // Molten gold
        secondaryRgb: '234, 88, 12', // Warm amber-copper
        highlightRgb: '254, 243, 199', // Warm ivory
      };
  }
}

export function VisualizerCanvas({
  preset,
  animationStyle,
  metricsRef,
  wordAnchorsRef,
  isPlaying,
}: VisualizerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const presetRef = useRef<VisualPreset>(preset);
  const styleRef = useRef<AnimationStyle>(animationStyle);
  const isPlayingRef = useRef<boolean>(isPlaying);

  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);

  useEffect(() => {
    styleRef.current = animationStyle;
  }, [animationStyle]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    // 22 intertwined silky sine-wave threads
    const threads: SilkThread[] = Array.from({ length: SILK_THREAD_COUNT }, (_, i) => {
      const tNorm = i / (SILK_THREAD_COUNT - 1);
      return {
        phaseOffset: tNorm * Math.PI * 2.6 + (i % 3) * 0.45,
        freqA: 2.1 + (i % 5) * 0.38,
        freqB: 4.3 + ((i + 2) % 4) * 0.55,
        ampScale: 0.72 + Math.sin(tNorm * Math.PI) * 0.62,
        spreadOffset: (tNorm - 0.5) * 2.0,
        lineWidth: 0.85 + Math.sin(tNorm * Math.PI) * 1.45,
        alphaBase: 0.045 + Math.sin(tNorm * Math.PI) * 0.085,
        colorMix: tNorm,
      };
    });

    // Helper: diagonal/vertical flowing ribbon centerline at normalized y (0..1)
    const getRibbonPoint = (
      yNorm: number,
      waveTime: number,
      ribbonSpread: number,
      thread?: SilkThread
    ) => {
      const y = yNorm * (height + 120) - 60;
      // Diagonal sweep from upper-right-ish (~66% width) down toward lower-left-ish (~34% width)
      const diagBase = width * (0.64 - yNorm * 0.28);
      const macroSway =
        Math.sin(yNorm * Math.PI * 1.65 + waveTime * 0.55) * (width * 0.09);

      if (!thread) {
        return { x: diagBase + macroSway, y };
      }

      const silkOsc =
        Math.sin(yNorm * thread.freqA * Math.PI + waveTime + thread.phaseOffset) *
          (ribbonSpread * 0.65 * thread.ampScale) +
        Math.cos(
          yNorm * thread.freqB * Math.PI - waveTime * 0.72 + thread.phaseOffset * 1.3
        ) *
          (ribbonSpread * 0.34 * thread.ampScale) +
        thread.spreadOffset * (ribbonSpread * 0.38);

      return {
        x: diagBase + macroSway + silkOsc,
        y,
      };
    };

    const createStreamNote = (initial = false): FloatingNote => {
      const depthRoll = Math.random();
      const depth = depthRoll < 0.38 ? 0 : depthRoll < 0.78 ? 1 : 2;
      const progress = initial ? Math.random() : 1.04 + Math.random() * 0.08;
      return {
        glyph: MUSICAL_GLYPHS[Math.floor(Math.random() * MUSICAL_GLYPHS.length)],
        progress,
        speed:
          (depth === 0 ? 0.032 : depth === 1 ? 0.052 : 0.078) *
          (0.8 + Math.random() * 0.45),
        lateralOffset: (Math.random() - 0.5) * (depth === 0 ? 230 : depth === 1 ? 170 : 120),
        vx: 0,
        vy: 0,
        burst: false,
        x: 0,
        y: 0,
        depth,
        size:
          depth === 0
            ? 14 + Math.random() * 8
            : depth === 1
              ? 20 + Math.random() * 11
              : 28 + Math.random() * 16,
        rotation: (Math.random() - 0.5) * 0.55,
        rotSpeed: (Math.random() - 0.5) * 0.45,
        phase: Math.random() * Math.PI * 2,
        alpha: depth === 0 ? 0.22 : depth === 1 ? 0.48 : 0.85,
        decay: 0,
        colorMix: Math.random(),
      };
    };

    const notes: FloatingNote[] = Array.from({ length: 34 }, () =>
      createStreamNote(true)
    );
    const MAX_NOTES = 76;
    const shockwaves: Shockwave[] = [];

    const spawnBurstNotes = (waveTime: number, spread: number, intensity: number) => {
      const count = 10;
      for (let i = 0; i < count; i++) {
        if (notes.length >= MAX_NOTES) {
          // Remove oldest burst note or first note
          const burstIdx = notes.findIndex((n) => n.burst);
          notes.splice(burstIdx >= 0 ? burstIdx : 0, 1);
        }
        const yNorm = 0.18 + Math.random() * 0.64;
        const origin = getRibbonPoint(yNorm, waveTime, spread);
        const angle = (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.1;
        const speed = (2.2 + Math.random() * 4.2) * (0.75 + intensity * 0.8);
        const depth = Math.random() < 0.45 ? 2 : 1;

        notes.push({
          glyph: MUSICAL_GLYPHS[Math.floor(Math.random() * MUSICAL_GLYPHS.length)],
          progress: yNorm,
          speed: 0,
          lateralOffset: 0,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.8,
          burst: true,
          x: origin.x + (Math.random() - 0.5) * 40,
          y: origin.y + (Math.random() - 0.5) * 40,
          depth,
          size: depth === 2 ? 26 + Math.random() * 14 : 18 + Math.random() * 10,
          rotation: (Math.random() - 0.5) * 0.6,
          rotSpeed: (Math.random() - 0.5) * 1.6,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.92,
          decay: 0.011 + Math.random() * 0.009,
          colorMix: Math.random(),
        });
      }
    };

    const spawnShockwave = (cx: number, cy: number, intensity: number) => {
      const maxDim = Math.max(width, height);
      shockwaves.push({
        x: cx,
        y: cy,
        radius: 18,
        maxRadius: maxDim * (0.34 + intensity * 0.2),
        speed: 8.5 + intensity * 6.5,
        alpha: 0.62,
        lineWidth: 2.2 + intensity * 1.2,
      });
    };

    let waveTime = 0;
    let lastTimeMs = performance.now();
    let smoothBass = 0;
    let smoothMids = 0;
    let smoothTreble = 0;
    let rafId = 0;

    const render = (timeMs: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (timeMs - lastTimeMs) / 1000));
      lastTimeMs = timeMs;
      const t = timeMs * 0.001;

      const activePreset = presetRef.current;
      const activeStyle = styleRef.current;
      const palette = getThemePalette(activePreset);
      const metrics = metricsRef.current;
      const anchors = wordAnchorsRef.current;

      smoothBass = smoothBass * 0.72 + metrics.bass * 0.28;
      smoothMids = smoothMids * 0.75 + metrics.mids * 0.25;
      smoothTreble = smoothTreble * 0.75 + metrics.treble * 0.25;
      const beat = metrics.beatImpulse;
      const drop = metrics.dropImpulse;

      // Wave ripples faster & widens on bass hits
      const waveSpeed = isPlayingRef.current
        ? 0.95 + smoothBass * 2.4 + beat * 1.45 + smoothMids * 0.65
        : 0.55;
      waveTime += dt * waveSpeed;

      const baseSpread = Math.min(width, height) * 0.14;
      const ribbonSpread =
        baseSpread * (1 + smoothBass * 0.95 + beat * 0.55 + drop * 0.45);

      // Heavy bass drop: burst extra musical notes outward from wave stream + shockwave
      if (isPlayingRef.current && metrics.isHeavyDrop) {
        spawnBurstNotes(waveTime, ribbonSpread, Math.max(0.55, metrics.lowBass));
        const cx = anchors.activeCenter?.x ?? width / 2;
        const cy = anchors.activeCenter?.y ?? height / 2;
        spawnShockwave(cx, cy, Math.max(0.5, metrics.lowBass));
      }

      // 1. Deep Obsidian Black Background (#050507)
      ctx.fillStyle = '#050507';
      ctx.fillRect(0, 0, width, height);

      // Subtle atmospheric center-ribbon glow
      const ambGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        10,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.58
      );
      ambGrad.addColorStop(
        0,
        `rgba(${palette.primaryRgb}, ${0.035 + smoothBass * 0.085 + drop * 0.06})`
      );
      ambGrad.addColorStop(
        0.5,
        `rgba(${palette.secondaryRgb}, ${0.018 + smoothMids * 0.04})`
      );
      ambGrad.addColorStop(1, 'rgba(5, 5, 7, 0)');
      ctx.fillStyle = ambGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Flowing Silk Wave Ribbon (22 intertwined semi-transparent sine-wave threads)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const STEPS = 68;
      const brightnessBoost = 1 + smoothBass * 1.35 + beat * 0.85 + drop * 0.6;

      for (let i = 0; i < threads.length; i++) {
        const th = threads[i];
        ctx.beginPath();
        for (let s = 0; s <= STEPS; s++) {
          const yNorm = s / STEPS;
          const pt = getRibbonPoint(yNorm, waveTime, ribbonSpread, th);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }

        const rgb =
          th.colorMix < 0.35
            ? palette.secondaryRgb
            : th.colorMix > 0.72
              ? palette.highlightRgb
              : palette.primaryRgb;

        const alpha = Math.min(0.45, th.alphaBase * brightnessBoost);
        ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
        ctx.lineWidth = th.lineWidth * (1 + smoothTreble * 0.35 + beat * 0.25);
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // 3. Floating Musical Symbols drifting organically along the wave path
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = notes.length - 1; i >= 0; i--) {
        const n = notes[i];

        if (n.burst) {
          n.x += n.vx;
          n.y += n.vy;
          n.vx *= 0.975;
          n.vy *= 0.975;
          n.rotation += n.rotSpeed * dt;
          n.alpha -= n.decay;

          if (n.alpha <= 0.015) {
            notes.splice(i, 1);
            continue;
          }
        } else {
          const driftSpeed = n.speed * (1 + smoothBass * 0.8 + smoothMids * 0.6);
          n.progress -= driftSpeed * dt;
          n.rotation += n.rotSpeed * dt;

          if (n.progress < -0.08) {
            // Recycle cleanly back to bottom of the flowing stream
            const recycled = createStreamNote(false);
            notes[i] = recycled;
            continue;
          }

          const pathPt = getRibbonPoint(n.progress, waveTime, ribbonSpread);
          const sway =
            Math.sin(t * 1.15 + n.phase) * (16 + smoothMids * 24) +
            n.lateralOffset * (1 + smoothBass * 0.35);
          n.x = pathPt.x + sway;
          n.y = pathPt.y;
        }

        const rgb =
          n.depth === 2
            ? palette.highlightRgb
            : n.colorMix > 0.55
              ? palette.primaryRgb
              : palette.secondaryRgb;

        const edgeFade = n.burst
          ? 1
          : Math.min(1, Math.min(n.progress + 0.06, 1.06 - n.progress) * 5);

        const drawAlpha = Math.max(
          0,
          Math.min(0.95, n.alpha * edgeFade * (0.85 + smoothTreble * 0.35))
        );

        ctx.save();
        ctx.translate(n.x, n.y);
        ctx.rotate(n.rotation);
        ctx.font = `${Math.round(n.size)}px "Outfit", "DM Sans", serif`;

        if (n.depth === 0) {
          // Distant depth notes: subtle soft blur glow & lower opacity
          ctx.shadowColor = `rgba(${rgb}, ${drawAlpha * 0.65})`;
          ctx.shadowBlur = 10;
          ctx.fillStyle = `rgba(${rgb}, ${drawAlpha * 0.55})`;
        } else if (n.depth === 1) {
          ctx.shadowColor = `rgba(${rgb}, ${drawAlpha * 0.5})`;
          ctx.shadowBlur = 6;
          ctx.fillStyle = `rgba(${rgb}, ${drawAlpha * 0.82})`;
        } else {
          // Foreground crisp glowing notes
          ctx.shadowColor = `rgba(${palette.highlightRgb}, ${drawAlpha * 0.85})`;
          ctx.shadowBlur = 14 + beat * 8;
          ctx.fillStyle = `rgba(${rgb}, ${drawAlpha})`;
        }

        ctx.fillText(n.glyph, 0, 0);
        ctx.restore();
      }

      // 4. 'Constellation Weave' Mode Overlay (word-by-word glowing constellation lines)
      if (activeStyle === 'constellation-weave' && anchors.activeWords.length > 0) {
        const activeWords = anchors.activeWords;

        // Draw sequential constellation lines connecting words as each activates
        for (let i = 0; i < activeWords.length - 1; i++) {
          const w1 = activeWords[i];
          const w2 = activeWords[i + 1];
          const segProgress = Math.max(0, Math.min(1, w2.progress * 1.15));
          if (segProgress <= 0.01) continue;

          const ex = w1.x + (w2.x - w1.x) * segProgress;
          const ey = w1.y + (w2.y - w1.y) * segProgress;

          const lineGrad = ctx.createLinearGradient(w1.x, w1.y, ex, ey);
          const alpha = 0.38 + smoothMids * 0.32 + drop * 0.25;
          lineGrad.addColorStop(0, `rgba(${palette.primaryRgb}, ${alpha})`);
          lineGrad.addColorStop(1, `rgba(${palette.highlightRgb}, ${alpha})`);

          ctx.strokeStyle = lineGrad;
          ctx.lineWidth = 1.5 + drop * 0.9;
          ctx.beginPath();
          ctx.moveTo(w1.x, w1.y);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }

        // Star nodes at each activated word
        for (let i = 0; i < activeWords.length; i++) {
          const w = activeWords[i];
          if (w.progress <= 0.02) continue;
          const nodeAlpha = Math.min(1, w.progress * 1.15) * (0.72 + drop * 0.28);
          const haloR = (8 + drop * 5) * Math.min(1, w.progress * 1.3);

          const grad = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, haloR * 2);
          grad.addColorStop(0, `rgba(${palette.highlightRgb}, ${nodeAlpha})`);
          grad.addColorStop(0.4, `rgba(${palette.primaryRgb}, ${nodeAlpha * 0.55})`);
          grad.addColorStop(1, `rgba(${palette.primaryRgb}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(w.x, w.y, haloR * 2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `rgba(${palette.highlightRgb}, ${nodeAlpha})`;
          ctx.beginPath();
          ctx.arc(w.x, w.y, 2.3 + drop * 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 5. Heavy Bass Drop Expanding Shockwaves
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.radius += sw.speed;
        sw.speed *= 0.985;
        const lifeRatio = sw.radius / sw.maxRadius;
        sw.alpha = Math.max(0, (1 - lifeRatio) * 0.65);

        if (sw.alpha <= 0.015 || sw.radius >= sw.maxRadius) {
          shockwaves.splice(i, 1);
          continue;
        }

        ctx.strokeStyle = `rgba(${palette.primaryRgb}, ${sw.alpha})`;
        ctx.lineWidth = sw.lineWidth * (1 - lifeRatio * 0.5);
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [metricsRef, wordAnchorsRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 h-full w-full pointer-events-none select-none z-0"
    />
  );
}
