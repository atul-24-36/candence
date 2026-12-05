import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimationStyle,
  AudioMetrics,
  LyricLine,
  VisualPreset,
  WordAnchor,
  WordAnchorsSnapshot,
} from '../types/visualizer';
import { findActiveLyricIndex } from '../utils/lrcParser';

interface KineticLyricsProps {
  lyrics: LyricLine[];
  currentTime: number;
  duration: number;
  offsetSeconds: number;
  preset: VisualPreset;
  animationStyle: AnimationStyle;
  metricsRef: React.RefObject<AudioMetrics>;
  wordAnchorsRef: React.RefObject<WordAnchorsSnapshot>;
  onSeekToLine: (timeSeconds: number) => void;
  onOpenStudio: () => void;
  hasAudio: boolean;
}

function getThemeGlowRgb(preset: VisualPreset): { primary: string; secondary: string } {
  switch (preset) {
    case 'monochrome-silk':
      return { primary: '255, 255, 255', secondary: '203, 213, 225' };
    case 'cyberpunk':
      return { primary: '34, 211, 238', secondary: '244, 63, 94' };
    case 'warm-gold':
      return { primary: '251, 191, 36', secondary: '234, 88, 12' };
  }
}

/**
 * Smooth scale curve: 0.85 -> 1.05 (at p=0.62) -> 1.0 (at p=1.0)
 */
function scaleOvershoot(p: number): number {
  if (p <= 0) return 0.85;
  if (p >= 1) return 1.0;
  if (p < 0.62) {
    const t = p / 0.62;
    const eased = 1 - Math.pow(1 - t, 3);
    return 0.85 + eased * 0.2;
  }
  const t = (p - 0.62) / 0.38;
  const eased = 1 - Math.pow(1 - t, 2);
  return 1.05 - eased * 0.05;
}

