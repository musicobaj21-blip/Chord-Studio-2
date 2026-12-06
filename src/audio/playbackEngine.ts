import { getSharedAudioContext } from "./instrumentSynth";

/**
 * Real-time Dual-Delay Overlap-Add Pitch Shifter built with native Web Audio nodes.
 * Allows instant -6..+6 semitone transposition of the playing song audio while
 * preserving playback tempo (combined with HTMLAudioElement.preservesPitch = true).
 */
class DualDelayPitchShifter {
  readonly input: GainNode;
  readonly output: GainNode;

  private ctx: AudioContext;
  private dryGain: GainNode;
  private wetGain: GainNode;
  private mod1: OscillatorNode;
  private mod2: OscillatorNode;
  private modGain1: GainNode;
  private modGain2: GainNode;
  private fade1: OscillatorNode;
  private fade2: OscillatorNode;

  private readonly windowSec = 0.065; // 65ms grain window for musical harmony

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();

    // Default clean bypass (transpose = 0)
    this.dryGain.gain.value = 1;
    this.wetGain.gain.value = 0;

    this.input.connect(this.dryGain);
    this.dryGain.connect(this.output);

    // Two overlapping modulated delay lines (180 deg phase offset)
    const delay1 = ctx.createDelay(0.25);
    const delay2 = ctx.createDelay(0.25);
    delay1.delayTime.value = this.windowSec * 0.5;
    delay2.delayTime.value = this.windowSec * 0.5;

    const wetEnv1 = ctx.createGain();
    const wetEnv2 = ctx.createGain();
    wetEnv1.gain.value = 0.5;
    wetEnv2.gain.value = 0.5;

    this.input.connect(delay1);
    this.input.connect(delay2);
    delay1.connect(wetEnv1);
    delay2.connect(wetEnv2);
    wetEnv1.connect(this.wetGain);
    wetEnv2.connect(this.wetGain);
    this.wetGain.connect(this.output);

    // Sawtooth delay-time modulators
    this.mod1 = ctx.createOscillator();
    this.mod2 = ctx.createOscillator();
    this.mod1.type = "sawtooth";
    this.mod2.type = "sawtooth";

    this.modGain1 = ctx.createGain();
    this.modGain2 = ctx.createGain();
    this.modGain1.gain.value = 0;
    this.modGain2.gain.value = 0;

    this.mod1.connect(this.modGain1);
    this.mod2.connect(this.modGain2);
    this.modGain1.connect(delay1.delayTime);
    this.modGain2.connect(delay2.delayTime);

    // Complementary crossfade oscillators (hides delay wrap-around clicks)
    this.fade1 = ctx.createOscillator();
    this.fade2 = ctx.createOscillator();
    this.fade1.type = "sine";
    this.fade2.type = "sine";

    const fadeDepth1 = ctx.createGain();
    const fadeDepth2 = ctx.createGain();
    fadeDepth1.gain.value = 0.48;
    fadeDepth2.gain.value = -0.48;

    this.fade1.connect(fadeDepth1);
    this.fade2.connect(fadeDepth2);
    fadeDepth1.connect(wetEnv1.gain);
    fadeDepth2.connect(wetEnv2.gain);

