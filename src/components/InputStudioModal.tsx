import { useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  FileAudio,
  FileText,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { InputTab, LyricLine } from '../types/visualizer';
import {
  exportToLrc,
  formatLrcTimestamp,
  formatPlayerTime,
  parseLrc,
  splitPlainLyrics,
} from '../utils/lrcParser';

interface InputStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  trackTitle: string;
  hasAudio: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  rawLrcText: string;
  isSaved: boolean;
  isSaving: boolean;
  onAudioFileSelected: (file: File) => void;
  onLoadSampleTrack: () => Promise<void>;
  onApplyLrc: (rawLrc: string, parsed: LyricLine[]) => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onSaveToLibrary: (overrideRawLrc?: string) => Promise<void>;
}

export function InputStudioModal({
  isOpen,
  onClose,
  trackTitle,
  hasAudio,
  isPlaying,
  currentTime,
  duration,
  rawLrcText,
  isSaved,
  isSaving,
  onAudioFileSelected,
  onLoadSampleTrack,
  onApplyLrc,
  onTogglePlay,
  onSeek,
  onSaveToLibrary,
}: InputStudioModalProps) {
  const [activeTab, setActiveTab] = useState<InputTab>('lrc');
  const [lrcDraft, setLrcDraft] = useState(rawLrcText);
  const [isDraggingAudio, setIsDraggingAudio] = useState(false);

  // Tap-to-Sync state
  const [plainLyricsDraft, setPlainLyricsDraft] = useState('');
  const [syncQueue, setSyncQueue] = useState<string[]>([]);
  const [stampedLines, setStampedLines] = useState<LyricLine[]>([]);
  const [isSyncSessionActive, setIsSyncSessionActive] = useState(false);
  const [copiedLrc, setCopiedLrc] = useState(false);

  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const lrcInputRef = useRef<HTMLInputElement | null>(null);

  // Keep draft synced when external sample/file loads
  useEffect(() => {
    setLrcDraft(rawLrcText);
    if (!plainLyricsDraft && rawLrcText) {
      setPlainLyricsDraft(splitPlainLyrics(rawLrcText).join('\n'));
    }
  }, [rawLrcText]);

  const parsedPreview = parseLrc(lrcDraft);

  const handleAudioInput = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    onAudioFileSelected(file);
  };

  const handleLrcFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const text = await file.text();
    setLrcDraft(text);
    const parsed = parseLrc(text);
    if (parsed.length > 0) {
      onApplyLrc(text, parsed);
    }
  };

  const handleApplyLrcDraft = () => {
    const parsed = parseLrc(lrcDraft);
    onApplyLrc(lrcDraft, parsed);
    if (hasAudio) {
      onClose();
    }
  };

  // Start Tap-to-Sync session from plain text
  const startSyncSession = () => {
    const lines = splitPlainLyrics(plainLyricsDraft);
    if (lines.length === 0) return;
    setSyncQueue(lines);
    setStampedLines([]);
    setIsSyncSessionActive(true);
    onSeek(0);
    if (!isPlaying && hasAudio) {
      onTogglePlay();
    }
  };

  const stampCurrentLine = () => {
    if (!isSyncSessionActive) return;
    const nextIdx = stampedLines.length;
    if (nextIdx >= syncQueue.length) return;

    const newEntry: LyricLine = {
      id: `sync-${nextIdx}-${currentTime.toFixed(3)}`,
      time: currentTime,
      text: syncQueue[nextIdx],
    };
    setStampedLines((prev) => [...prev, newEntry]);
  };

  const undoLastStamp = () => {
    if (stampedLines.length === 0) return;
    const last = stampedLines[stampedLines.length - 1];
    setStampedLines((prev) => prev.slice(0, -1));
    if (hasAudio) {
      onSeek(Math.max(0, last.time - 1.5));
    }
  };

  // Listen for Spacebar in Tap-to-Sync mode when session is active
  useEffect(() => {
    if (!isOpen || activeTab !== 'tap-sync' || !isSyncSessionActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        stampCurrentLine();
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [isOpen, activeTab, isSyncSessionActive, stampedLines.length, syncQueue, currentTime]);

  const generatedLrcString = exportToLrc(
    stampedLines,
    trackTitle !== 'No Track Loaded' ? trackTitle.replace(/\.[^/.]+$/, '') : undefined
  );

  const handleExportLrcFile = () => {
    if (stampedLines.length === 0) return;
    const blob = new Blob([generatedLrcString], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const baseName = trackTitle
      ? trackTitle.replace(/\.[^/.]+$/, '').replace(/[^\w\s-]/g, '')
      : 'lyrics';
    a.href = url;
    a.download = `${baseName || 'lyrics'}.lrc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyLrc = async () => {
    if (stampedLines.length === 0) return;
    await navigator.clipboard.writeText(generatedLrcString);
    setCopiedLrc(true);
    setTimeout(() => setCopiedLrc(false), 1800);
  };

  const handleApplySyncedLyrics = () => {
    if (stampedLines.length === 0) return;
    setLrcDraft(generatedLrcString);
    onApplyLrc(generatedLrcString, stampedLines);
    onSeek(0);
    onClose();
  };

  if (!isOpen) return null;

  const isSyncComplete =
    isSyncSessionActive && stampedLines.length >= syncQueue.length && syncQueue.length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Audio and Lyrics Studio"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 md:p-6 bg-black/75 backdrop-blur-md"
    >
      <div className="relative flex flex-col w-full max-w-4xl max-h-[90vh] rounded-2xl border border-white/12 bg-[#0c0d12] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Audio &amp; Lyrics Studio
            </h2>
            <p className="text-xs text-zinc-400">
              Load local audio, paste timestamped LRC, or record timestamps live with Spacebar
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto studio-scroll p-6 space-y-6">
          {/* Audio Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingAudio(true);
            }}
            onDragLeave={() => setIsDraggingAudio(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingAudio(false);
              handleAudioInput(e.dataTransfer.files);
            }}
            className={`rounded-xl border border-dashed p-5 transition-colors ${
              isDraggingAudio
                ? 'border-cyan-400 bg-cyan-500/10'
                : 'border-white/15 bg-white/[0.02] hover:border-white/25'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] border border-white/10 text-zinc-200">
                  <FileAudio className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {hasAudio ? trackTitle : 'Drop local audio file here'}
                  </p>
                  <p className="text-xs text-zinc-400">
                    Supports .mp3, .wav, .ogg {hasAudio ? `· ${formatPlayerTime(duration)}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <input
                  ref={audioInputRef}
                  type="file"
                  accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg,audio/*"
                  className="hidden"
                  onChange={(e) => handleAudioInput(e.target.files)}
                />
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{hasAudio ? 'Replace Audio' : 'Upload Audio'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void onLoadSampleTrack()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-white/[0.05] text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Load Sample</span>
                </button>

                {hasAudio && (
                  <button
                    type="button"
                    onClick={() => {
                      const activeRaw =
                        activeTab === 'lrc'
                          ? lrcDraft
                          : stampedLines.length > 0
                            ? generatedLrcString
                            : rawLrcText;
                      if (activeTab === 'lrc') {
                        onApplyLrc(lrcDraft, parseLrc(lrcDraft));
                      } else if (stampedLines.length > 0) {
                        onApplyLrc(generatedLrcString, stampedLines);
                      }
                      void onSaveToLibrary(activeRaw);
                    }}
                    disabled={isSaving}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                      isSaved
                        ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                        : 'border-white/18 bg-white/10 text-white hover:bg-white/16'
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
                )}
              </div>
            </div>
          </div>

          {/* Segmented Mode Tabs */}
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab('lrc')}
                className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'lrc'
                    ? 'bg-white text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                LRC File / Timestamped Text
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('tap-sync')}
                className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'tap-sync'
                    ? 'bg-white text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Tap-to-Sync Mode
              </button>
            </div>

            {activeTab === 'lrc' && (
              <div className="flex items-center gap-3">
                <input
                  ref={lrcInputRef}
                  type="file"
                  accept=".lrc,.txt,text/plain"
                  className="hidden"
                  onChange={(e) => void handleLrcFileUpload(e.target.files)}
                />
                <button
                  type="button"
                  onClick={() => lrcInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.04] text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Import .lrc File</span>
                </button>
              </div>
            )}
          </div>

          {/* Tab 1: LRC Editor */}
          {activeTab === 'lrc' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Paste timestamped LRC lines (e.g. [00:12.50] Line of lyrics)</span>
                <span className="font-mono-tabular text-zinc-300">
                  {parsedPreview.length} synced {parsedPreview.length === 1 ? 'line' : 'lines'} detected
                </span>
              </div>

              <textarea
                value={lrcDraft}
                onChange={(e) => setLrcDraft(e.target.value)}
                rows={10}
                spellCheck={false}
                placeholder={`[00:08.50] First line of your song\n[00:12.20] Second line follows on the beat\n[00:16.80] Add as many timestamped lines as you need`}
                className="w-full rounded-xl border border-white/12 bg-black/50 p-4 font-mono-tabular text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400/60 focus:outline-none studio-scroll resize-y"
              />

              <div className="flex flex-wrap items-center justify-end gap-2.5">
                {hasAudio && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyLrc(lrcDraft, parsedPreview);
                      void onSaveToLibrary(lrcDraft);
                    }}
                    disabled={isSaving}
                    className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                      isSaved
                        ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                        : 'border-white/15 bg-white/[0.05] text-zinc-100 hover:bg-white/10'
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
                )}

                <button
                  type="button"
                  onClick={handleApplyLrcDraft}
                  disabled={parsedPreview.length === 0}
                  className="px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  Apply Synced Lyrics
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: Tap-to-Sync Mode */}
          {activeTab === 'tap-sync' && (
            <div className="space-y-5">
              {!isSyncSessionActive ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>
                      Paste plain lyrics without timestamps (one line per lyric phrase)
                    </span>
                    <span className="font-mono-tabular text-zinc-300">
                      {splitPlainLyrics(plainLyricsDraft).length} lines ready
                    </span>
                  </div>

                  <textarea
                    value={plainLyricsDraft}
                    onChange={(e) => setPlainLyricsDraft(e.target.value)}
                    rows={10}
                    placeholder={`Paste plain lyrics here...\nLine one of the verse\nLine two right on the snare\nLine three into the chorus`}
                    className="w-full rounded-xl border border-white/12 bg-black/50 p-4 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400/60 focus:outline-none studio-scroll resize-y leading-relaxed"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-zinc-400">
                      {hasAudio
                        ? 'Starting sync will play your track from 0:00. Tap Spacebar as each line begins.'
                        : 'Upload an audio file above first so you can listen while tapping timestamps.'}
                    </p>
                    <button
                      type="button"
                      onClick={startSyncSession}
                      disabled={splitPlainLyrics(plainLyricsDraft).length === 0 || !hasAudio}
                      className="px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Start Tap-to-Sync
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Live Playback & Sync Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={onTogglePlay}
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer"
                      >
                        {isPlaying ? (
                          <Pause className="h-4 w-4 fill-current" />
                        ) : (
                          <Play className="h-4 w-4 fill-current ml-0.5" />
                        )}
                      </button>
                      <div>
                        <p className="font-mono-tabular text-sm font-medium text-white">
                          {formatPlayerTime(currentTime)}{' '}
                          <span className="text-zinc-500">/ {formatPlayerTime(duration)}</span>
                        </p>
                        <p className="text-xs text-zinc-400">
                          Stamped {stampedLines.length} of {syncQueue.length} lines
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={undoLastStamp}
                        disabled={stampedLines.length === 0}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        <span>Undo</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsSyncSessionActive(false)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] text-xs font-medium text-zinc-300 hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Edit Plain Text</span>
                      </button>
                    </div>
                  </div>

                  {/* Active Tap Cue Card */}
                  <div className="rounded-xl border border-white/15 bg-black/50 p-6 text-center space-y-4">
                    {!isSyncComplete ? (
                      <>
                        <p className="text-xs text-zinc-400">
                          Next line to stamp · Press Spacebar on cue
                        </p>
                        <p className="font-display text-2xl md:text-3xl font-bold text-white text-balance">
                          {syncQueue[stampedLines.length]}
                        </p>
                        {syncQueue[stampedLines.length + 1] && (
                          <p className="text-sm text-zinc-500">
                            Up next: {syncQueue[stampedLines.length + 1]}
                          </p>
                        )}
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={stampCurrentLine}
                            className="px-6 py-3 rounded-xl bg-cyan-400 text-zinc-950 text-sm font-bold hover:bg-cyan-300 active:scale-[0.98] transition-all cursor-pointer"
                          >
                            Tap Spacebar or Click to Stamp ({formatLrcTimestamp(currentTime)})
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="py-2 space-y-2">
                        <p className="text-base font-semibold text-emerald-400">
                          All {syncQueue.length} lines synced
                        </p>
                        <p className="text-xs text-zinc-400">
                          Export your .lrc file or apply directly to the full-screen visualizer.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Stamped Lines Preview + Export */}
                  {stampedLines.length > 0 && (
                    <div className="space-y-3">
                      <div className="max-h-44 overflow-y-auto studio-scroll rounded-xl border border-white/10 bg-black/35 p-3 space-y-1.5">
                        {stampedLines.map((line) => (
                          <div
                            key={line.id}
                            className="flex items-baseline gap-3 text-xs font-mono-tabular"
                          >
                            <span className="text-cyan-400 shrink-0">
                              {formatLrcTimestamp(line.time)}
                            </span>
                            <span className="text-zinc-200 font-sans text-sm">
                              {line.text}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyLrc()}
                          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/12 bg-white/[0.04] text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          {copiedLrc ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedLrc ? 'Copied LRC' : 'Copy .lrc'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleExportLrcFile}
                          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/12 bg-white/[0.04] text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Export .lrc</span>
                        </button>

                        {hasAudio && (
                          <button
                            type="button"
                            onClick={() => {
                              setLrcDraft(generatedLrcString);
                              onApplyLrc(generatedLrcString, stampedLines);
                              void onSaveToLibrary(generatedLrcString);
                            }}
                            disabled={isSaving}
                            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                              isSaved
                                ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                                : 'border-white/15 bg-white/[0.06] text-white hover:bg-white/12'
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
                        )}

                        <button
                          type="button"
                          onClick={handleApplySyncedLyrics}
                          className="px-4 py-2 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors cursor-pointer"
                        >
                          Apply &amp; Visualize
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
