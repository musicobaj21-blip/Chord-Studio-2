import type { ChordQuality } from "../types/music";

interface DemoBarSpec {
  root: number; // 0=C..11=B
  quality: ChordQuality;
  bassMidi: number;
  voicingMidi: number[];
}

// 8-bar jazz-pop progression: Am7 - Dm7 - G7 - CMaj7 - F - Bm7b5 - E7 - Am7
// Repeated twice = 16 bars at 120 BPM = 32.0 seconds total
const DEMO_PROGRESSION: DemoBarSpec[] = [
  { root: 9, quality: "m7", bassMidi: 45, voicingMidi: [57, 60, 64, 67] },     // Am7: A2 | A3 C4 E4 G4
  { root: 2, quality: "m7", bassMidi: 38, voicingMidi: [53, 57, 60, 62] },     // Dm7: D2 | F3 A3 C4 D4
  { root: 7, quality: "7", bassMidi: 43, voicingMidi: [55, 59, 62, 65] },      // G7:  G2 | G3 B3 D4 F4
  { root: 0, quality: "maj7", bassMidi: 36, voicingMidi: [52, 55, 59, 60] },   // CMaj7: C2 | E3 G3 B3 C4
  { root: 5, quality: "maj", bassMidi: 41, voicingMidi: [53, 57, 60, 65] },    // F:   F2 | F3 A3 C4 F4
  { root: 11, quality: "m7b5", bassMidi: 47, voicingMidi: [53, 57, 59, 62] },  // Bm7b5: B2 | F3 A3 B3 D4
  { root: 4, quality: "7", bassMidi: 40, voicingMidi: [52, 56, 59, 62] },      // E7:  E2 | E3 G#3 B3 D4
  { root: 9, quality: "m7", bassMidi: 45, voicingMidi: [57, 60, 64, 67] },     // Am7: A2 | A3 C4 E4 G4
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Synthesizes a musical 32-second stereo AudioBuffer (120 BPM, 16 bars)
 * featuring Rhodes electric piano, warm bass guitar, acoustic kick/snare/hi-hat,
 * and subtle stereo shimmer so the real DSP detector can analyze genuine audio.
 */
export function synthesizeDemoTrack(audioContext: BaseAudioContext): AudioBuffer {
  const sampleRate = audioContext.sampleRate || 44100;
  const bpm = 120;
  const beatDur = 60 / bpm; // 0.5s
  const barDur = beatDur * 4; // 2.0s
  const totalBars = 16;
  const totalDuration = totalBars * barDur; // 32.0s
  const totalSamples = Math.floor(totalDuration * sampleRate);

  const buffer = audioContext.createBuffer(2, totalSamples, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  // Deterministic pseudo-random generator for clean brushed hi-hat/snare noise
  let seed = 133742;
  const nextNoise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 4294967296) * 2 - 1;
  };

  for (let bar = 0; bar < totalBars; bar++) {
    const spec = DEMO_PROGRESSION[bar % DEMO_PROGRESSION.length];
    const isChorus = bar >= 8;
    const barStart = bar * barDur;

    // 1. Warm Rhodes Electric Piano chord hits (beat 0 & syncopated beat 2.5 in chorus, sustained)
    const epAttacks = isChorus ? [0, 2.0, 3.0] : [0, 2.5];
    for (let aIdx = 0; aIdx < epAttacks.length; aIdx++) {
      const onsetBeat = epAttacks[aIdx];
      const nextBeat = aIdx + 1 < epAttacks.length ? epAttacks[aIdx + 1] : 4.0;
      const noteStartSec = barStart + onsetBeat * beatDur;
      const noteDurSec = (nextBeat - onsetBeat) * beatDur + 0.14;
      const startSample = Math.floor(noteStartSec * sampleRate);
      const lenSamples = Math.min(Math.floor(noteDurSec * sampleRate), totalSamples - startSample);
      const vel = aIdx === 0 ? 0.2 : 0.13;

      for (let vIdx = 0; vIdx < spec.voicingMidi.length; vIdx++) {
        const freq = midiToFreq(spec.voicingMidi[vIdx]);
        const pan = -0.35 + (vIdx / Math.max(1, spec.voicingMidi.length - 1)) * 0.7;
        const gainL = Math.cos(((pan + 1) * Math.PI) / 4) * vel;
        const gainR = Math.sin(((pan + 1) * Math.PI) / 4) * vel;

        for (let i = 0; i < lenSamples; i++) {
          const t = i / sampleRate;
          // Rhodes-like bell attack + warm fundamental decay
          const attack = t < 0.008 ? t / 0.008 : 1;
          const release = i > lenSamples - 1800 ? (lenSamples - i) / 1800 : 1;
          const env = attack * release * Math.exp(-t * 1.15);
          const tine = Math.exp(-t * 14) * 0.22 * Math.sin(2 * Math.PI * freq * 3 * t);
          const tremolo = 1 + 0.08 * Math.sin(2 * Math.PI * 4.5 * (noteStartSec + t));
          const sig =
            (Math.sin(2 * Math.PI * freq * t) * 0.85 +
              Math.sin(2 * Math.PI * freq * 2 * t) * 0.18 * Math.exp(-t * 2.5) +
              tine) *
            env *
            tremolo;

          const idx = startSample + i;
          left[idx] += sig * gainL;
          right[idx] += sig * gainR;
        }
      }
    }

    // 2. Warm Fingerstyle Bass (root on beats 0 & 2, fifth/approach on beat 3.5)
    const bassNotes = [
      { beat: 0, dur: 1.75, midi: spec.bassMidi, vel: 0.42 },
      { beat: 2.0, dur: 1.4, midi: spec.bassMidi, vel: 0.34 },
      {
        beat: 3.5,
        dur: 0.48,
        midi: spec.bassMidi + (spec.quality === "m7b5" ? 6 : 7),
        vel: 0.24,
      },
    ];

    for (const bn of bassNotes) {
      const startSample = Math.floor((barStart + bn.beat * beatDur) * sampleRate);
      const lenSamples = Math.min(Math.floor(bn.dur * beatDur * sampleRate), totalSamples - startSample);
      const freq = midiToFreq(bn.midi);

      for (let i = 0; i < lenSamples; i++) {
        const t = i / sampleRate;
        const attack = t < 0.01 ? t / 0.01 : 1;
        const release = i > lenSamples - 900 ? (lenSamples - i) / 900 : 1;
        const env = attack * release * Math.exp(-t * 1.45);
        const sig =
          (Math.sin(2 * Math.PI * freq * t) * 0.82 +
            Math.sin(2 * Math.PI * freq * 2 * t) * 0.24 * Math.exp(-t * 3.0) +
            Math.sin(2 * Math.PI * freq * 3 * t) * 0.07 * Math.exp(-t * 6.0)) *
          env *
          bn.vel;

        const idx = startSample + i;
        left[idx] += sig;
        right[idx] += sig;
      }
    }

    // 3. Soft Acoustic Groove (Kick on 1 & 3, subtle snare on 2 & 4, 8th hi-hat)
    for (let beat = 0; beat < 4; beat++) {
      const beatSample = Math.floor((barStart + beat * beatDur) * sampleRate);

      // Kick on beats 0 and 2 (and ghost kick on 2.75 in chorus)
      if (beat === 0 || beat === 2) {
        const kickLen = Math.min(Math.floor(0.18 * sampleRate), totalSamples - beatSample);
        for (let i = 0; i < kickLen; i++) {
          const t = i / sampleRate;
          const pitchEnv = 52 + 88 * Math.exp(-t * 34);
          const env = Math.exp(-t * 16) * (beat === 0 ? 0.34 : 0.26);
          const sig = Math.sin(2 * Math.PI * pitchEnv * t) * env;
          left[beatSample + i] += sig;
          right[beatSample + i] += sig;
        }
      }

      // Soft rim/snare on beats 1 and 3
      if (beat === 1 || beat === 3) {
        const snLen = Math.min(Math.floor(0.13 * sampleRate), totalSamples - beatSample);
        for (let i = 0; i < snLen; i++) {
          const t = i / sampleRate;
          const body = Math.sin(2 * Math.PI * 195 * t) * Math.exp(-t * 28) * 0.14;
          const brush = nextNoise() * Math.exp(-t * 24) * (isChorus ? 0.11 : 0.075);
          left[beatSample + i] += body + brush;
          right[beatSample + i] += body + brush * 0.92;
        }
      }

      // Hi-hat on 8th notes
      for (let sub = 0; sub < 2; sub++) {
        const hhSample = Math.floor((barStart + (beat + sub * 0.5) * beatDur) * sampleRate);
        const hhLen = Math.min(Math.floor(0.035 * sampleRate), totalSamples - hhSample);
        const hhAmp = sub === 0 ? 0.045 : 0.025;
        let prev = 0;
        for (let i = 0; i < hhLen; i++) {
          const t = i / sampleRate;
          const n = nextNoise();
          // High-pass difference filter for crisp hat
          const hp = n - prev * 0.88;
          prev = n;
          const sig = hp * Math.exp(-t * 85) * hhAmp;
          left[hhSample + i] += sig * 0.8;
          right[hhSample + i] += sig * 1.1;
        }
      }
    }

    // 4. Gentle Guitar Arpeggio Sparkle in Chorus (Bars 8-15) for extra musical richness
    if (isChorus) {
      const arpNotes = [...spec.voicingMidi];
      for (let step = 0; step < 4; step++) {
        const midi = arpNotes[step % arpNotes.length] + 12;
        const startSample = Math.floor((barStart + (step + 0.5) * beatDur) * sampleRate);
        const lenSamples = Math.min(Math.floor(0.65 * sampleRate), totalSamples - startSample);
        const freq = midiToFreq(midi);
        for (let i = 0; i < lenSamples; i++) {
          const t = i / sampleRate;
          const env = (t < 0.005 ? t / 0.005 : 1) * Math.exp(-t * 3.8) * 0.065;
          const sig =
            (Math.sin(2 * Math.PI * freq * t) + 0.25 * Math.sin(2 * Math.PI * freq * 2 * t)) * env;
          left[startSample + i] += sig * 1.15;
          right[startSample + i] += sig * 0.75;
        }
      }
    }
  }

  // Soft studio master limiter (tanh saturation guard)
  for (let i = 0; i < totalSamples; i++) {
    left[i] = Math.tanh(left[i] * 1.15) * 0.88;
    right[i] = Math.tanh(right[i] * 1.15) * 0.88;
  }

  return buffer;
}

/**
 * Encodes an AudioBuffer into a standard 16-bit PCM WAV Blob URL
 * so HTML5 <audio> can play it with native preservesPitch time-stretching.
 */
export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : ch0;
  let offset = 44;

  for (let i = 0; i < length; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i]));
    view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i]));
      view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}
