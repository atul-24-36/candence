export type VisualPreset = 'monochrome-silk' | 'cyberpunk' | 'warm-gold';

export type AnimationStyle =
  | 'wave-cascade'
  | 'depth-zoom'
  | 'bass-punch'
  | 'constellation-weave';

export interface PresetConfig {
  id: VisualPreset;
  label: string;
  shortLabel: string;
  description: string;
  accentHex: string;
  secondaryHex: string;
  bgHex: string;
}

export const VISUAL_PRESETS: Record<VisualPreset, PresetConfig> = {
  'monochrome-silk': {
    id: 'monochrome-silk',
    label: 'Monochrome Silk',
    shortLabel: 'Silk',
    description: 'Deep obsidian black, silver silk threads, and crisp white musical notes',
    accentHex: '#f4f4f5',
    secondaryHex: '#94a3b8',
    bgHex: '#050507',
  },
  cyberpunk: {
    id: 'cyberpunk',
    label: 'Neon Cyberpunk',
    shortLabel: 'Cyberpunk',
    description: 'Electric cyan & magenta silk ribbons with high-contrast neon glow',
    accentHex: '#22d3ee',
    secondaryHex: '#f43f5e',
    bgHex: '#050507',
  },
  'warm-gold': {
    id: 'warm-gold',
    label: 'Warm Gold',
    shortLabel: 'Warm Gold',
    description: 'Obsidian stage with molten amber & champagne silk waves',
    accentHex: '#fbbf24',
    secondaryHex: '#ea580c',
    bgHex: '#050507',
  },
};

export interface AnimationStyleConfig {
  id: AnimationStyle;
  label: string;
  shortLabel: string;
}

export const ANIMATION_STYLES: AnimationStyleConfig[] = [
  { id: 'wave-cascade', label: 'Wave Cascade', shortLabel: 'Wave' },
  { id: 'depth-zoom', label: '3D Depth Zoom', shortLabel: '3D Zoom' },
  { id: 'bass-punch', label: 'Bass Shatter / Punch', shortLabel: 'Bass Punch' },
  { id: 'constellation-weave', label: 'Constellation Weave', shortLabel: 'Constellation' },
];

export function normalizePreset(value: string | undefined): VisualPreset {
  if (value === 'cyberpunk') return 'cyberpunk';
  if (value === 'warm-gold' || value === 'vinyl') return 'warm-gold';
  return 'monochrome-silk';
}

export interface LyricLine {
  id: string;
  time: number; // in seconds
  text: string;
}

export interface WordAnchor {
  x: number;
  y: number;
  progress: number; // 0..1 activation progress of this word
}

export interface WordAnchorsSnapshot {
  activeLineId: string | null;
  activatedAt: number;
  activeCenter: { x: number; y: number } | null;
  activeWords: WordAnchor[];
}

export interface AudioMetrics {
  bass: number; // 0..1 normalized (20 - 150 Hz)
  lowBass: number; // 0..1 normalized (20 - 120 Hz)
  mids: number; // 0..1 normalized (150 - 4000 Hz)
  treble: number; // 0..1 normalized (4000 - 20000 Hz)
  volume: number; // 0..1 overall energy
  beatImpulse: number; // 0..1 decaying impulse on bass hits
  dropImpulse: number; // 0..1 decaying impulse on heavy bass drops (20 - 120 Hz)
  isBeat: boolean;
  isHeavyDrop: boolean;
  isTrebleSpike: boolean;
  spectrum: Uint8Array;
}

export type InputTab = 'lrc' | 'tap-sync';