    const now = ctx.currentTime;
    this.mod1.start(now);
    this.mod2.start(now);
    this.fade1.start(now);
    this.fade2.start(now);
  }

  setSemitones(semitones: number): void {
    const now = this.ctx.currentTime;
    if (semitones === 0) {
      this.dryGain.gain.setTargetAtTime(1, now, 0.02);
      this.wetGain.gain.setTargetAtTime(0, now, 0.02);
      return;
    }

    const ratio = Math.pow(2, semitones / 12);
    const freq = Math.abs(1 - ratio) / this.windowSec;
    const sign = ratio > 1 ? -1 : 1;
    const depth = (this.windowSec * 0.48) * sign;

    this.mod1.frequency.setTargetAtTime(freq, now, 0.02);
    this.mod2.frequency.setTargetAtTime(freq, now, 0.02);
    this.fade1.frequency.setTargetAtTime(freq, now, 0.02);
    this.fade2.frequency.setTargetAtTime(freq, now, 0.02);

    this.modGain1.gain.setTargetAtTime(depth, now, 0.02);
    this.modGain2.gain.setTargetAtTime(-depth, now, 0.02);

    this.dryGain.gain.setTargetAtTime(0, now, 0.02);
    this.wetGain.gain.setTargetAtTime(1.0, now, 0.02);
  }

  dispose(): void {
    try {
      this.mod1.stop();
      this.mod2.stop();
      this.fade1.stop();
      this.fade2.stop();
    } catch {
      // ignore if already stopped
    }
    this.input.disconnect();
    this.output.disconnect();
  }
}

export class StudioPlaybackEngine {
  private audio: HTMLAudioElement;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private songGain: GainNode | null = null;
  private pitchShifter: DualDelayPitchShifter | null = null;
  private objectUrl: string | null = null;
  private volume = 0.85;
  private transpose = 0;
  private playbackRate = 1.0;

  constructor() {
    this.audio = new Audio();
    this.audio.crossOrigin = "anonymous";
    this.audio.preload = "auto";
    this.setPreservesPitch(true);
  }

  private setPreservesPitch(enabled: boolean): void {
    const el = this.audio as HTMLAudioElement & {
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    el.preservesPitch = enabled;
    el.mozPreservesPitch = enabled;
    el.webkitPreservesPitch = enabled;
  }

  private ensureAudioGraph(): void {
    if (this.sourceNode) return;
    const ctx = getSharedAudioContext();
    this.sourceNode = ctx.createMediaElementSource(this.audio);
    this.pitchShifter = new DualDelayPitchShifter(ctx);
    this.songGain = ctx.createGain();
    this.songGain.gain.value = this.volume;

    this.sourceNode.connect(this.pitchShifter.input);
    this.pitchShifter.output.connect(this.songGain);
    this.songGain.connect(ctx.destination);

    this.pitchShifter.setSemitones(this.transpose);
  }

  loadBlob(blob: Blob): void {
    this.pause();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
    }
    this.objectUrl = URL.createObjectURL(blob);
    this.audio.src = this.objectUrl;
    this.audio.load();
    this.audio.playbackRate = this.playbackRate;
    this.setPreservesPitch(true);
  }

  async play(): Promise<void> {
    const ctx = getSharedAudioContext();
    this.ensureAudioGraph();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    this.audio.playbackRate = this.playbackRate;
    this.setPreservesPitch(true);
    await this.audio.play();
  }

  pause(): void {
    this.audio.pause();
  }

  seek(timeSec: number): void {
    const dur = this.audio.duration;
    const clamped = Number.isFinite(dur) ? Math.max(0, Math.min(dur - 0.02, timeSec)) : Math.max(0, timeSec);
    this.audio.currentTime = clamped;
  }

  getCurrentTime(): number {
    return this.audio.currentTime || 0;
  }

  isPaused(): boolean {
    return this.audio.paused;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.songGain) {
      const ctx = getSharedAudioContext();
      this.songGain.gain.setTargetAtTime(this.volume, ctx.currentTime, 0.015);
    }
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate = rate;
    this.audio.playbackRate = rate;
    this.setPreservesPitch(true);
  }

  setTranspose(semitones: number): void {
    this.transpose = Math.max(-6, Math.min(6, semitones));
    if (this.pitchShifter) {
      this.pitchShifter.setSemitones(this.transpose);
    }
  }

  onEnded(cb: () => void): () => void {
    this.audio.addEventListener("ended", cb);
    return () => this.audio.removeEventListener("ended", cb);
  }

  dispose(): void {
    this.pause();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.pitchShifter?.dispose();
  }
}
