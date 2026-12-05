import { useEffect, useMemo, useRef } from 'react';
import { VISUAL_PRESETS, VisualPreset } from '../types/visualizer';

interface UseMediaSessionProps {
  hasAudio: boolean;
  trackTitle: string;
  preset: VisualPreset;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (time: number) => void;
  onPreviousTrack: () => void;
  onNextTrack: () => void;
}

function generateCoverArtDataUrl(
  trackTitle: string,
  preset: VisualPreset
): string {
  if (typeof document === 'undefined') return '';
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const palette =
    preset === 'cyberpunk'
      ? { primary: '34, 211, 238', secondary: '244, 63, 94', text: '#ecfeff' }
      : preset === 'warm-gold'
        ? { primary: '251, 191, 36', secondary: '234, 88, 12', text: '#fef3c7' }
        : { primary: '228, 228, 231', secondary: '148, 163, 184', text: '#ffffff' };

  // Obsidian backdrop
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, size, size);

  // Ambient center glow
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.45,
    18,
    size * 0.5,
    size * 0.45,
    size * 0.52
  );
  grad.addColorStop(0, `rgba(${palette.primary}, 0.28)`);
  grad.addColorStop(0.55, `rgba(${palette.secondary}, 0.12)`);
  grad.addColorStop(1, 'rgba(5, 5, 7, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Intertwined silk wave emblem
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 8) {
      const xNorm = x / size;
      const y =
        size * 0.44 +
        Math.sin(xNorm * Math.PI * 2.4 + t * 2.2) * (44 + t * 22) +
        Math.cos(xNorm * Math.PI * 3.8 - t * 1.4) * 18;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle =
      i % 2 === 0
        ? `rgba(${palette.primary}, 0.16)`
        : `rgba(${palette.secondary}, 0.14)`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();

  // Center glowing musical emblem
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = `rgba(${palette.primary}, 0.85)`;
  ctx.shadowBlur = 24;
  ctx.fillStyle = palette.text;
  ctx.font = '600 132px system-ui, sans-serif';
  ctx.fillText('♫', size * 0.5, size * 0.43);
  ctx.restore();

  // Clean wordmark & stripped track title
  const cleanTitle = trackTitle.replace(/\.[^/.]+$/, '').slice(0, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.textAlign = 'center';
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText(cleanTitle || 'Cadence', size * 0.5, size * 0.78);

  ctx.fillStyle = 'rgba(161, 161, 170, 0.8)';
  ctx.font = '500 16px system-ui, sans-serif';
  ctx.fillText('Cadence Lyric Visualizer', size * 0.5, size * 0.85);

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

export function useMediaSession({
  hasAudio,
  trackTitle,
  preset,
  isPlaying,
  currentTime,
  duration,
  onPlay,
  onPause,
  onSeek,
  onPreviousTrack,
  onNextTrack,
}: UseMediaSessionProps) {
  const callbacksRef = useRef({
    onPlay,
    onPause,
    onSeek,
    onPreviousTrack,
    onNextTrack,
    currentTime,
    duration,
  });

  useEffect(() => {
    callbacksRef.current = {
      onPlay,
      onPause,
      onSeek,
      onPreviousTrack,
      onNextTrack,
      currentTime,
      duration,
    };
  }, [onPlay, onPause, onSeek, onPreviousTrack, onNextTrack, currentTime, duration]);

  const artworkUrl = useMemo(() => {
    if (!hasAudio) return '';
    return generateCoverArtDataUrl(trackTitle, preset);
  }, [hasAudio, trackTitle, preset]);

  // Update lock-screen metadata when track or theme changes
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      !hasAudio
    ) {
      return;
    }

    const cleanTitle = trackTitle.replace(/\.[^/.]+$/, '') || 'Untitled Track';
    const presetLabel = VISUAL_PRESETS[preset].label;

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: cleanTitle,
        artist: 'Cadence Studio',
        album: presetLabel,
        artwork: artworkUrl
          ? [{ src: artworkUrl, sizes: '512x512', type: 'image/png' }]
          : [],
      });
    } catch {
      // Ignore unsupported MediaMetadata configurations
    }
  }, [hasAudio, trackTitle, preset, artworkUrl]);

  // Update playback state ('playing' | 'paused')
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      !hasAudio
    ) {
      return;
    }
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {
      // Ignore if unsupported
    }
  }, [hasAudio, isPlaying]);

  // Register lock-screen transport controls
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      !hasAudio
    ) {
      return;
    }

    const ms = navigator.mediaSession;
    const setHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Action may not be supported on this platform
      }
    };

    setHandler('play', () => callbacksRef.current.onPlay());
    setHandler('pause', () => callbacksRef.current.onPause());
    setHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        callbacksRef.current.onSeek(details.seekTime);
      }
    });
    setHandler('seekbackward', (details) => {
      const offset = details.seekOffset ?? 10;
      callbacksRef.current.onSeek(Math.max(0, callbacksRef.current.currentTime - offset));
    });
    setHandler('seekforward', (details) => {
      const offset = details.seekOffset ?? 10;
      const dur = callbacksRef.current.duration;
      const target = callbacksRef.current.currentTime + offset;
      callbacksRef.current.onSeek(
        Number.isFinite(dur) && dur > 0 ? Math.min(dur, target) : target
      );
    });
    setHandler('previoustrack', () => callbacksRef.current.onPreviousTrack());
    setHandler('nexttrack', () => callbacksRef.current.onNextTrack());

    return () => {
      setHandler('play', null);
      setHandler('pause', null);
      setHandler('seekto', null);
      setHandler('seekbackward', null);
      setHandler('seekforward', null);
      setHandler('previoustrack', null);
      setHandler('nexttrack', null);
    };
  }, [hasAudio]);

  // Sync lock-screen timeline scrub bar periodically (~1s) & on seek/pause
  const lastSyncedSecondRef = useRef<number>(-1);
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function' ||
      !hasAudio
    ) {
      return;
    }

    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(currentTime)) {
      return;
    }

    const wholeSec = Math.floor(currentTime);
    if (isPlaying && wholeSec === lastSyncedSecondRef.current) {
      return;
    }
    lastSyncedSecondRef.current = wholeSec;

    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: 1,
        position: Math.max(0, Math.min(currentTime, duration)),
      });
    } catch {
      // Ignore invalid position state errors during transitions
    }
  }, [hasAudio, isPlaying, currentTime, duration]);
}
