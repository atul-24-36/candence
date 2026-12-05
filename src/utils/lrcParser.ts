import { LyricLine } from '../types/visualizer';

const TIME_TAG_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

/**
 * Formats seconds into standard LRC timestamp [mm:ss.xx]
 */
export function formatLrcTimestamp(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const hundredths = Math.floor((clamped - Math.floor(clamped)) * 100);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  const xx = String(hundredths).padStart(2, '0');
  return `[${mm}:${ss}.${xx}]`;
}

/**
 * Formats seconds into mm:ss display string for the player bar
 */
export function formatPlayerTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses LRC formatted text into sorted LyricLine[]
 * Supports multiple timestamp tags per line (e.g. [00:12.00][01:24.00] Chorus line)
 * and ignores metadata tags like [ar:Artist], [ti:Title], [offset:0].
 */
export function parseLrc(rawText: string): LyricLine[] {
  const lines = rawText.split(/\r?\n/);
  const parsed: LyricLine[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine) continue;

    TIME_TAG_REGEX.lastIndex = 0;
    const matches = Array.from(rawLine.matchAll(TIME_TAG_REGEX));
    if (matches.length === 0) continue;

    // Strip all timestamp tags to get the lyric text
    const lyricText = rawLine.replace(TIME_TAG_REGEX, '').trim();

    for (const match of matches) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const fracRaw = match[3] || '0';
      // 2 digits -> hundredths, 3 digits -> thousandths, 1 digit -> tenths
      const fracSeconds =
        fracRaw.length === 3
          ? parseInt(fracRaw, 10) / 1000
          : fracRaw.length === 2
            ? parseInt(fracRaw, 10) / 100
            : parseInt(fracRaw, 10) / 10;

      const totalSeconds = minutes * 60 + seconds + fracSeconds;
      parsed.push({
        id: `lyric-${i}-${totalSeconds.toFixed(3)}-${parsed.length}`,
        time: totalSeconds,
        text: lyricText || '• • •',
      });
    }
  }

  return parsed.sort((a, b) => a.time - b.time);
}

/**
 * Serializes LyricLine[] into standard .lrc string
 */
export function exportToLrc(lyrics: LyricLine[], title?: string): string {
  const header = title ? `[ti:${title}]\n[by:Cadence Lyric Studio]\n\n` : '';
  const body = lyrics
    .slice()
    .sort((a, b) => a.time - b.time)
    .map((line) => `${formatLrcTimestamp(line.time)} ${line.text}`)
    .join('\n');
  return `${header}${body}\n`;
}

/**
 * Splits plain lyrics text into clean non-empty lines for Tap-to-Sync mode,
 * stripping any accidental LRC timestamps if the user pasted an LRC file.
 */
export function splitPlainLyrics(rawText: string): string[] {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.replace(TIME_TAG_REGEX, '').trim())
    .filter((line) => line.length > 0 && !/^\[(ar|ti|al|by|offset|length):/i.test(line));
}

/**
 * Finds the active lyric index for the given adjusted playback time.
 * Uses binary search for O(log n) lookup.
 */
export function findActiveLyricIndex(lyrics: LyricLine[], effectiveTime: number): number {
  if (lyrics.length === 0) return -1;
  if (effectiveTime < lyrics[0].time) return -1;

  let low = 0;
  let high = lyrics.length - 1;
  let result = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lyrics[mid].time <= effectiveTime) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}
