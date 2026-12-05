import {
  BookmarkCheck,
  BookmarkPlus,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VisualPreset } from '../types/visualizer';
import { formatPlayerTime } from '../utils/lrcParser';

interface PlayerBarProps {
  visible: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  offsetSeconds: number;
  isFullscreen: boolean;
  trackTitle: string;
  preset: VisualPreset;
  isSaved: boolean;
  isSaving: boolean;
  isWakeLockSupported: boolean;
  keepAwakeEnabled: boolean;
  isWakeLockActive: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onOffsetChange: (offset: number) => void;
  onToggleFullscreen: () => void;
  onOpenStudio: () => void;
  onSaveToLibrary: () => void;
  onToggleKeepAwake: () => void;
}

export function PlayerBar({
  visible,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  offsetSeconds,
  isFullscreen,
  trackTitle,
  preset,
  isSaved,
  isSaving,
  isWakeLockSupported,
  keepAwakeEnabled,
  isWakeLockActive,
  onTogglePlay,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onOffsetChange,
  onToggleFullscreen,
  onOpenStudio,
  onSaveToLibrary,
  onToggleKeepAwake,
}: PlayerBarProps) {
  const safeDuration =
    Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCurrentTime =
    Number.isFinite(currentTime) && currentTime >= 0
      ? Math.min(currentTime, safeDuration || currentTime)
      : 0;

  const progressPct =
    safeDuration > 0
      ? Math.min(100, (safeCurrentTime / safeDuration) * 100)
      : 0;
  const effectiveVol = isMuted ? 0 : volume;
  const volumePct = Math.round(effectiveVol * 100);

  const accentColor =
    preset === 'cyberpunk'
      ? '#22d3ee'
      : preset === 'warm-gold'
        ? '#fbbf24'
        : '#f4f4f5';

  const adjustOffset = (delta: number) => {
    const next = Math.round((offsetSeconds + delta) * 10) / 10;
    const clamped = Math.max(-2.0, Math.min(2.0, next));
    onOffsetChange(clamped);
  };

  const formattedOffset =
    offsetSeconds > 0
      ? `+${offsetSeconds.toFixed(1)}s`
      : `${offsetSeconds.toFixed(1)}s`;

  const awakeButtonTitle = !isWakeLockSupported
    ? 'Screen Wake Lock is not supported in this browser'
    : keepAwakeEnabled
      ? isWakeLockActive
        ? 'Screen Wake Lock active — click to turn off'
        : 'Keep Screen Awake enabled — click to turn off'
      : 'Keep screen awake while viewing lyrics';

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-30 px-3 pb-3 pt-6 sm:px-6 sm:pb-5 md:px-8 md:pb-6 pointer-events-none transition-all duration-300 ease-out ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
      }`}
    >
      <div
        className={`mx-auto max-w-5xl rounded-2xl border border-white/12 bg-zinc-950/82 backdrop-blur-xl px-3.5 py-3 sm:px-5 sm:py-3.5 md:px-6 shadow-2xl ${
          visible ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {/* Mobile-only Compact Track Header & Save Action */}
        <div className="flex sm:hidden items-center justify-between gap-2.5 mb-2">
          <p className="text-xs font-medium text-zinc-100 truncate min-w-0">
            {trackTitle}
          </p>
          <button
            type="button"
            onClick={onSaveToLibrary}
            disabled={isSaving}
            className={`flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
              isSaved
                ? 'border-cyan-400/35 bg-cyan-500/12 text-cyan-200'
                : 'border-white/12 bg-white/[0.05] text-zinc-200'
            }`}
          >
            {isSaved ? (
              <BookmarkCheck className="h-3 w-3 text-cyan-300" />
            ) : (
              <BookmarkPlus className="h-3 w-3" />
            )}
            <span>{isSaving ? 'Saving...' : isSaved ? 'Update' : 'Save'}</span>
          </button>
        </div>

        {/* Scrubbable Timeline Row */}
        <div className="flex items-center gap-2.5 sm:gap-3 mb-2.5 sm:mb-3">
          <span className="font-mono-tabular text-[11px] sm:text-xs text-zinc-400 w-9 sm:w-10 text-right shrink-0">
            {formatPlayerTime(safeCurrentTime)}
          </span>

          <div className="relative flex-1 flex items-center py-1">
            <input
              type="range"
              aria-label="Seek timeline"
              min={0}
              max={safeDuration}
              step={0.05}
              value={Math.min(safeCurrentTime, safeDuration)}
              onChange={(e) => onSeek(parseFloat(e.target.value))}
              style={{
                background: `linear-gradient(to right, ${accentColor} ${progressPct}%, rgba(255,255,255,0.14) ${progressPct}%)`,
              }}
              className="studio-slider w-full h-1 rounded-full"
            />
          </div>

          <span className="font-mono-tabular text-[11px] sm:text-xs text-zinc-400 w-9 sm:w-10 shrink-0">
            {formatPlayerTime(safeDuration)}
          </span>
        </div>

        {/* Main Controls Row: Mobile stacks cleanly into 2 balanced rows; sm+ uses 1 row */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
          {/* Primary Row (Mobile): Play/Pause + Lyric Offset + Wake Lock */}
          <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-3 min-w-0">
            {/* Play/Pause + Desktop Title & Save */}
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                )}
              </button>

              <div className="hidden sm:flex items-center gap-2.5 min-w-0">
                <p className="text-sm font-medium text-zinc-100 truncate max-w-[140px] lg:max-w-[190px]">
                  {trackTitle}
                </p>
                <button
                  type="button"
                  onClick={onSaveToLibrary}
                  disabled={isSaving}
                  title={
                    isSaved
                      ? 'Update saved track in library'
                      : 'Save track & lyrics to library'
                  }
                  className={`flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                    isSaved
                      ? 'border-cyan-400/35 bg-cyan-500/12 text-cyan-200 hover:bg-cyan-500/20'
                      : 'border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  {isSaved ? (
                    <BookmarkCheck className="h-3.5 w-3.5 text-cyan-300" />
                  ) : (
                    <BookmarkPlus className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {isSaving
                      ? 'Saving...'
                      : isSaved
                        ? 'Update Saved Track'
                        : 'Save to Library'}
                  </span>
                </button>
              </div>
            </div>

            {/* Mobile-center / Desktop-hidden inline Offset + Wake Lock */}
            <div className="flex sm:hidden items-center gap-1.5">
              <div className="flex items-center gap-0.5 rounded-xl border border-white/10 bg-white/[0.04] px-1.5 py-1">
                <button
                  type="button"
                  onClick={() => adjustOffset(-0.1)}
                  disabled={offsetSeconds <= -2.0}
                  aria-label="Delay lyrics by 0.1 seconds"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onOffsetChange(0)}
                  title="Reset lyric offset to 0.0s"
                  className="font-mono-tabular text-[11px] font-medium text-zinc-100 min-w-[44px] text-center py-1 px-1 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {formattedOffset}
                </button>

                <button
                  type="button"
                  onClick={() => adjustOffset(0.1)}
                  disabled={offsetSeconds >= 2.0}
                  aria-label="Advance lyrics by 0.1 seconds"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleKeepAwake}
                aria-label="Keep screen awake"
                aria-pressed={keepAwakeEnabled}
                title={awakeButtonTitle}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                  keepAwakeEnabled
                    ? 'border-amber-300/45 bg-amber-400/15 text-amber-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Sun className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Desktop Center: Lyric Timing Offset Adjuster (-2.0s to +2.0s in 0.1s steps) */}
          <div className="hidden sm:flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-2 py-1">
            <span className="text-xs text-zinc-400 mr-1 hidden lg:inline whitespace-nowrap">
              Lyric Offset
            </span>
            <button
              type="button"
              onClick={() => adjustOffset(-0.1)}
              disabled={offsetSeconds <= -2.0}
              aria-label="Delay lyrics by 0.1 seconds"
              title="Step -0.1s"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onOffsetChange(0)}
              title="Reset lyric offset to 0.0s"
              className="font-mono-tabular text-xs font-medium text-zinc-100 min-w-[50px] text-center py-1 px-1 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
            >
              {formattedOffset}
            </button>

            <button
              type="button"
              onClick={() => adjustOffset(0.1)}
              disabled={offsetSeconds >= 2.0}
              aria-label="Advance lyrics by 0.1 seconds"
              title="Step +0.1s"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>

            {offsetSeconds !== 0 && (
              <button
                type="button"
                onClick={() => onOffsetChange(0)}
                aria-label="Reset offset"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Right / Mobile Bottom Row: Volume + Wake Lock (Desktop) + Lyrics + Fullscreen */}
          <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-2.5 pt-1 border-t border-white/8 sm:border-t-0 sm:pt-0">
            <div className="flex items-center gap-2 flex-1 sm:flex-initial">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>

              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.01}
                value={effectiveVol}
                onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                style={{
                  background: `linear-gradient(to right, #ffffff ${volumePct}%, rgba(255,255,255,0.16) ${volumePct}%)`,
                }}
                className="studio-slider flex-1 max-w-[130px] sm:w-20 md:w-24 h-1 rounded-full"
              />
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Desktop Keep Awake Toggle */}
              <button
                type="button"
                onClick={onToggleKeepAwake}
                aria-label="Keep screen awake"
                aria-pressed={keepAwakeEnabled}
                title={awakeButtonTitle}
                className={`hidden sm:flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  keepAwakeEnabled
                    ? 'border-amber-300/45 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Sun className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onOpenStudio}
                title="Audio & Lyrics Studio"
                aria-label="Open Audio & Lyrics Studio"
                className="flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Lyrics</span>
              </button>

              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
