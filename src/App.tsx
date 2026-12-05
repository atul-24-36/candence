import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  FileAudio,
  Library,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { InputStudioModal } from './components/InputStudioModal';
import { KineticLyrics } from './components/KineticLyrics';
import { LibraryDrawer } from './components/LibraryDrawer';
import { PlayerBar } from './components/PlayerBar';
import { VisualizerCanvas } from './components/VisualizerCanvas';
import { useAudioAnalyzer } from './hooks/useAudioAnalyzer';
import { useMediaSession } from './hooks/useMediaSession';
import { useWakeLock } from './hooks/useWakeLock';
import {
  ANIMATION_STYLES,
  AnimationStyle,
  LyricLine,
  normalizePreset,
  VISUAL_PRESETS,
  VisualPreset,
  WordAnchorsSnapshot,
} from './types/visualizer';
import {
  generateSampleAudioUrl,
  SAMPLE_LRC_LYRICS,
  SAMPLE_TRACK_TITLE,
} from './utils/demoAudio';
import {
  deleteLibraryTrack,
  exportLibraryBackup,
  getAllLibraryTracks,
  importLibraryBackup,
  SavedTrackRecord,
  saveLibraryTrack,
} from './utils/libraryDb';
import { parseLrc } from './utils/lrcParser';

const PRESET_LIST: VisualPreset[] = [
  'monochrome-silk',
  'cyberpunk',
  'warm-gold',
];