export function KineticLyrics({
  lyrics,
  currentTime,
  duration,
  offsetSeconds,
  preset,
  animationStyle,
  metricsRef,
  wordAnchorsRef,
  onSeekToLine,
  onOpenStudio,
  hasAudio,
}: KineticLyricsProps) {
  const effectiveTime = currentTime + offsetSeconds;

  const activeIndex = useMemo(
    () => findActiveLyricIndex(lyrics, effectiveTime),
    [lyrics, effectiveTime]
  );

  const activeLine = activeIndex >= 0 ? lyrics[activeIndex] : null;
  const nextLine =
    activeIndex >= 0 && activeIndex + 1 < lyrics.length
      ? lyrics[activeIndex + 1]
      : activeIndex === -1 && lyrics.length > 0
        ? lyrics[0]
        : null;

  // Keep brief exiting snapshot when advancing from one active line to the next
  const [exitingLine, setExitingLine] = useState<LyricLine | null>(null);
  const prevActiveRef = useRef<LyricLine | null>(null);

  useEffect(() => {
    const prev = prevActiveRef.current;
    if (prev && prev.id !== activeLine?.id) {
      setExitingLine(prev);
      const timer = window.setTimeout(() => {
        setExitingLine((curr) => (curr?.id === prev.id ? null : curr));
      }, 520);
      prevActiveRef.current = activeLine;
      return () => window.clearTimeout(timer);
    }
    prevActiveRef.current = activeLine;
    return undefined;
  }, [activeLine]);

  // Refs synced for 60fps rAF loop without triggering React re-renders
  const effectiveTimeRef = useRef(effectiveTime);
  const durationRef = useRef(duration);
  const activeIndexRef = useRef(activeIndex);
  const lyricsRef = useRef(lyrics);
  const presetRef = useRef(preset);
  const styleRef = useRef(animationStyle);

  useEffect(() => {
    effectiveTimeRef.current = effectiveTime;
  }, [effectiveTime]);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);
  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);
  useEffect(() => {
    lyricsRef.current = lyrics;
  }, [lyrics]);
  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);
  useEffect(() => {
    styleRef.current = animationStyle;
  }, [animationStyle]);

  const activeContainerRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);

  // Track active line activation timestamp for canvas
  useEffect(() => {
    wordAnchorsRef.current.activeLineId = activeLine?.id ?? null;
    wordAnchorsRef.current.activatedAt = performance.now();
  }, [activeLine?.id, wordAnchorsRef]);

  useEffect(() => {
    if (!hasAudio || lyrics.length === 0) {
      wordAnchorsRef.current.activeLineId = null;
      wordAnchorsRef.current.activeWords = [];
      wordAnchorsRef.current.activeCenter = null;
    }
  }, [hasAudio, lyrics.length, wordAnchorsRef]);

  // 60fps sequential word kinetic engine + spring physics + bounding box anchor capture
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();

    // Spring physics state for Bass Shatter / Punch & bass pulses
    let springScale = 1.0;
    let springVel = 0;
    let shakeX = 0;
    let shakeY = 0;
    let aberration = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.004, (now - lastNow) / 1000));
      lastNow = now;

      const metrics = metricsRef.current;
      const idx = activeIndexRef.current;
      const allLyrics = lyricsRef.current;
      const currPreset = presetRef.current;
      const currStyle = styleRef.current;
      const glowColors = getThemeGlowRgb(currPreset);

      // Spring physics on bass hits / heavy drops
      if (metrics.isHeavyDrop || (currStyle === 'bass-punch' && metrics.isBeat)) {
        const isPunchMode = currStyle === 'bass-punch';
        springScale = Math.max(springScale, isPunchMode ? 1.05 : 1.02);
        springVel = isPunchMode ? 2.1 : 1.15;
        const angle = Math.random() * Math.PI * 2;
        const mag = (isPunchMode ? 5.2 : 2.2) * (0.65 + metrics.lowBass);
        shakeX = Math.cos(angle) * mag;
        shakeY = Math.sin(angle) * mag;
        aberration = isPunchMode ? 1.0 : 0.7;
      }

      const stiffness = 380;
      const damping = 22;
      const force = -stiffness * (springScale - 1.0) - damping * springVel;
      springVel += force * dt;
      springScale = Math.min(1.1, Math.max(0.96, springScale + springVel * dt));

      shakeX *= -0.7;
      shakeY *= -0.7;
      if (Math.abs(shakeX) < 0.08) shakeX = 0;
      if (Math.abs(shakeY) < 0.08) shakeY = 0;
      aberration *= 0.85;
      if (aberration < 0.02) aberration = 0;

      const containerEl = activeContainerRef.current;
      if (containerEl) {
        containerEl.style.transform = `translate3d(${shakeX.toFixed(2)}px, ${shakeY.toFixed(2)}px, 0) scale(${(
          springScale +
          metrics.bass * 0.028
        ).toFixed(4)})`;

        const rect = containerEl.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          wordAnchorsRef.current.activeCenter = {
            x: rect.left + rect.width * 0.5,
            y: rect.top + rect.height * 0.5,
          };
        }
      }

      // Sequential word-by-word animation across current line duration
      const line = idx >= 0 ? allLyrics[idx] : null;
      const next = idx >= 0 && idx + 1 < allLyrics.length ? allLyrics[idx + 1] : null;
      const wordEls = wordRefs.current;
      const wordCount = wordEls.filter(Boolean).length;

      const anchors: WordAnchor[] = [];

      if (line && wordCount > 0) {
        const lineStart = line.time;
        const fallbackEnd =
          durationRef.current > lineStart + 0.6
            ? durationRef.current
            : lineStart + Math.max(2.6, wordCount * 0.55);
        const rawEnd = next ? next.time : fallbackEnd;
        const lineDuration = Math.max(0.55, rawEnd - lineStart);

        // Reveal words smoothly across up to 84% of line duration (capped for long instrumental holds)
        const revealWindow = Math.min(
          lineDuration * 0.84,
          Math.max(1.1, wordCount * 0.62)
        );
        const elapsed = Math.max(0, effectiveTimeRef.current - lineStart);
        const lineExitRatio =
          lineDuration > 0.8
            ? Math.max(0, (elapsed - lineDuration * 0.9) / (lineDuration * 0.1))
            : 0;

        for (let i = 0; i < wordCount; i++) {
          const el = wordEls[i];
          if (!el) continue;

          const triggerTime = (i / wordCount) * revealWindow;
          const animSpan = Math.max(
            0.22,
            Math.min(0.48, (revealWindow / wordCount) * 1.35)
          );
          const p = Math.max(0, Math.min(1, (elapsed - triggerTime) / animSpan));

          let scale = scaleOvershoot(p);
          let tx = 0;
          let ty = 0;
          let blurPx = (1 - p) * 6.5;
          let opacity = 0.2 + p * 0.8;

          if (currStyle === 'wave-cascade') {
            // Smooth vertical wave ripple upward into crisp glowing aura
            const waveArc = Math.sin(p * Math.PI) * -9;
            ty = (1 - p) * 16 + waveArc;
            blurPx = (1 - p) * 6;
          } else if (currStyle === 'depth-zoom') {
            // Fly forward from blurred background depth into focus, drift past at line end
            const zoomIn = 0.58 + Math.min(1, p * 1.15) * 0.42;
            const overshoot = p > 0.55 && p < 0.9 ? Math.sin(((p - 0.55) / 0.35) * Math.PI) * 0.06 : 0;
            const driftPast = lineExitRatio * 0.14;
            scale = zoomIn + overshoot + driftPast;
            blurPx = (1 - p) * 11 + lineExitRatio * 4;
            opacity = (0.14 + p * 0.86) * (1 - lineExitRatio * 0.6);
            ty = (1 - p) * 6 - lineExitRatio * 10;
          } else if (currStyle === 'bass-punch') {
            // Slam down from 1.24 -> 0.96 -> 1.0 with crisp impact
            if (p <= 0) {
              scale = 0.82;
            } else if (p < 0.45) {
              scale = 0.82 + (p / 0.45) * 0.36;
            } else if (p < 0.8) {
              scale = 1.18 - ((p - 0.45) / 0.35) * 0.22;
            } else {
              scale = 0.96 + ((p - 0.8) / 0.2) * 0.04;
            }
            blurPx = (1 - p) * 4;
          } else {
            // Constellation Weave: clean glide + luminous star focus
            ty = (1 - p) * 10;
            blurPx = (1 - p) * 5.5;
          }

          const glowBoost = Math.min(
            1,
            p * (0.45 + metrics.volume * 0.85 + metrics.beatImpulse * 0.4)
          );
          const abPx =
            (currStyle === 'bass-punch' ? 3.8 : 2.6) * aberration * (0.4 + p * 0.6);
          const abAlpha = aberration * 0.82 * p;

          el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
          el.style.filter = blurPx > 0.15 ? `blur(${blurPx.toFixed(2)}px)` : 'none';
          el.style.opacity = opacity.toFixed(3);

          const baseShadow = `0 0 ${(10 + glowBoost * 28).toFixed(1)}px rgba(${glowColors.primary}, ${(
            0.22 +
            glowBoost * 0.62
          ).toFixed(3)}), 0 0 ${(4 + glowBoost * 16).toFixed(1)}px rgba(${glowColors.secondary}, ${(
            0.12 +
            glowBoost * 0.4
          ).toFixed(3)})`;

          el.style.textShadow =
            abAlpha > 0.03
              ? `${(-abPx).toFixed(2)}px 0 0 rgba(255, 45, 95, ${abAlpha.toFixed(3)}), ${abPx.toFixed(2)}px 0 0 rgba(34, 211, 238, ${abAlpha.toFixed(3)}), ${baseShadow}`
              : baseShadow;

          const wRect = el.getBoundingClientRect();
          if (wRect.width > 0 || wRect.height > 0) {
            anchors.push({
              x: wRect.left + wRect.width * 0.5,
              y: wRect.top + wRect.height * 0.5,
              progress: p,
            });
          }
        }
      }

      wordAnchorsRef.current.activeWords = anchors;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [metricsRef, wordAnchorsRef]);

  if (!hasAudio) {
    return null;
  }

  if (lyrics.length === 0) {
    return (
      <div className="relative z-10 flex flex-col items-center justify-center h-full px-6 text-center pointer-events-auto">
        <p className="text-zinc-300 text-lg md:text-xl font-medium tracking-tight mb-4">
          Audio loaded without synced lyrics
        </p>
        <button
          type="button"
          onClick={onOpenStudio}
          className="px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/16 border border-white/15 text-sm font-medium text-white backdrop-blur-md transition-colors cursor-pointer whitespace-nowrap"
        >
          Add LRC or Tap-to-Sync Lyrics
        </button>
      </div>
    );
  }

  const activeWords = activeLine ? activeLine.text.trim().split(/\s+/) : [];
  const exitingWords = exitingLine ? exitingLine.text.trim().split(/\s+/) : [];

  // Reset word refs array to match active word count cleanly
  wordRefs.current = wordRefs.current.slice(0, activeWords.length);

  const fontClass =
    preset === 'warm-gold'
      ? 'font-editorial italic font-semibold'
      : preset === 'cyberpunk'
        ? 'font-display font-bold tracking-tight'
        : 'font-display font-semibold tracking-tight';

  const activeColorClass =
    preset === 'warm-gold' ? 'text-amber-50' : 'text-white';

  return (
    <div className="relative z-10 flex flex-col items-center justify-center h-full w-full px-6 md:px-16 select-none pointer-events-none">
      <div
        style={{ perspective: '950px' }}
        className="relative w-full max-w-4xl flex flex-col items-center justify-center text-center"
      >
        {/* Exiting Line: disperses upward & fades into mist cleanly */}
        {exitingLine && (
          <div
            key={`exit-${exitingLine.id}`}
            aria-hidden="true"
            className="absolute inset-x-0 -top-6 flex justify-center pointer-events-none"
          >
            <div
              className={`inline-flex flex-wrap justify-center gap-x-[0.28em] gap-y-1 text-3xl sm:text-4xl md:text-5xl lg:text-[3.35rem] leading-tight ${fontClass} ${activeColorClass} animate-[lyricMistOut_500ms_cubic-bezier(0.16,1,0.3,1)_forwards]`}
            >
              {exitingWords.map((word, wIdx) => (
                <span key={`ex-${exitingLine.id}-${wIdx}`} className="inline-block">
                  {word}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Active Lyric Line: centered focal stage with word-by-word kinetic spans */}
        {activeLine ? (
          <div
            key={activeLine.id}
            ref={activeContainerRef}
            className="relative z-10 py-3 px-4"
          >
            <div
              className={`inline-flex flex-wrap justify-center gap-x-[0.3em] gap-y-1.5 text-3xl sm:text-4xl md:text-5xl lg:text-[3.5rem] leading-tight text-balance ${fontClass} ${activeColorClass}`}
            >
              {activeWords.map((word, wIdx) => (
                <span
                  key={`${activeLine.id}-w-${wIdx}`}
                  ref={(el) => {
                    wordRefs.current[wIdx] = el;
                  }}
                  style={{ opacity: 0.2, willChange: 'transform, opacity, filter' }}
                  className="inline-block"
                >
                  {word}
                </span>
              ))}
            </div>
          </div>
        ) : (
          /* Pre-intro cue before the first timestamp arrives */
          <div className="py-3 px-4 opacity-50">
            <p className="text-sm text-zinc-400 tracking-wide">
              Waiting for first lyric cue
            </p>
          </div>
        )}

        {/* Faint, Blurred Ghost Preview of the Next Line */}
        {nextLine && (
          <button
            type="button"
            onClick={() => onSeekToLine(Math.max(0, nextLine.time - offsetSeconds))}
            className="mt-7 pointer-events-auto cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 rounded-lg px-4 py-1.5"
          >
            <span
              className={`block text-base sm:text-lg md:text-xl text-zinc-400/55 group-hover:text-zinc-200/80 transition-all duration-300 blur-[1.8px] group-hover:blur-none ${fontClass}`}
            >
              {nextLine.text}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
