import type { ChordQuality, GuitarVoicing } from "../types/music";
import { getGuitarVoicingMidiNotes } from "./guitarVoicings";
import { getPianoVoicing } from "./musicTheory";

let sharedCtx: AudioContext | null = null;

export function getSharedAudioContext(): AudioContext {
  if (!sharedCtx || sharedCtx.state === "closed") {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === "suspended") {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Plays a single warm acoustic guitar plucked note
 */
export function playGuitarNote(midi: number, delaySec = 0, volume = 0.24): void {
  const ctx = getSharedAudioContext();
  const now = ctx.currentTime + delaySec;
  const freq = midiToFreq(midi);

  // Dual oscillator plucked acoustic timbre (triangle body + filtered sawtooth string harmonics)
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = "triangle";
  osc2.type = "sawtooth";
  osc1.frequency.setValueAtTime(freq, now);
  osc2.frequency.setValueAtTime(freq * 1.001, now);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(Math.min(5200, freq * 7), now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.9), now + 0.45);
  filter.Q.value = 1.4;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(volume * 0.35, now + 0.22);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.65);

  const mix2 = ctx.createGain();
  mix2.gain.value = 0.32;

  osc1.connect(filter);
  osc2.connect(mix2);
  mix2.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + 1.7);
  osc2.stop(now + 1.7);
}

/**
 * Strums a complete guitar chord voicing from 6th string to 1st string
 */
export function strumGuitarVoicing(voicing: GuitarVoicing, capoFret = 0): void {
  const notes = getGuitarVoicingMidiNotes(voicing, capoFret);
  notes.forEach((midi, idx) => {
    playGuitarNote(midi, idx * 0.028, 0.21);
  });
}

/**
 * Plays a single studio electric/acoustic piano key
 */
export function playPianoKey(midi: number, delaySec = 0, volume = 0.22, duration = 1.5): void {
  const ctx = getSharedAudioContext();
  const now = ctx.currentTime + delaySec;
  const freq = midiToFreq(midi);

  const fund = ctx.createOscillator();
  const harm2 = ctx.createOscillator();
  const tine = ctx.createOscillator();

  fund.type = "sine";
  harm2.type = "triangle";
  tine.type = "sine";

  fund.frequency.setValueAtTime(freq, now);
  harm2.frequency.setValueAtTime(freq * 2, now);
  tine.frequency.setValueAtTime(freq * 3, now);

  const gFund = ctx.createGain();
  const gHarm2 = ctx.createGain();
  const gTine = ctx.createGain();
  const master = ctx.createGain();

  gFund.gain.value = 0.78;
  gHarm2.gain.setValueAtTime(0.24, now);
  gHarm2.gain.exponentialRampToValueAtTime(0.02, now + 0.5);
  gTine.gain.setValueAtTime(0.11, now);
  gTine.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(volume, now + 0.008);
  master.gain.exponentialRampToValueAtTime(volume * 0.45, now + 0.25);
  master.gain.exponentialRampToValueAtTime(0.0008, now + duration);

  fund.connect(gFund);
  harm2.connect(gHarm2);
  tine.connect(gTine);
  gFund.connect(master);
  gHarm2.connect(master);
  gTine.connect(master);
  master.connect(ctx.destination);

  fund.start(now);
  harm2.start(now);
  tine.start(now);
  fund.stop(now + duration + 0.05);
  harm2.stop(now + duration + 0.05);
  tine.stop(now + duration + 0.05);
}

/**
 * Plays a full 2-hand piano chord (left hand bass + right hand voicing)
 */
export function playPianoChord(
  root: number,
  quality: ChordQuality,
  bass?: number,
  volume = 0.2
): void {
  const voicing = getPianoVoicing(root, quality, bass);
  playPianoKey(voicing.leftBassMidi, 0, volume * 1.15, 1.8);
  voicing.rightMidis.forEach((item, idx) => {
    playPianoKey(item.midi, 0.015 + idx * 0.014, volume * 0.85, 1.6);
  });
}

/**
 * Soft chord guide synth triggered during song playback for ear verification
 */
export function playChordGuideHit(
  root: number,
  quality: ChordQuality,
  bass: number,
  volume: number,
  durationSec: number
): void {
  if (volume <= 0.01) return;
  const clampedDur = Math.min(2.6, Math.max(0.45, durationSec));
  const voicing = getPianoVoicing(root, quality, bass);
  const scaled = volume * 0.16;
  playPianoKey(voicing.leftBassMidi, 0, scaled * 1.05, clampedDur);
  voicing.rightMidis.forEach((item) => {
    playPianoKey(item.midi, 0.006, scaled * 0.72, clampedDur);
  });
}

/**
 * Crisp studio metronome click (accented high woodblock on beat 1)
 */
export function playMetronomeClick(isDownbeat: boolean, volume: number): void {
  if (volume <= 0.01) return;
  const ctx = getSharedAudioContext();
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(isDownbeat ? 1320 : 880, now);
  osc.frequency.exponentialRampToValueAtTime(isDownbeat ? 920 : 620, now + 0.035);

  const peak = volume * (isDownbeat ? 0.34 : 0.2);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.045);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.05);
}