export default function App() {
  const [preset, setPreset] = useState<VisualPreset>('monochrome-silk');
  const [animationStyle, setAnimationStyle] =
    useState<AnimationStyle>('wave-cascade');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [trackTitle, setTrackTitle] = useState<string>('No Track Loaded');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [offsetSeconds, setOffsetSeconds] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [rawLrcText, setRawLrcText] = useState<string>('');
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);

  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [isGlobalDragging, setIsGlobalDragging] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isLoadingSample, setIsLoadingSample] = useState(false);

  // Saved Library (IndexedDB) state
  const [libraryTracks, setLibraryTracks] = useState<SavedTrackRecord[]>([]);
  const [activeLibraryId, setActiveLibraryId] = useState<string | null>(null);
  const [isSavingToLibrary, setIsSavingToLibrary] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cadence_autoplay_next') === 'true';
    } catch {
      return false;
    }
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const currentAudioBlobRef = useRef<Blob | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wordAnchorsRef = useRef<WordAnchorsSnapshot>({
    activeLineId: null,
    activatedAt: 0,
    activeCenter: null,
    activeWords: [],
  });

  const { metricsRef, ensureAudioGraph } = useAudioAnalyzer(audioRef, isPlaying);
  const {
    isWakeLockSupported,
    keepAwakeEnabled,
    isWakeLockActive,
    toggleKeepAwake,
  } = useWakeLock(Boolean(audioUrl));

  // Resume Web Audio & resync exact lyric timestamp immediately when returning from background/lock screen
  useEffect(() => {
    const syncFromBackground = () => {
      if (document.visibilityState !== 'visible') return;
      const audio = audioRef.current;
      if (!audio) return;

      if (Number.isFinite(audio.currentTime)) {
        setCurrentTime(audio.currentTime);
      }
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      const playing = !audio.paused && !audio.ended;
      setIsPlaying(playing);
      if (playing) {
        void ensureAudioGraph();
      }
    };

    document.addEventListener('visibilitychange', syncFromBackground);
    window.addEventListener('focus', syncFromBackground);
    return () => {
      document.removeEventListener('visibilitychange', syncFromBackground);
      window.removeEventListener('focus', syncFromBackground);
    };
  }, [ensureAudioGraph]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  const refreshLibrary = useCallback(async () => {
    try {
      const tracks = await getAllLibraryTracks();
      setLibraryTracks(tracks);
    } catch {
      // IndexedDB unavailable in restricted mode
    }
  }, []);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  useEffect(() => {
    try {
      localStorage.setItem('cadence_autoplay_next', String(autoPlayNext));
    } catch {
      // Ignore storage write errors
    }
  }, [autoPlayNext]);

  // Clean up object URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  // Sync audio element volume & mute state
  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = isMuted ? 0 : volume;
  }, [volume, isMuted]);

  // High-precision currentTime sync via rAF while playing for snappy lyric transitions
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const syncTime = () => {
      if (audioRef.current && Number.isFinite(audioRef.current.currentTime)) {
        setCurrentTime(audioRef.current.currentTime);
      }
      rafId = requestAnimationFrame(syncTime);
    };
    rafId = requestAnimationFrame(syncTime);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Auto-hide controls after 2.8s of inactivity during playback
  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
    }
    if (isPlaying && !isStudioOpen && !isLibraryOpen && audioUrl) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2800);
    }
  }, [isPlaying, isStudioOpen, isLibraryOpen, audioUrl]);

  useEffect(() => {
    wakeControls();
    return () => {
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, [wakeControls]);

  useEffect(() => {
    const handleActivity = () => wakeControls();
    window.addEventListener('mousemove', handleActivity, { passive: true });
    window.addEventListener('touchstart', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('keydown', handleActivity);
    };
  }, [wakeControls]);

  // Fullscreen change listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const loadAudioFromUrl = async (url: string, title: string, autoPlay = true) => {
    if (objectUrlRef.current && objectUrlRef.current !== url) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    objectUrlRef.current = url;
    setAudioUrl(url);
    setTrackTitle(title);
    setCurrentTime(0);

    const audio = audioRef.current;
    if (!audio) return;
    audio.src = url;
    audio.load();

    if (autoPlay) {
      try {
        await ensureAudioGraph();
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleAudioFileSelected = async (file: File) => {
    currentAudioBlobRef.current = file;
    setActiveLibraryId(null);
    const url = URL.createObjectURL(file);
    await loadAudioFromUrl(url, file.name, true);
  };

  const handleLoadSampleTrack = async () => {
    if (isLoadingSample) return;
    setIsLoadingSample(true);
    try {
      const sampleUrl = await generateSampleAudioUrl();
      const sampleBlob = await fetch(sampleUrl).then((res) => res.blob());
      currentAudioBlobRef.current = sampleBlob;
      setActiveLibraryId(null);
      const parsed = parseLrc(SAMPLE_LRC_LYRICS);
      setRawLrcText(SAMPLE_LRC_LYRICS);
      setLyrics(parsed);
      setOffsetSeconds(0);
      await loadAudioFromUrl(sampleUrl, SAMPLE_TRACK_TITLE, true);
      setIsStudioOpen(false);
    } finally {
      setIsLoadingSample(false);
    }
  };

  const handleSaveToLibrary = async (overrideRawLrc?: string) => {
    if (!audioUrl || isSavingToLibrary) return;
    setIsSavingToLibrary(true);
    try {
      const blob: Blob =
        currentAudioBlobRef.current ??
        (await fetch(audioUrl).then((res) => res.blob()));
      currentAudioBlobRef.current = blob;

      const now = Date.now();
      const existing = activeLibraryId
        ? libraryTracks.find((t) => t.id === activeLibraryId)
        : undefined;

      const recordId =
        existing?.id ??
        `track-${now}-${Math.random().toString(36).slice(2, 8)}`;

      const lrcToSave = typeof overrideRawLrc === 'string' ? overrideRawLrc : rawLrcText;
      const trackDuration =
        duration > 0 ? duration : audioRef.current?.duration || existing?.duration || 0;

      const record: SavedTrackRecord = {
        id: recordId,
        title: trackTitle,
        audioBlob: blob,
        audioMimeType: blob.type || existing?.audioMimeType || 'audio/mpeg',
        duration: trackDuration,
        rawLrc: lrcToSave,
        offsetSeconds,
        preferredPreset: preset,
        addedAt: existing?.addedAt ?? now,
        updatedAt: now,
      };

      await saveLibraryTrack(record);
      setActiveLibraryId(record.id);
      await refreshLibrary();
      showToast(existing ? 'Updated Saved Track' : 'Saved to Library');
    } finally {
      setIsSavingToLibrary(false);
    }
  };

  const handlePlayLibraryTrack = async (track: SavedTrackRecord) => {
    if (track.id === activeLibraryId && audioUrl) {
      await handleTogglePlay();
      return;
    }

    currentAudioBlobRef.current = track.audioBlob;
    setActiveLibraryId(track.id);
    setRawLrcText(track.rawLrc);
    setLyrics(track.rawLrc ? parseLrc(track.rawLrc) : []);
    setOffsetSeconds(track.offsetSeconds ?? 0);
    setPreset(normalizePreset(track.preferredPreset));

    const url = URL.createObjectURL(track.audioBlob);
    await loadAudioFromUrl(url, track.title, true);
  };

  const handleDeleteLibraryTrack = async (id: string) => {
    await deleteLibraryTrack(id);
    if (activeLibraryId === id) {
      setActiveLibraryId(null);
    }
    await refreshLibrary();
    showToast('Removed from Library');
  };

  const handleExportLibraryBackup = async () => {
    const jsonString = await exportLibraryBackup();
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `cadence-library-backup-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Library backup exported');
  };

  const handleImportLibraryBackup = async (file: File) => {
    try {
      const text = await file.text();
      const count = await importLibraryBackup(text);
      await refreshLibrary();
      showToast(`Imported ${count} ${count === 1 ? 'track' : 'tracks'}`);
    } catch {
      showToast('Could not import backup file');
    }
  };

  const handlePlayAudio = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    try {
      await ensureAudioGraph();
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, [audioUrl, ensureAudioGraph]);

  const handlePauseAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setIsPlaying(false);
  }, []);

  const handleTogglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;

    if (audio.paused) {
      await handlePlayAudio();
    } else {
      handlePauseAudio();
    }
  }, [audioUrl, handlePlayAudio, handlePauseAudio]);

  const handleSeek = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(time)) return;
    const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : time;
    const clamped = Math.max(0, Math.min(time, maxDur));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const handleNextTrack = useCallback(() => {
    if (libraryTracks.length === 0) return;
    const currentIdx = libraryTracks.findIndex((t) => t.id === activeLibraryId);
    const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % libraryTracks.length : 0;
    const nextTrack = libraryTracks[nextIdx];
    if (nextTrack) {
      void handlePlayLibraryTrack(nextTrack);
    }
  }, [libraryTracks, activeLibraryId]);

  const handlePreviousTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      handleSeek(0);
      return;
    }
    if (libraryTracks.length === 0) {
      handleSeek(0);
      return;
    }
    const currentIdx = libraryTracks.findIndex((t) => t.id === activeLibraryId);
    const prevIdx =
      currentIdx >= 0
        ? (currentIdx - 1 + libraryTracks.length) % libraryTracks.length
        : 0;
    const prevTrack = libraryTracks[prevIdx];
    if (prevTrack) {
      void handlePlayLibraryTrack(prevTrack);
    }
  }, [libraryTracks, activeLibraryId, handleSeek]);

  const handleToggleKeepAwake = useCallback(async () => {
    if (!isWakeLockSupported) {
      showToast('Screen Wake Lock unsupported in this browser');
      return;
    }
    const enabled = await toggleKeepAwake();
    showToast(enabled ? 'Screen Wake Lock active' : 'Screen Wake Lock off');
  }, [isWakeLockSupported, toggleKeepAwake, showToast]);

  useMediaSession({
    hasAudio: Boolean(audioUrl),
    trackTitle,
    preset,
    isPlaying,
    currentTime,
    duration,
    onPlay: () => void handlePlayAudio(),
    onPause: handlePauseAudio,
    onSeek: handleSeek,
    onPreviousTrack: handlePreviousTrack,
    onNextTrack: handleNextTrack,
  });

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by iframe permissions; ignore gracefully
    }
  };

  // Global Spacebar Play/Pause when studio modal is closed
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isStudioOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'BUTTON'
      ) {
        return;
      }
      if (e.code === 'Space' && audioUrl) {
        e.preventDefault();
        void handleTogglePlay();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isStudioOpen, audioUrl, handleTogglePlay]);

  // Global Drag & Drop for audio (.mp3, .wav, .ogg) and .lrc files
  const handleGlobalDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsGlobalDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.lrc') || lower.endsWith('.txt')) {
        const text = await file.text();
        const parsed = parseLrc(text);
        setRawLrcText(text);
        setLyrics(parsed);
      } else if (
        file.type.startsWith('audio/') ||
        lower.endsWith('.mp3') ||
        lower.endsWith('.wav') ||
        lower.endsWith('.ogg') ||
        lower.endsWith('.m4a') ||
        lower.endsWith('.flac')
      ) {
        await handleAudioFileSelected(file);
      }
    }
  };

  const hasAudio = Boolean(audioUrl);
  const showChrome = !hasAudio || controlsVisible || isStudioOpen || isLibraryOpen;

  const handleAudioEnded = () => {
    setIsPlaying(false);
    if (autoPlayNext && libraryTracks.length > 0) {
      const currentIdx = libraryTracks.findIndex((t) => t.id === activeLibraryId);
      const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % libraryTracks.length : 0;
      const nextTrack = libraryTracks[nextIdx];
      if (nextTrack) {
        void handlePlayLibraryTrack(nextTrack);
      }
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsGlobalDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsGlobalDragging(false);
        }
      }}
      onDrop={(e) => void handleGlobalDrop(e)}
      className={`relative h-screen w-screen overflow-hidden bg-[#050507] text-zinc-100 select-none ${
        !showChrome ? 'cursor-none' : 'cursor-default'
      }`}
    >
      {/* Hidden HTML5 Audio Element */}
      <audio
        ref={audioRef}
        playsInline
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          setDuration(Number.isFinite(d) && d > 0 ? d : 0);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          setDuration(Number.isFinite(d) && d > 0 ? d : 0);
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          if (Number.isFinite(t)) setCurrentTime(t);
        }}
        onEnded={handleAudioEnded}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      {/* Full-Screen Audio-Reactive Canvas */}
      <VisualizerCanvas
        preset={preset}
        animationStyle={animationStyle}
        metricsRef={metricsRef}
        wordAnchorsRef={wordAnchorsRef}
        isPlaying={isPlaying}
      />

      {/* Auto-Hiding Studio Top Bar (Clean Mobile Row + Desktop 3-Zone Layout) */}
      <header
        className={`fixed inset-x-0 top-0 z-30 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-3 sm:px-6 sm:py-4 md:px-8 transition-all duration-300 ease-out pointer-events-none ${
          showChrome ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4'
        }`}
      >
        {/* Zone 1: Single-line Brand Wordmark */}
        <span className="order-1 font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 pointer-events-auto">
          Cadence
        </span>

        {/* Zone 3 (Order 2 on mobile so it sits cleanly on row 1 right; Order 3 on lg+): Library & Studio Actions */}
        <div className="order-2 lg:order-3 pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsLibraryOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl border border-white/15 bg-zinc-950/75 backdrop-blur-xl text-xs font-medium text-white hover:bg-white/12 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Library className="h-3.5 w-3.5" />
            <span>
              Library{libraryTracks.length > 0 ? ` (${libraryTracks.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsStudioOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl border border-white/15 bg-zinc-950/75 backdrop-blur-xl text-xs font-medium text-white hover:bg-white/12 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="sm:hidden">Studio</span>
            <span className="hidden sm:inline">Audio &amp; Lyrics</span>
          </button>
        </div>

        {/* Zone 2 (Full-width compact strip on mobile/tablet; centered on lg+): Animation Style & Theme Preset */}
        <div className="order-3 lg:order-2 w-full lg:w-auto pointer-events-auto flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 min-w-0">
          <div className="w-full sm:w-auto max-w-full overflow-x-auto scrollbar-none touch-pan-x mobile-edge-fade">
            <div
              role="group"
              aria-label="Animation Style"
              className="mx-auto w-max flex items-center gap-0.5 p-1 rounded-xl border border-white/12 bg-zinc-950/75 backdrop-blur-xl"
            >
              {ANIMATION_STYLES.map((styleOpt) => {
                const active = animationStyle === styleOpt.id;
                return (
                  <button
                    key={styleOpt.id}
                    type="button"
                    onClick={() => setAnimationStyle(styleOpt.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-zinc-950 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span className="sm:hidden">{styleOpt.shortLabel}</span>
                    <span className="hidden sm:inline">{styleOpt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="w-full sm:w-auto max-w-full overflow-x-auto scrollbar-none touch-pan-x mobile-edge-fade">
            <div
              role="group"
              aria-label="Theme Preset"
              className="mx-auto w-max flex items-center gap-0.5 p-1 rounded-xl border border-white/12 bg-zinc-950/75 backdrop-blur-xl"
            >
              {PRESET_LIST.map((presetKey) => {
                const config = VISUAL_PRESETS[presetKey];
                const active = preset === presetKey;
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => setPreset(presetKey)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-zinc-950 shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span className="sm:hidden">{config.shortLabel}</span>
                    <span className="hidden sm:inline">{config.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      {/* Initial Empty Dropzone Stage */}
      {!hasAudio && (
        <main className="relative z-10 flex h-full w-full items-center justify-center px-6">
          <div className="w-full max-w-xl rounded-2xl border border-white/12 bg-zinc-950/72 backdrop-blur-2xl p-8 md:p-10 text-center shadow-2xl">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.06] text-white">
              <FileAudio className="h-6 w-6" />
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance mb-2.5">
              Audio-Reactive Lyric Visualizer
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed max-w-md mx-auto mb-7">
              Drop an audio track (.mp3, .wav, .ogg) and .lrc file anywhere, or sync plain lyrics live with your spacebar.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg,audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleAudioFileSelected(file);
              }}
            />

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-sm font-semibold hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                <span>Choose Audio File</span>
              </button>

              <button
                type="button"
                onClick={() => setIsStudioOpen(true)}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-white/15 bg-white/[0.05] text-sm font-medium text-zinc-100 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>Lyrics &amp; Tap-to-Sync</span>
              </button>
            </div>

            <div className="mt-6 pt-5 border-t border-white/10 flex items-center justify-center">
              <button
                type="button"
                onClick={() => void handleLoadSampleTrack()}
                disabled={isLoadingSample}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {isLoadingSample
                    ? 'Synthesizing sample track...'
                    : 'Or play synthesized sample track with synced lyrics'}
                </span>
              </button>
            </div>
          </div>
        </main>
      )}

      {/* Centered Word-by-Word Kinetic Lyrics Stage */}
      <KineticLyrics
        lyrics={lyrics}
        currentTime={currentTime}
        duration={duration}
        offsetSeconds={offsetSeconds}
        preset={preset}
        animationStyle={animationStyle}
        metricsRef={metricsRef}
        wordAnchorsRef={wordAnchorsRef}
        onSeekToLine={handleSeek}
        onOpenStudio={() => setIsStudioOpen(true)}
        hasAudio={hasAudio}
      />

      {/* Auto-Hiding Bottom Player Bar */}
      {hasAudio && (
        <PlayerBar
          visible={showChrome}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          volume={volume}
          isMuted={isMuted}
          offsetSeconds={offsetSeconds}
          isFullscreen={isFullscreen}
          trackTitle={trackTitle}
          preset={preset}
          isSaved={Boolean(activeLibraryId)}
          isSaving={isSavingToLibrary}
          isWakeLockSupported={isWakeLockSupported}
          keepAwakeEnabled={keepAwakeEnabled}
          isWakeLockActive={isWakeLockActive}
          onTogglePlay={() => void handleTogglePlay()}
          onSeek={handleSeek}
          onVolumeChange={(vol) => {
            setVolume(vol);
            if (vol > 0 && isMuted) setIsMuted(false);
          }}
          onToggleMute={() => setIsMuted((m) => !m)}
          onOffsetChange={setOffsetSeconds}
          onToggleFullscreen={() => void handleToggleFullscreen()}
          onOpenStudio={() => setIsStudioOpen(true)}
          onSaveToLibrary={() => void handleSaveToLibrary()}
          onToggleKeepAwake={() => void handleToggleKeepAwake()}
        />
      )}

      {/* Audio & Lyrics Input + Tap-to-Sync Studio Modal */}
      <InputStudioModal
        isOpen={isStudioOpen}
        onClose={() => setIsStudioOpen(false)}
        trackTitle={trackTitle}
        hasAudio={hasAudio}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        rawLrcText={rawLrcText}
        isSaved={Boolean(activeLibraryId)}
        isSaving={isSavingToLibrary}
        onAudioFileSelected={(file) => void handleAudioFileSelected(file)}
        onLoadSampleTrack={handleLoadSampleTrack}
        onApplyLrc={(raw, parsed) => {
          setRawLrcText(raw);
          setLyrics(parsed);
        }}
        onTogglePlay={() => void handleTogglePlay()}
        onSeek={handleSeek}
        onSaveToLibrary={handleSaveToLibrary}
      />

      {/* Saved Library Slide-Over Drawer */}
      <LibraryDrawer
        isOpen={isLibraryOpen}
        onClose={() => setIsLibraryOpen(false)}
        tracks={libraryTracks}
        activeLibraryId={activeLibraryId}
        isPlaying={isPlaying}
        autoPlayNext={autoPlayNext}
        onToggleAutoPlayNext={setAutoPlayNext}
        onPlayTrack={(track) => void handlePlayLibraryTrack(track)}
        onDeleteTrack={(id) => void handleDeleteLibraryTrack(id)}
        onExportBackup={handleExportLibraryBackup}
        onImportBackup={handleImportLibraryBackup}
      />

      {/* Subtle Toast Confirmation */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-36 sm:top-20 right-3 sm:right-8 z-50 flex items-center gap-2 rounded-xl border border-white/15 bg-zinc-950/90 px-4 py-2.5 text-xs font-medium text-white shadow-2xl backdrop-blur-xl pointer-events-none"
        >
          <Check className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Global Drag & Drop Overlay */}
      {isGlobalDragging && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md pointer-events-none">
          <div className="rounded-2xl border-2 border-dashed border-cyan-400 bg-cyan-500/10 px-10 py-8 text-center">
            <Upload className="h-8 w-8 text-cyan-300 mx-auto mb-3" />
            <p className="font-display text-xl font-semibold text-white">
              Drop audio or .lrc file to load
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Supports .mp3, .wav, .ogg and .lrc lyric files
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
