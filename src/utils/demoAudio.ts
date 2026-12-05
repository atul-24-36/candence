/**
 * Synthesizes a real, multi-layered ambient electronic demo track into a WAV Blob URL
 * using OfflineAudioContext so users can test real-time Web Audio frequency analysis
 * immediately without needing to locate an audio file first.
 */

export const SAMPLE_TRACK_TITLE = 'Midnight Pulse (Synthesized Preview)';

export const SAMPLE_LRC_LYRICS = `[00:00.80] Sub-bass wakes beneath the quiet floor
[00:04.20] Frequencies rise in neon waves once more
[00:07.80] Watch the spectrum breathe with every kick
[00:11.40] Silver sparks ignite and rhythms click
[00:15.20] Hold the silence just before the drop
[00:18.80] Radiant echoes climb and never stop
[00:22.40] Warm harmonics drift into the night
[00:26.00] Every syllable dissolves in light`;

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const length = buffer.length * numChannels * (bitDepth / 8);
  const arrayBuffer = new ArrayBuffer(44 + length);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitDepth / 8), true);
  view.setUint16(32, numChannels * (bitDepth / 8), true);
  view.setUint16(34, bitDepth, true);
  writeString(36, 'data');
  view.setUint32(40, length, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function generateSampleAudioUrl(): Promise<string> {
  const duration = 30;
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(2, sampleRate * duration, sampleRate);

  const master = ctx.createGain();
  master.gain.value = 0.72;
  master.connect(ctx.destination);

  const bpm = 100;
  const beatDur = 60 / bpm; // 0.6s
  const totalBeats = Math.floor(duration / beatDur);

  // Warm chord progression (Am9 -> Fmaj7 -> Cmaj9 -> Em7)
  const chords = [
    [220.0, 261.63, 329.63, 392.0, 493.88],
    [174.61, 220.0, 261.63, 329.63, 392.0],
    [130.81, 196.0, 246.94, 293.66, 329.63],
    [164.81, 196.0, 246.94, 293.66, 392.0],
  ];

  // Pad chords every 8 beats (4.8s)
  for (let bar = 0; bar < Math.ceil(totalBeats / 8); bar++) {
    const start = bar * 8 * beatDur;
    const notes = chords[bar % chords.length];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(500, start);
      filter.frequency.exponentialRampToValueAtTime(1600, start + 2.4);
      filter.frequency.exponentialRampToValueAtTime(480, start + 4.7);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.6);
      gain.gain.setValueAtTime(0.05, start + 3.6);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 4.75);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);

      osc.start(start);
      osc.stop(start + 4.8);
    });
  }

  // Sub-bass + punchy kick on beats, crisp hi-hat on offbeats for full spectrum reactivity
  const noiseBuffer = ctx.createBuffer(1, sampleRate * 0.15, sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseData.length; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }

  for (let beat = 0; beat < totalBeats; beat++) {
    const t = beat * beatDur;
    const barIndex = Math.floor(beat / 8);
    const bassRoots = [55.0, 43.65, 65.41, 41.2]; // A1, F1, C2, E1

    // Kick drum (20-150Hz punch)
    const kickOsc = ctx.createOscillator();
    const kickGain = ctx.createGain();
    kickOsc.type = 'sine';
    kickOsc.frequency.setValueAtTime(135, t);
    kickOsc.frequency.exponentialRampToValueAtTime(38, t + 0.14);

    kickGain.gain.setValueAtTime(0.7, t);
    kickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

    kickOsc.connect(kickGain);
    kickGain.connect(master);
    kickOsc.start(t);
    kickOsc.stop(t + 0.36);

    // Rolling sub bass
    const bassOsc = ctx.createOscillator();
    const bassFilter = ctx.createBiquadFilter();
    const bassGain = ctx.createGain();
    bassOsc.type = 'sawtooth';
    bassOsc.frequency.setValueAtTime(bassRoots[barIndex % bassRoots.length], t);
    bassFilter.type = 'lowpass';
    bassFilter.frequency.setValueAtTime(160, t);

    bassGain.gain.setValueAtTime(0.001, t);
    bassGain.gain.linearRampToValueAtTime(0.28, t + 0.05);
    bassGain.gain.exponentialRampToValueAtTime(0.001, t + beatDur * 0.9);

    bassOsc.connect(bassFilter);
    bassFilter.connect(bassGain);
    bassGain.connect(master);
    bassOsc.start(t);
    bassOsc.stop(t + beatDur);

    // Offbeat crisp hi-hat (Treble 4k-20kHz)
    const hatTime = t + beatDur * 0.5;
    if (hatTime < duration - 0.1) {
      const hatSrc = ctx.createBufferSource();
      hatSrc.buffer = noiseBuffer;
      const hatFilter = ctx.createBiquadFilter();
      hatFilter.type = 'highpass';
      hatFilter.frequency.setValueAtTime(6500, hatTime);
      const hatGain = ctx.createGain();
      hatGain.gain.setValueAtTime(0.14, hatTime);
      hatGain.gain.exponentialRampToValueAtTime(0.001, hatTime + 0.08);

      hatSrc.connect(hatFilter);
      hatFilter.connect(hatGain);
      hatGain.connect(master);
      hatSrc.start(hatTime);
      hatSrc.stop(hatTime + 0.09);
    }

    // Arpeggio shimmer on every 2nd beat (Mids + Treble)
    if (beat % 2 === 1) {
      const notes = chords[barIndex % chords.length];
      const arpFreq = notes[beat % notes.length] * 2;
      const arpOsc = ctx.createOscillator();
      const arpGain = ctx.createGain();
      arpOsc.type = 'sine';
      arpOsc.frequency.setValueAtTime(arpFreq, t);

      arpGain.gain.setValueAtTime(0.001, t);
      arpGain.gain.linearRampToValueAtTime(0.09, t + 0.02);
      arpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);

      arpOsc.connect(arpGain);
      arpGain.connect(master);
      arpOsc.start(t);
      arpOsc.stop(t + 0.46);
    }
  }

  const rendered = await ctx.startRendering();
  const wavBlob = audioBufferToWavBlob(rendered);
  return URL.createObjectURL(wavBlob);
}
