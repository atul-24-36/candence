import { useMemo, useRef, useState } from 'react';
import {
  Download,
  Library,
  Pause,
  Play,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { normalizePreset, VISUAL_PRESETS } from '../types/visualizer';
import { SavedTrackRecord } from '../utils/libraryDb';
import { formatPlayerTime, parseLrc } from '../utils/lrcParser';

interface LibraryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  tracks: SavedTrackRecord[];
  activeLibraryId: string | null;
  isPlaying: boolean;
  autoPlayNext: boolean;
  onToggleAutoPlayNext: (enabled: boolean) => void;
  onPlayTrack: (track: SavedTrackRecord) => void;
  onDeleteTrack: (id: string) => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: (file: File) => Promise<void>;
}

function formatShortDate(timestampMs: number): string {
  return new Date(timestampMs).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function LibraryDrawer({
  isOpen,
  onClose,
  tracks,
  activeLibraryId,
  isPlaying,
  autoPlayNext,
  onToggleAutoPlayNext,
  onPlayTrack,
  onDeleteTrack,
  onExportBackup,
  onImportBackup,
}: LibraryDrawerProps) {
  const [query, setQuery] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.rawLrc.toLowerCase().includes(q)
    );
  }, [tracks, query]);

  if (!isOpen) return null;

  const handleExportClick = async () => {
    if (isExporting || tracks.length === 0) return;
    setIsExporting(true);
    try {
      await onExportBackup();
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsImporting(true);
    try {
      await onImportBackup(files[0]);
    } finally {
      setIsImporting(false);
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Saved Library"
      className="fixed inset-0 z-40 flex justify-end bg-black/65 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="relative flex flex-col h-full w-full max-w-md border-l border-white/12 bg-[#0a0b10]/95 backdrop-blur-2xl shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <Library className="h-4 w-4 text-zinc-300 shrink-0" />
            <h2 className="font-display text-base font-semibold text-white truncate">
              Saved Library
            </h2>
            <span className="font-mono-tabular text-xs text-zinc-500">
              · {tracks.length}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close library drawer"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search + Auto-Play Next Control */}
        <div className="px-5 py-3.5 border-b border-white/8 space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search saved songs or lyrics..."
              className="w-full rounded-xl border border-white/12 bg-black/45 pl-9 pr-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
            />
          </div>

          <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
            <span className="text-xs text-zinc-300">
              Auto-play next saved song
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoPlayNext}
              onClick={() => onToggleAutoPlayNext(!autoPlayNext)}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                autoPlayNext ? 'bg-cyan-400' : 'bg-white/15'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-zinc-950 transition-transform ${
                  autoPlayNext ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </button>
          </label>
        </div>

        {/* Saved Tracks List */}
        <div className="flex-1 overflow-y-auto studio-scroll px-4 py-3 space-y-2">
          {tracks.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-6 py-12">
              <p className="text-sm font-medium text-zinc-300 mb-1.5">
                No saved songs yet
              </p>
              <p className="text-xs text-zinc-500 leading-relaxed max-w-xs">
                Load an audio track and click Save to Library to keep the audio, LRC lyrics, offset, and visual theme offline.
              </p>
            </div>
          ) : filteredTracks.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-xs text-zinc-400">
                No saved tracks match &ldquo;{query}&rdquo;
              </p>
            </div>
          ) : (
            filteredTracks.map((track) => {
              const isCurrent = track.id === activeLibraryId;
              const lyricCount = track.rawLrc ? parseLrc(track.rawLrc).length : 0;
              const presetLabel =
                VISUAL_PRESETS[normalizePreset(track.preferredPreset)].label;

              return (
                <div
                  key={track.id}
                  className={`group flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                    isCurrent
                      ? 'border-cyan-400/45 bg-cyan-500/[0.08]'
                      : 'border-white/8 bg-white/[0.025] hover:border-white/18 hover:bg-white/[0.05]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer focus:outline-none"
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        isCurrent
                          ? 'bg-white text-zinc-950'
                          : 'bg-white/[0.07] text-zinc-200 group-hover:bg-white group-hover:text-zinc-950'
                      }`}
                    >
                      {isCurrent && isPlaying ? (
                        <Pause className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">
                        {track.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400 mt-0.5">
                        <span className="font-mono-tabular">
                          {formatPlayerTime(track.duration)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(track.addedAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{lyricCount} lines</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[120px]">{presetLabel}</span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteTrack(track.id)}
                    aria-label={`Delete ${track.title}`}
                    title="Delete from Library"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-rose-500/15 hover:text-rose-300 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer: Export / Import Backup */}
        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between gap-2.5 bg-black/30">
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleImportChange(e.target.files)}
          />

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            disabled={isImporting}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/12 bg-white/[0.04] text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{isImporting ? 'Importing...' : 'Import'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportClick()}
            disabled={isExporting || tracks.length === 0}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/12 bg-white/[0.04] text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isExporting ? 'Exporting...' : 'Export Backup (.json)'}</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
