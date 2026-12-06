import type {
  AnalysisProgress,
  AnalysisResult,
  ChordEvent,
  ChordQuality,
  DetectedKey,
  SongSection,
} from "../types/music";

// ============================================================================
// High-Resolution Radix-2 Cooley-Tukey FFT (N = 8192)
// ============================================================================
const FFT_SIZE = 8192;
const HALF_FFT = FFT_SIZE >> 1;

const HANN_WINDOW = new Float32Array(FFT_SIZE);
const BIT_REV = new Uint32Array(FFT_SIZE);
const COS_TABLE = new Float32Array(HALF_FFT);
const SIN_TABLE = new Float32Array(HALF_FFT);

(function initFftTables() {
  const bits = Math.log2(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    HANN_WINDOW[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
    let rev = 0;
    let x = i;
    for (let b = 0; b < bits; b++) {
      rev = (rev << 1) | (x & 1);
      x >>= 1;
    }
    BIT_REV[i] = rev;
  }
  for (let i = 0; i < HALF_FFT; i++) {
    const angle = (-2 * Math.PI * i) / FFT_SIZE;
    COS_TABLE[i] = Math.cos(angle);
    SIN_TABLE[i] = Math.sin(angle);
  }
})();

function computeFftMagnitude(
  mono: Float32Array,
  centerSample: number,
  re: Float32Array,
  im: Float32Array,
  mag: Float32Array
): void {
  const start = centerSample - HALF_FFT;
  const len = mono.length;

  for (let i = 0; i < FFT_SIZE; i++) {
    const idx = start + i;
    const sample = idx >= 0 && idx < len ? mono[idx] : 0;
    const rev = BIT_REV[i];
    re[rev] = sample * HANN_WINDOW[i];
    im[rev] = 0;
  }

  for (let size = 2; size <= FFT_SIZE; size <<= 1) {
    const half = size >> 1;
    const step = FFT_SIZE / size;
    for (let i = 0; i < FFT_SIZE; i += size) {
      let tableIdx = 0;
      for (let j = i; j < i + half; j++) {
        const k = j + half;
        const wr = COS_TABLE[tableIdx];
        const wi = SIN_TABLE[tableIdx];
        const tr = wr * re[k] - wi * im[k];
        const ti = wr * im[k] + wi * re[k];
        re[k] = re[j] - tr;
        im[k] = im[j] - ti;
        re[j] += tr;
        im[j] += ti;
        tableIdx += step;
      }
    }
  }

  const invN = 2 / FFT_SIZE;
  for (let k = 0; k < HALF_FFT; k++) {
    mag[k] = Math.hypot(re[k], im[k]) * invN;
  }
}

// ============================================================================
// Clean Musical Chord Vocabulary (Rule 3: Strictly NO dim, m7b5, sus4, or /Bass)
// 24 Pure Triads (maj, min) + 36 Gated 7ths (7, m7, maj7) = 60 States
// ============================================================================
const ACTIVE_QUALITIES: ChordQuality[] = ["maj", "min", "7", "m7", "maj7"];

interface ChordTemplate {
  index: number;
  root: number; // 0=C .. 11=B
  quality: ChordQuality;
  thirdSemi: 3 | 4;
  seventhSemi: number | null; // 10 for 7/m7, 11 for maj7, null for triads
  isTriad: boolean;
  triadIndex: number; // index of underlying pure triad (maj or min)
  toneMask: Uint8Array; // 12-dim 1 if chord tone else 0
}

const CHORD_TEMPLATES: ChordTemplate[] = (() => {
  const list: ChordTemplate[] = [];
  let idx = 0;
  for (let root = 0; root < 12; root++) {
    const majIdx = idx;
    const minIdx = idx + 1;
    for (const quality of ACTIVE_QUALITIES) {
      const thirdSemi: 3 | 4 = quality === "min" || quality === "m7" ? 3 : 4;
      const seventhSemi =
        quality === "7" || quality === "m7"
          ? 10
          : quality === "maj7"
          ? 11
          : null;
      const toneMask = new Uint8Array(12);
      toneMask[root] = 1;
      toneMask[(root + thirdSemi) % 12] = 1;
      toneMask[(root + 7) % 12] = 1;
      if (seventhSemi !== null) {
        toneMask[(root + seventhSemi) % 12] = 1;
      }
      list.push({
        index: idx++,
        root,
        quality,
        thirdSemi,
        seventhSemi,
        isTriad: seventhSemi === null,
        triadIndex: thirdSemi === 4 ? majIdx : minIdx,
        toneMask,
      });
    }
  }
  return list;
})();

const NUM_STATES = CHORD_TEMPLATES.length; // 60
const TRIAD_NORM = Math.hypot(1.0, 0.9, 0.65);
const SEVENTH_NORM = Math.hypot(1.0, 0.9, 0.65, 0.78);

function getStateIndex(root: number, quality: ChordQuality): number {
  const qIdx = ACTIVE_QUALITIES.indexOf(quality);
  return ((root % 12) + 12) % 12 * ACTIVE_QUALITIES.length + qIdx;
}

// ============================================================================
// Reusable Median Helper (zero-allocation fast selection on small arrays)
// ============================================================================
const MEDIAN_SCRATCH_25 = new Float32Array(25);

function computeLocalMedian25(mag: Float32Array, centerBin: number): number {
  const lo = Math.max(0, centerBin - 12);
  const hi = Math.min(HALF_FFT - 1, centerBin + 12);
  let count = 0;
  for (let i = lo; i <= hi; i++) {
    MEDIAN_SCRATCH_25[count++] = mag[i];
  }
  // Insertion sort on <= 25 floats is blazing fast
  for (let i = 1; i < count; i++) {
    const key = MEDIAN_SCRATCH_25[i];
    let j = i - 1;
    while (j >= 0 && MEDIAN_SCRATCH_25[j] > key) {
      MEDIAN_SCRATCH_25[j + 1] = MEDIAN_SCRATCH_25[j];
      j--;
    }
    MEDIAN_SCRATCH_25[j + 1] = key;
  }
  return MEDIAN_SCRATCH_25[count >> 1];
}

function medianOfSmallArray(values: Float32Array, length: number): number {
  for (let i = 1; i < length; i++) {
    const key = values[i];
    let j = i - 1;
    while (j >= 0 && values[j] > key) {
      values[j + 1] = values[j];
      j--;
    }
    values[j + 1] = key;
  }
  return values[length >> 1];
}

function parabolicPeakFreq(mag: Float32Array, k: number, binHz: number): number {
  if (k <= 1 || k >= HALF_FFT - 2) return k * binHz;
  const alpha = mag[k - 1];
  const beta = mag[k];
  const gamma = mag[k + 1];
  const denom = alpha - 2 * beta + gamma;
  if (Math.abs(denom) < 1e-12) return k * binHz;
  const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (alpha - gamma)) / denom));
  return (k + delta) * binHz;
}

function normalizeL2(v: Float32Array): void {
  let sumSq = 0;
  for (let i = 0; i < v.length; i++) sumSq += v[i] * v[i];
  const norm = Math.sqrt(sumSq);
  if (norm > 1e-7) {
    for (let i = 0; i < v.length; i++) v[i] /= norm;
  }
}

// ============================================================================
// Mid-Channel Extraction
// ============================================================================
function extractMidMono(audioBuffer: AudioBuffer): Float32Array {
  const length = audioBuffer.length;
  const mono = new Float32Array(length);
  const numChannels = audioBuffer.numberOfChannels;

  if (numChannels === 1) {
    mono.set(audioBuffer.getChannelData(0));
  } else {
    const L = audioBuffer.getChannelData(0);
    const R = audioBuffer.getChannelData(1);
    for (let i = 0; i < length; i++) {
      mono[i] = 0.5 * (L[i] + R[i]);
    }
  }

  let peak = 0;
  for (let i = 0; i < length; i += 4) {
    const a = Math.abs(mono[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-5) {
    const gain = 0.95 / peak;
    for (let i = 0; i < length; i++) {
      mono[i] *= gain;
    }
  }
  return mono;
}

// ============================================================================
// RULE 1: Real Tuning Calibration (-50 to +50 cents relative to A4 = 440 Hz)
// Uses 36-band-per-octave spectral peak histogram between 110 Hz and 1200 Hz
// ============================================================================
function calibrateTuning(
  mono: Float32Array,
  sampleRate: number,
  re: Float32Array,
  im: Float32Array,
  mag: Float32Array
): { tuningCents: number; refA4: number } {
  const binHz = sampleRate / FFT_SIZE;
  const minBin = Math.max(12, Math.floor(110 / binHz));
  const maxBin = Math.min(HALF_FFT - 14, Math.ceil(1200 / binHz));

  // 36 bins per octave (3 sub-bands per semitone: -33c, 0c, +33c)
  const hist36 = new Float32Array(36);
  // Circular phase accumulator for exact sub-cent precision within [-50, +50] cents
  let sinSum = 0;
  let cosSum = 0;
  let totalWeight = 0;

  const numSamples = Math.min(72, Math.max(16, Math.floor(mono.length / sampleRate / 1.5)));
  const margin = HALF_FFT + 1;
  const usable = Math.max(1, mono.length - margin * 2);

  for (let s = 0; s < numSamples; s++) {
    const center = margin + Math.floor(((s + 0.5) / numSamples) * usable);
    computeFftMagnitude(mono, center, re, im, mag);

    for (let k = minBin; k <= maxBin; k++) {
      const m = mag[k];
      if (
        m > mag[k - 1] &&
        m > mag[k - 2] &&
        m > mag[k + 1] &&
        m > mag[k + 2]
      ) {
        const localMed = computeLocalMedian25(mag, k);
        if (m <= 1.5 * localMed || m < 1e-5) continue;

        const exactFreq = parabolicPeakFreq(mag, k, binHz);
        const midi440 = 69 + 12 * Math.log2(exactFreq / 440);
        const w = Math.log1p(15 * m);

        // Accumulate into 36-band-per-octave histogram
        const b36 = ((Math.round(midi440 * 3) % 36) + 36) % 36;
        hist36[b36] += w;

        // Exact fractional deviation in [-0.5, +0.5] semitone -> circular angle [-pi, pi]
        const devSemi = midi440 - Math.round(midi440);
        const angle = devSemi * 2 * Math.PI;
        sinSum += Math.sin(angle) * w;
        cosSum += Math.cos(angle) * w;
        totalWeight += w;
      }
    }
  }

  if (totalWeight < 1e-4) {
    return { tuningCents: 0, refA4: 440 };
  }

  // Combine 36-band sub-semitone histogram energy with continuous circular mean
  let subLow = 0;
  let subCenter = 0;
  let subHigh = 0;
  for (let pc = 0; pc < 12; pc++) {
    subLow += hist36[(pc * 3 + 35) % 36]; // -33.3 cents
    subCenter += hist36[pc * 3]; // 0 cents
    subHigh += hist36[(pc * 3 + 1) % 36]; // +33.3 cents
  }

  // Circular mean angle gives continuous cents in [-50, +50]
  const circularCents = (Math.atan2(sinSum, cosSum) / (2 * Math.PI)) * 100;
  // 36-band histogram center-of-mass check
  const histDenom = subLow + subCenter + subHigh;
  const histCents = histDenom > 0 ? ((subHigh - subLow) / histDenom) * 33.33 : 0;

  // Blend exact circular peak estimate with 36-band histogram estimate
  let tuningCents = circularCents * 0.75 + histCents * 0.25;
  tuningCents = Math.max(-50, Math.min(50, tuningCents));

  // Snap negligible noise (< 4 cents) cleanly to concert pitch A4 = 440 Hz
  if (Math.abs(tuningCents) < 4) {
    tuningCents = 0;
  }

  const refA4 = 440 * Math.pow(2, tuningCents / 1200);
  return { tuningCents, refA4 };
}

// ============================================================================
// RULE 2 & RULE 3 (Part A): Clean Peak-Only Chromagram (60-1650 Hz),
// 0.65s Temporal Median Filter, and Bass Overtone Subtraction
// ============================================================================
interface FineChromaFrame {
  time: number;
  chroma: Float32Array; // 60-1650 Hz peak-filtered log chromagram
  bass: Float32Array; // 60-220 Hz bass fundamental chromagram
  energy: number;
}

function extractPeakChromagramFrame(
  mag: Float32Array,
  sampleRate: number,
  refA4: number
): { chroma: Float32Array; bass: Float32Array; energy: number } {
  const binHz = sampleRate / FFT_SIZE;
  const minBin = Math.max(4, Math.floor(60 / binHz));
  const maxBassBin = Math.floor(220 / binHz);
  const maxBin = Math.min(HALF_FFT - 14, Math.ceil(1650 / binHz));

  const chroma = new Float32Array(12);
  const bass = new Float32Array(12);
  let energy = 0;

  for (let k = minBin; k <= maxBin; k++) {
    const m = mag[k];
    if (m < 1e-5) continue;

    // Strict local peak: exceeds 2 neighbors left & 2 neighbors right
    if (
      !(
        m > mag[k - 1] &&
        m > mag[k - 2] &&
        m > mag[k + 1] &&
        m > mag[k + 2]
      )
    ) {
      continue;
    }

    // Must exceed 1.5x local median of ±12 bin neighborhood (rejects snare/drums/breath noise)
    const localMed = computeLocalMedian25(mag, k);
    if (m <= 1.5 * localMed) continue;

    const exactFreq = parabolicPeakFreq(mag, k, binHz);
    if (exactFreq < 60 || exactFreq > 1650) continue;

    const midi = 69 + 12 * Math.log2(exactFreq / refA4);
    const nearest = Math.round(midi);
    const dev = Math.abs(midi - nearest);
    if (dev > 0.42) continue;

    const pc = ((nearest % 12) + 12) % 12;
    const tuningWeight = Math.cos((Math.PI * dev) / 0.84);
    const logMag = Math.log1p(15 * m) * (tuningWeight * tuningWeight);

    if (logMag > chroma[pc]) {
      chroma[pc] = logMag;
    }
    energy += logMag;

    if (k <= maxBassBin && exactFreq <= 220) {
      const bassEmphasis = exactFreq < 145 ? 1.25 : 0.85;
      const bVal = logMag * bassEmphasis;
      if (bVal > bass[pc]) {
        bass[pc] = bVal;
      }
    }
  }

  return { chroma, bass, energy };
}

function applyTemporalMedianFilter(
  rawFrames: FineChromaFrame[],
  hopSec: number
): FineChromaFrame[] {
  const N = rawFrames.length;
  if (N === 0) return [];

  // Window covering ~0.65 seconds (odd number of frames centered at t)
  const halfWin = Math.max(2, Math.round(0.325 / hopSec));
  const maxWinSize = halfWin * 2 + 1;
  const scratchC = new Float32Array(maxWinSize);
  const scratchB = new Float32Array(maxWinSize);

  const filtered: FineChromaFrame[] = new Array(N);

  for (let i = 0; i < N; i++) {
    const lo = Math.max(0, i - halfWin);
    const hi = Math.min(N - 1, i + halfWin);
    const len = hi - lo + 1;

    const medChroma = new Float32Array(12);
    const medBass = new Float32Array(12);
    let eSum = 0;

    for (let pc = 0; pc < 12; pc++) {
      for (let j = 0; j < len; j++) {
        scratchC[j] = rawFrames[lo + j].chroma[pc];
        scratchB[j] = rawFrames[lo + j].bass[pc];
      }
      medChroma[pc] = medianOfSmallArray(scratchC, len);
      medBass[pc] = medianOfSmallArray(scratchB, len);
      eSum += medChroma[pc];
    }

    filtered[i] = {
      time: rawFrames[i].time,
      chroma: medChroma,
      bass: medBass,
      energy: eSum,
    };
  }

  return filtered;
}

/**
 * Rule 3: Overtone decontamination on a 12-note chroma vector using bassChroma (60-220 Hz)
 */
function decontaminateHarmonics(
  rawChroma: Float32Array,
  rawBass: Float32Array
): { cleanChroma: Float32Array; bassNorm: Float32Array } {
  const cleanChroma = new Float32Array(12);
  const bassNorm = new Float32Array(12);

  cleanChroma.set(rawChroma);
  bassNorm.set(rawBass);

  normalizeL2(cleanChroma);
  normalizeL2(bassNorm);

  // Subtract 3rd harmonic (+7 semitones, 0.28) and 5th harmonic (+4 semitones, 0.14)
  // caused by strong bass fundamentals
  const snapshotBass = new Float32Array(bassNorm);
  for (let p = 0; p < 12; p++) {
    const bp = snapshotBass[p];
    if (bp <= 0.05) continue;
    const fifthPc = (p + 7) % 12;
    const thirdPc = (p + 4) % 12;
    cleanChroma[fifthPc] = Math.max(0, cleanChroma[fifthPc] - 0.28 * bp);
    cleanChroma[thirdPc] = Math.max(0, cleanChroma[thirdPc] - 0.14 * bp);
  }

  normalizeL2(cleanChroma);
  return { cleanChroma, bassNorm };
}

// ============================================================================
// RULE 5: Tempo Detection with Musical Half-Time Normalization (Anti-Double-Time)
// ============================================================================
function detectMusicalTempoAndBeats(
  mono: Float32Array,
  sampleRate: number,
  duration: number,
  medianFrames: FineChromaFrame[],
  hopSec: number
): { bpm: number; beatOffset: number; beats: number[] } {
  const hop = 512;
  const win = 1024;
  const maxSamples = Math.min(mono.length, Math.floor(90 * sampleRate));
  const numFrames = Math.max(1, Math.floor((maxSamples - win) / hop));
  const fps = sampleRate / hop;

  const onset = new Float32Array(numFrames);
  let prevLowE = 0;
  let prevHighE = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    let lowE = 0;
    let highE = 0;
    let prevSample = mono[start];
    for (let i = 0; i < win; i++) {
      const s = mono[start + i];
      lowE += s * s;
      const diff = s - 0.85 * prevSample;
      highE += diff * diff;
      prevSample = s;
    }
    const logLow = Math.log1p(lowE * 12);
    const logHigh = Math.log1p(highE * 18);
    onset[f] =
      Math.max(0, logLow - prevLowE) * 0.6 +
      Math.max(0, logHigh - prevHighE) * 0.4;
    prevLowE = logLow;
    prevHighE = logHigh;
  }

  const sharpOnset = new Float32Array(numFrames);
  const smoothR = 8;
  for (let f = 0; f < numFrames; f++) {
    let sum = 0;
    let cnt = 0;
    for (let k = Math.max(0, f - smoothR); k <= Math.min(numFrames - 1, f + smoothR); k++) {
      sum += onset[k];
      cnt++;
    }
    sharpOnset[f] = Math.max(0, onset[f] - (sum / cnt) * 0.9);
  }

  // Search 62 - 180 BPM (avoids 60 BPM half-time kick lock on 120 BPM grooves)
  const minLag = Math.max(2, Math.floor((60 / 180) * fps));
  const maxLag = Math.min(numFrames - 2, Math.ceil((60 / 62) * fps));
  const ac = new Float32Array(maxLag + 2);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const limit = numFrames - lag;
    for (let i = 0; i < limit; i++) {
      sum += sharpOnset[i] * sharpOnset[i + lag];
    }
    ac[lag] = sum / Math.max(1, limit);
  }

  let bestLag = Math.round((60 / 108) * fps);
  let bestScore = -1;

  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpmCand = (60 * fps) / lag;
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpmCand / 108) / 0.62, 2));
    const doubleLag = lag * 2;
    let harmonicBoost = 0;
    if (doubleLag < numFrames / 2) {
      let sum2 = 0;
      const lim2 = numFrames - doubleLag;
      for (let i = 0; i < lim2; i++) {
        sum2 += sharpOnset[i] * sharpOnset[i + doubleLag];
      }
      harmonicBoost = (sum2 / Math.max(1, lim2)) * 0.42;
    }
    const score = (ac[lag] + harmonicBoost) * (0.65 + 0.35 * prior);
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const y0 = ac[bestLag - 1];
    const y1 = ac[bestLag];
    const y2 = ac[bestLag + 1];
    const denom = y0 - 2 * y1 + y2;
    if (Math.abs(denom) > 1e-9) {
      refinedLag = bestLag + Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / denom));
    }
  }

  let bpm = Math.round((60 * fps) / refinedLag);
  while (bpm < 62) bpm *= 2;
  while (bpm > 180) bpm = Math.round(bpm / 2);

  // Rule 5: Double-Time Normalization using Harmonic Change Rate (HCR)
  // If raw BPM > 118 and actual harmonic changes are slow (e.g., 65-75 BPM ballad strumming 8ths at 130-150 BPM)
  if (bpm > 118 && medianFrames.length > 20) {
    const step = Math.max(1, Math.round(0.45 / hopSec));
    const novelty: number[] = [];
    for (let i = step; i < medianFrames.length - step; i++) {
      const a = medianFrames[i - step].chroma;
      const b = medianFrames[i + step].chroma;
      let dot = 0;
      let na = 0;
      let nb = 0;
      for (let pc = 0; pc < 12; pc++) {
        dot += a[pc] * b[pc];
        na += a[pc] * a[pc];
        nb += b[pc] * b[pc];
      }
      const cosDist = na > 1e-6 && nb > 1e-6 ? 1 - dot / Math.sqrt(na * nb) : 0;
      novelty.push(cosDist);
    }

    // Count distinct harmonic change peaks separated by at least 1.0s
    let changeCount = 0;
    const minPeakGap = Math.max(1, Math.round(1.0 / hopSec));
    let lastPeakIdx = -minPeakGap;
    for (let i = 2; i < novelty.length - 2; i++) {
      const v = novelty[i];
      if (
        v > 0.18 &&
        v >= novelty[i - 1] &&
        v >= novelty[i - 2] &&
        v >= novelty[i + 1] &&
        v >= novelty[i + 2] &&
        i - lastPeakIdx >= minPeakGap
      ) {
        changeCount++;
        lastPeakIdx = i;
      }
    }

    const activeMin = Math.max(0.25, duration / 60);
    const changesPerMin = changeCount / activeMin;
    // A 120 BPM song with 1 chord/bar has ~26-30 changes/min (>= bpm / 5.8 = 20.7).
    // A double-time ballad (130-160 BPM detected for 65-80 BPM feel) has ~14-20 changes/min (< bpm / 5.8).
    if (changesPerMin < bpm / 5.8 && bpm / 2 >= 58) {
      bpm = Math.round(bpm / 2);
    }
  }

  // Beat Phase Alignment
  const beatPeriod = 60 / bpm;
  const steps = 40;
  let bestOffset = 0;
  let bestPhaseScore = -1;

  for (let s = 0; s < steps; s++) {
    const candOffset = (s / steps) * beatPeriod;
    let score = 0;
    let count = 0;
    for (let t = candOffset; t < Math.min(duration, 60); t += beatPeriod) {
      const frame = Math.round(t * fps);
      if (frame >= 0 && frame < numFrames) {
        const v = Math.max(
          sharpOnset[frame],
          frame > 0 ? sharpOnset[frame - 1] * 0.7 : 0,
          frame + 1 < numFrames ? sharpOnset[frame + 1] * 0.7 : 0
        );
        score += v;
        count++;
      }
    }
    if (count > 0 && score / count > bestPhaseScore) {
      bestPhaseScore = score / count;
      bestOffset = candOffset;
    }
  }

  if (bestOffset < 0.04 || beatPeriod - bestOffset < 0.04) {
    bestOffset = 0;
  }

  const beats: number[] = [];
  for (let t = bestOffset; t < duration - 0.05; t += beatPeriod) {
    beats.push(t);
  }
  if (beats.length === 0) beats.push(0);

  return { bpm, beatOffset: bestOffset, beats };
}

// ============================================================================
// Half-Bar Window Consolidation (Rule 5: 1 Consolidated Chroma per 2 Beats)
// ============================================================================
interface HalfBarWindow {
  startBeat: number;
  endBeat: number;
  startTime: number;
  endTime: number;
  cleanChroma: Float32Array;
  bassNorm: Float32Array;
  energy: number;
}

function buildHalfBarWindows(
  medianFrames: FineChromaFrame[],
  beats: number[],
  duration: number
): HalfBarWindow[] {
  const windows: HalfBarWindow[] = [];
  let fCursor = 0;

  for (let b = 0; b < beats.length; b += 2) {
    const startTime = beats[b];
    const endBeat = Math.min(beats.length, b + 2);
    const endTime = endBeat < beats.length ? beats[endBeat] : duration;

    const avgChroma = new Float32Array(12);
    const avgBass = new Float32Array(12);
    let count = 0;
    let eSum = 0;

    while (fCursor < medianFrames.length && medianFrames[fCursor].time < startTime) {
      fCursor++;
    }
    let idx = fCursor;
    while (idx < medianFrames.length && medianFrames[idx].time < endTime) {
      const f = medianFrames[idx];
      for (let pc = 0; pc < 12; pc++) {
        avgChroma[pc] += f.chroma[pc];
        avgBass[pc] += f.bass[pc];
      }
      eSum += f.energy;
      count++;
      idx++;
    }

    if (count === 0 && medianFrames.length > 0) {
      const nearest = Math.min(medianFrames.length - 1, fCursor);
      avgChroma.set(medianFrames[nearest].chroma);
      avgBass.set(medianFrames[nearest].bass);
      eSum = medianFrames[nearest].energy;
      count = 1;
    }

    const { cleanChroma, bassNorm } = decontaminateHarmonics(avgChroma, avgBass);

    windows.push({
      startBeat: b,
      endBeat,
      startTime,
      endTime,
      cleanChroma,
      bassNorm,
      energy: eSum / Math.max(1, count),
    });
  }

  return windows;
}

// ============================================================================
// RULE 3: Raw Chord Scoring (Triad Priority + Strict 7th Occam's Razor Gate)
// ============================================================================
function computeRawChordScores(window: HalfBarWindow): Float32Array {
  const scores = new Float32Array(NUM_STATES);
  const c = window.cleanChroma;
  const b = window.bassNorm;

  // Step A: Score the 24 Pure Triads first (Root 1.0, Third 0.90, Fifth 0.65, Out-of-chord -0.38)
  for (let s = 0; s < NUM_STATES; s++) {
    const tpl = CHORD_TEMPLATES[s];
    if (!tpl.isTriad) continue;

    const rootE = c[tpl.root];
    const thirdE = c[(tpl.root + tpl.thirdSemi) % 12];
    const fifthE = c[(tpl.root + 7) % 12];

    let outEnergy = 0;
    for (let pc = 0; pc < 12; pc++) {
      if (tpl.toneMask[pc] === 0) {
        outEnergy += c[pc];
      }
    }

    const weightedMatch = (1.0 * rootE + 0.9 * thirdE + 0.65 * fifthE) / TRIAD_NORM;
    // Require simultaneous presence of Root + Third (soft harmonic completeness factor)
    const pairPresence = Math.min(rootE, thirdE);
    const completenessBonus = pairPresence * 0.16;
    const bassSupport = b[tpl.root] * 0.24 + b[(tpl.root + 7) % 12] * 0.04;

    scores[s] = weightedMatch + completenessBonus + bassSupport - 0.38 * outEnergy;
  }

  // Step B: Score 7th Chords (7, m7, Maj7) ONLY if they pass the strict Occam's Razor Gate:
  //   1) Clean 7th energy > 55% of root energy after overtone subtraction
  //   2) Full 7th chord score exceeds its underlying triad by at least +0.14
  for (let s = 0; s < NUM_STATES; s++) {
    const tpl = CHORD_TEMPLATES[s];
    if (tpl.isTriad || tpl.seventhSemi === null) continue;

    const triadScore = scores[tpl.triadIndex];
    const rootE = c[tpl.root];
    const thirdE = c[(tpl.root + tpl.thirdSemi) % 12];
    const fifthE = c[(tpl.root + 7) % 12];
    const sevE = c[(tpl.root + tpl.seventhSemi) % 12];

    // Strict Condition 1: Clean 7th must exceed 55% of root energy
    if (rootE < 0.15 || sevE <= 0.55 * rootE) {
      scores[s] = triadScore - 0.55;
      continue;
    }

    let outEnergy = 0;
    for (let pc = 0; pc < 12; pc++) {
      if (tpl.toneMask[pc] === 0) {
        outEnergy += c[pc];
      }
    }

    const weightedMatch =
      (1.0 * rootE + 0.9 * thirdE + 0.65 * fifthE + 0.78 * sevE) / SEVENTH_NORM;
    const pairPresence = Math.min(rootE, thirdE);
    const completenessBonus = pairPresence * 0.16;
    const bassSupport = b[tpl.root] * 0.24 + b[(tpl.root + 7) % 12] * 0.04;

    const seventhScore = weightedMatch + completenessBonus + bassSupport - 0.38 * outEnergy;

    // Strict Condition 2: Must beat clean triad by at least +0.14 margin
    if (seventhScore >= triadScore + 0.14) {
      scores[s] = seventhScore;
    } else {
      scores[s] = triadScore - 0.55;
    }
  }

  return scores;
}

// ============================================================================
// RULE 4: Diatonic Harmonic Fit Key Detection (24 Keys) & Functional Filter
// ============================================================================
function getKeyDiatonicTriadsAndV7(root: number, mode: "major" | "minor"): number[] {
  if (mode === "major") {
    return [
      getStateIndex(root, "maj"), // I
      getStateIndex(root + 2, "min"), // ii
      getStateIndex(root + 4, "min"), // iii
      getStateIndex(root + 5, "maj"), // IV
      getStateIndex(root + 7, "maj"), // V
      getStateIndex(root + 7, "7"), // V7
      getStateIndex(root + 9, "min"), // vi
    ];
  }
  return [
    getStateIndex(root, "min"), // i
    getStateIndex(root + 3, "maj"), // III
    getStateIndex(root + 5, "min"), // iv
    getStateIndex(root + 7, "min"), // v
    getStateIndex(root + 7, "maj"), // V (harmonic minor)
    getStateIndex(root + 7, "7"), // V7 (harmonic minor)
    getStateIndex(root + 8, "maj"), // VI
    getStateIndex(root + 10, "maj"), // VII
  ];
}

function detectKeyByDiatonicFit(
  windows: HalfBarWindow[],
  rawScoresList: Float32Array[]
): DetectedKey {
  const W = windows.length;
  if (W === 0) return { root: 0, mode: "major", confidence: 0.5 };

  // Find active (non-silent) window indices
  let maxEnergy = 0;
  for (const w of windows) {
    if (w.energy > maxEnergy) maxEnergy = w.energy;
  }
  const activeIndices: number[] = [];
  for (let i = 0; i < W; i++) {
    if (windows[i].energy >= maxEnergy * 0.12) {
      activeIndices.push(i);
    }
  }
  if (activeIndices.length === 0) {
    return { root: 0, mode: "major", confidence: 0.5 };
  }

  const firstIdx = activeIndices[0];
  const secondIdx = activeIndices[Math.min(1, activeIndices.length - 1)];
  const lastIdx = activeIndices[activeIndices.length - 1];
  const prevLastIdx = activeIndices[Math.max(0, activeIndices.length - 2)];

  // Precompute best pure triad (0..59 triad states) per active frame for relative Major/Minor checks
  const topTriadRootAndMode: Array<{ root: number; quality: ChordQuality }> = [];
  for (const idx of activeIndices) {
    const scores = rawScoresList[idx];
    let bestS = 0;
    let bestV = -Infinity;
    for (let s = 0; s < NUM_STATES; s++) {
      if (!CHORD_TEMPLATES[s].isTriad) continue;
      if (scores[s] > bestV) {
        bestV = scores[s];
        bestS = s;
      }
    }
    topTriadRootAndMode.push({
      root: CHORD_TEMPLATES[bestS].root,
      quality: CHORD_TEMPLATES[bestS].quality,
    });
  }

  let bestRoot = 0;
  let bestMode: "major" | "minor" = "major";
  let bestKeyScore = -Infinity;
  let secondKeyScore = -Infinity;

  for (let root = 0; root < 12; root++) {
    for (const mode of ["major", "minor"] as const) {
      const keyChords = getKeyDiatonicTriadsAndV7(root, mode);
      let fitSum = 0;

      for (const idx of activeIndices) {
        const scores = rawScoresList[idx];
        let bestInKey = -Infinity;
        for (const sIdx of keyChords) {
          if (scores[sIdx] > bestInKey) {
            bestInKey = scores[sIdx];
          }
        }
        fitSum += bestInKey;
      }

      const avgFit = fitSum / activeIndices.length;

      // Relative Major / Minor Disambiguation Signals:
      const tonicIdx = getStateIndex(root, mode === "major" ? "maj" : "min");
      const tonic7Idx = getStateIndex(root, mode === "major" ? "maj7" : "m7");
      const domVIdx = getStateIndex(root + 7, "maj");
      const domV7Idx = getStateIndex(root + 7, "7");

      // 1. First & Last Chord Cadence Resolution
      const startScore =
        Math.max(rawScoresList[firstIdx][tonicIdx], rawScoresList[firstIdx][tonic7Idx]) * 0.65 +
        Math.max(rawScoresList[secondIdx][tonicIdx], rawScoresList[secondIdx][tonic7Idx]) * 0.35;
      const endScore =
        Math.max(rawScoresList[lastIdx][tonicIdx], rawScoresList[lastIdx][tonic7Idx]) * 0.65 +
        Math.max(rawScoresList[prevLastIdx][tonicIdx], rawScoresList[prevLastIdx][tonic7Idx]) * 0.35;

      // 2. Tonic prevalence across song
      let tonicCount = 0;
      let harmonicMinorDomCount = 0;
      const tonicQuality: ChordQuality = mode === "major" ? "maj" : "min";
      const minorDomRoot = (root + 7) % 12;

      for (let i = 0; i < activeIndices.length; i++) {
        const top = topTriadRootAndMode[i];
        if (top.root === root && top.quality === tonicQuality) {
          tonicCount++;
        }
        if (mode === "minor" && top.root === minorDomRoot && top.quality === "maj") {
          harmonicMinorDomCount++;
        }
        if (mode === "minor") {
          const sc = rawScoresList[activeIndices[i]];
          if (sc[domV7Idx] > sc[domVIdx] && sc[domV7Idx] > 0.3) {
            harmonicMinorDomCount += 0.6;
          }
        }
      }

      const tonicRatio = tonicCount / activeIndices.length;
      const domMinorSignal =
        mode === "minor" ? Math.min(0.12, (harmonicMinorDomCount / activeIndices.length) * 0.85) : 0;

      // Slight compensation because minor key template set has 1 extra harmonic-minor chord (V/v)
      const minorSizeNormalization = mode === "minor" ? -0.015 : 0;

      const totalKeyScore =
        avgFit +
        startScore * 0.09 +
        endScore * 0.11 +
        tonicRatio * 0.12 +
        domMinorSignal +
        minorSizeNormalization;

      if (totalKeyScore > bestKeyScore) {
        secondKeyScore = bestKeyScore;
        bestKeyScore = totalKeyScore;
        bestRoot = root;
        bestMode = mode;
      } else if (totalKeyScore > secondKeyScore) {
        secondKeyScore = totalKeyScore;
      }
    }
  }

  const margin = Math.max(0, bestKeyScore - secondKeyScore);
  const confidence = Math.max(0.55, Math.min(0.99, 0.65 + margin * 2.5));
  return { root: bestRoot, mode: bestMode, confidence };
}

/**
 * Rule 4: Strict Functional Harmony Bias (+0.22 Diatonic, -0.12 Secondary/Borrowed, -0.55 Chromatic)
 */
function buildFunctionalHarmonyBias(key: DetectedKey): Float32Array {
  const bias = new Float32Array(NUM_STATES);

  for (let s = 0; s < NUM_STATES; s++) {
    const tpl = CHORD_TEMPLATES[s];
    const rel = ((tpl.root - key.root) % 12 + 12) % 12;
    const q = tpl.quality;

    let isDiatonic = false;
    let isSecondaryOrBorrowed = false;

    if (key.mode === "major") {
      // Diatonic in Major: I (maj/maj7), ii (min/m7), iii (min/m7), IV (maj/maj7), V (maj/7), vi (min/m7)
      if (
        (rel === 0 && (q === "maj" || q === "maj7")) ||
        (rel === 2 && (q === "min" || q === "m7")) ||
        (rel === 4 && (q === "min" || q === "m7")) ||
        (rel === 5 && (q === "maj" || q === "maj7")) ||
        (rel === 7 && (q === "maj" || q === "7")) ||
        (rel === 9 && (q === "min" || q === "m7"))
      ) {
        isDiatonic = true;
      } else if (
        // Secondary Dominants (I7, II/II7, III/III7, VI/VI7) + Common Borrowed (iv, bVII, bVI)
        (rel === 0 && q === "7") ||
        (rel === 2 && (q === "maj" || q === "7")) ||
        (rel === 4 && (q === "maj" || q === "7")) ||
        (rel === 9 && (q === "maj" || q === "7")) ||
        (rel === 5 && (q === "min" || q === "m7")) ||
        (rel === 10 && (q === "maj" || q === "7")) ||
        (rel === 8 && q === "maj")
      ) {
        isSecondaryOrBorrowed = true;
      }
    } else {
      // Diatonic in Minor (Natural + Harmonic V/V7): i, III, iv, v, V, V7, VI, VII
      if (
        (rel === 0 && (q === "min" || q === "m7")) ||
        (rel === 3 && (q === "maj" || q === "maj7")) ||
        (rel === 5 && (q === "min" || q === "m7")) ||
        (rel === 7 && (q === "min" || q === "m7" || q === "maj" || q === "7")) ||
        (rel === 8 && (q === "maj" || q === "maj7")) ||
        (rel === 10 && (q === "maj" || q === "7"))
      ) {
        isDiatonic = true;
      } else if (
        // Secondary Dominants & Common Borrowed in Minor (I/I7, II/II7, ii, IV/IV7 Dorian, III7, VI7)
        (rel === 0 && (q === "maj" || q === "7")) ||
        (rel === 2 && (q === "maj" || q === "7" || q === "min" || q === "m7")) ||
        (rel === 5 && (q === "maj" || q === "7")) ||
        (rel === 3 && q === "7") ||
        (rel === 8 && q === "7")
      ) {
        isSecondaryOrBorrowed = true;
      }
    }

    if (isDiatonic) {
      bias[s] = 0.22;
    } else if (isSecondaryOrBorrowed) {
      bias[s] = -0.12;
    } else {
      bias[s] = -0.55;
    }
  }

  return bias;
}

// ============================================================================
// RULE 6: Musical Viterbi Decoder (Inertia + Anti-Chromatic Slide + Circle of 5ths)
// ============================================================================
function buildTransitionMatrix(): Float32Array {
  // Flattened [prev * NUM_STATES + curr]
  const trans = new Float32Array(NUM_STATES * NUM_STATES);

  for (let prev = 0; prev < NUM_STATES; prev++) {
    const pTpl = CHORD_TEMPLATES[prev];
    for (let curr = 0; curr < NUM_STATES; curr++) {
      if (prev === curr) {
        trans[prev * NUM_STATES + curr] = 0.0;
        continue;
      }

      const cTpl = CHORD_TEMPLATES[curr];
      const rootDist = ((cTpl.root - pTpl.root) % 12 + 12) % 12;

      // Base inertia penalty (-0.42)
      let cost = -0.42;

      if (rootDist === 0) {
        // Same root quality flicker (e.g. D -> D7 -> D)
        cost = -0.34;
      } else if (rootDist === 1 || rootDist === 11) {
        // Anti-chromatic slide penalty (±1 semitone: -0.50 extra -> -0.92 total)
        cost -= 0.5;
      } else if (
        rootDist === 5 || // Fourth
        rootDist === 7 || // Fifth
        rootDist === 2 || // Whole step up
        rootDist === 10 || // Whole step down
        rootDist === 3 || // Minor third / relative
        rootDist === 4 || // Major third
        rootDist === 8 || // Major third down
        rootDist === 9 // Minor third down / relative
      ) {
        // Circle of fifths / fourths, diatonic steps & relative chords bonus
        cost += 0.08;
      }

      trans[prev * NUM_STATES + curr] = cost;
    }
  }

  return trans;
}

const TRANSITION_MATRIX = buildTransitionMatrix();

function runMusicalViterbi(
  rawScoresList: Float32Array[],
  functionalBias: Float32Array
): { statePath: number[]; confidences: number[] } {
  const W = rawScoresList.length;
  if (W === 0) return { statePath: [], confidences: [] };

  const dpPrev = new Float32Array(NUM_STATES);
  const dpCurr = new Float32Array(NUM_STATES);
  const backptr = new Uint16Array(W * NUM_STATES);
  const confidences = new Array<number>(W);

  // Step 0
  let bestE0 = -Infinity;
  for (let s = 0; s < NUM_STATES; s++) {
    const e = rawScoresList[0][s] + functionalBias[s];
    dpPrev[s] = e;
    if (e > bestE0) bestE0 = e;
  }
  confidences[0] = Math.max(0.45, Math.min(0.99, 0.55 + bestE0 * 0.35));

  for (let w = 1; w < W; w++) {
    const rowOffset = w * NUM_STATES;
    // Slight preference to align changes with full bar boundaries (even half-bar indices)
    const midBarExtraPenalty = w % 2 === 1 ? -0.06 : 0.0;

    let bestFrameScore = -Infinity;

    for (let curr = 0; curr < NUM_STATES; curr++) {
      const emission = rawScoresList[w][curr] + functionalBias[curr];
      if (emission > bestFrameScore) bestFrameScore = emission;

      let bestVal = -Infinity;
      let bestPrev = 0;

      for (let prev = 0; prev < NUM_STATES; prev++) {
        let tCost = TRANSITION_MATRIX[prev * NUM_STATES + curr];
        if (prev !== curr) {
          tCost += midBarExtraPenalty;
        }
        const cand = dpPrev[prev] + tCost;
        if (cand > bestVal) {
          bestVal = cand;
          bestPrev = prev;
        }
      }

      dpCurr[curr] = bestVal + emission;
      backptr[rowOffset + curr] = bestPrev;
    }

    confidences[w] = Math.max(0.45, Math.min(0.99, 0.55 + bestFrameScore * 0.35));
    dpPrev.set(dpCurr);
  }

  // Backtrack optimal chord path
  let bestFinal = 0;
  let bestFinalVal = -Infinity;
  for (let s = 0; s < NUM_STATES; s++) {
    if (dpPrev[s] > bestFinalVal) {
      bestFinalVal = dpPrev[s];
      bestFinal = s;
    }
  }

  const statePath = new Array<number>(W);
  statePath[W - 1] = bestFinal;
  for (let w = W - 1; w > 0; w--) {
    statePath[w - 1] = backptr[w * NUM_STATES + statePath[w]];
  }

  return { statePath, confidences };
}

// ============================================================================
// RULE 6 (Part B): Mandatory Post-Processing Cleanup
// No chord may last only 1 beat OR less than 1.2 seconds.
// ============================================================================
interface RawSegment {
  state: number;
  startBeat: number;
  endBeat: number;
  startTime: number;
  endTime: number;
  confidenceSum: number;
  windowCount: number;
}

function mergeAdjacentIdentical(segments: RawSegment[]): RawSegment[] {
  if (segments.length <= 1) return segments;
  const merged: RawSegment[] = [{ ...segments[0] }];

  for (let i = 1; i < segments.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = segments[i];
    if (prev.state === curr.state) {
      prev.endBeat = curr.endBeat;
      prev.endTime = curr.endTime;
      prev.confidenceSum += curr.confidenceSum;
      prev.windowCount += curr.windowCount;
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function cleanAndMergeShortChords(
  windows: HalfBarWindow[],
  statePath: number[],
  confidences: number[]
): ChordEvent[] {
  if (windows.length === 0) return [];

  let segments: RawSegment[] = windows.map((w, idx) => ({
    state: statePath[idx],
    startBeat: w.startBeat,
    endBeat: w.endBeat,
    startTime: w.startTime,
    endTime: w.endTime,
    confidenceSum: confidences[idx],
    windowCount: 1,
  }));

  segments = mergeAdjacentIdentical(segments);

  // Iteratively eliminate any isolated short chord (< 2 beats OR < 1.2 seconds)
  const MIN_DURATION_SEC = 1.2;
  const MIN_BEATS = 2;

  let guard = 0;
  while (segments.length > 1 && guard < 1000) {
    guard++;
    let shortestIdx = -1;
    let shortestDur = Infinity;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const dur = seg.endTime - seg.startTime;
      const beatsLen = seg.endBeat - seg.startBeat;
      if (dur < MIN_DURATION_SEC || beatsLen < MIN_BEATS) {
        if (dur < shortestDur) {
          shortestDur = dur;
          shortestIdx = i;
        }
      }
    }

    if (shortestIdx === -1) break;

    const target = segments[shortestIdx];
    const left = shortestIdx > 0 ? segments[shortestIdx - 1] : null;
    const right = shortestIdx + 1 < segments.length ? segments[shortestIdx + 1] : null;

    if (left && right) {
      // If sandwiched between identical chords (A -> short B -> A), always merge into A
      const leftStrength = (left.endTime - left.startTime) * (left.confidenceSum / left.windowCount);
      const rightStrength =
        (right.endTime - right.startTime) * (right.confidenceSum / right.windowCount);

      if (left.state === right.state || leftStrength >= rightStrength) {
        left.endBeat = target.endBeat;
        left.endTime = target.endTime;
        left.confidenceSum += target.confidenceSum;
        left.windowCount += target.windowCount;
        segments.splice(shortestIdx, 1);
      } else {
        right.startBeat = target.startBeat;
        right.startTime = target.startTime;
        right.confidenceSum += target.confidenceSum;
        right.windowCount += target.windowCount;
        segments.splice(shortestIdx, 1);
      }
    } else if (left) {
      left.endBeat = target.endBeat;
      left.endTime = target.endTime;
      left.confidenceSum += target.confidenceSum;
      left.windowCount += target.windowCount;
      segments.splice(shortestIdx, 1);
    } else if (right) {
      right.startBeat = target.startBeat;
      right.startTime = target.startTime;
      right.confidenceSum += target.confidenceSum;
      right.windowCount += target.windowCount;
      segments.splice(shortestIdx, 1);
    }

    segments = mergeAdjacentIdentical(segments);
  }

  // Convert clean segments into ChordEvent[] (strictly bass = tpl.root, NO slash inversions)
  return segments.map((seg, idx) => {
    const tpl = CHORD_TEMPLATES[seg.state];
    const barIndex = Math.floor(seg.startBeat / 4);
    const beatInBar = seg.startBeat % 4;
    return {
      id: `ch-${idx}`,
      root: tpl.root,
      quality: tpl.quality,
      bass: tpl.root, // Rule 3: No automatic /Bass inversions
      startTime: seg.startTime,
      endTime: seg.endTime,
      startBeat: seg.startBeat,
      durationBeats: Math.max(2, seg.endBeat - seg.startBeat),
      barIndex,
      beatInBar,
      confidence: Math.max(0.45, Math.min(0.99, seg.confidenceSum / seg.windowCount)),
    };
  });
}

// ============================================================================
// Waveform Peaks & Structural Sections
// ============================================================================
function extractWaveformPeaks(mono: Float32Array, bins = 220): number[] {
  const peaks: number[] = new Array(bins);
  const step = Math.max(1, Math.floor(mono.length / bins));
  let maxPeak = 0.001;

  for (let b = 0; b < bins; b++) {
    const start = b * step;
    const end = Math.min(mono.length, start + step);
    let p = 0;
    const stride = Math.max(1, Math.floor((end - start) / 128));
    for (let i = start; i < end; i += stride) {
      const a = Math.abs(mono[i]);
      if (a > p) p = a;
    }
    peaks[b] = p;
    if (p > maxPeak) maxPeak = p;
  }

  return peaks.map((v) => Math.max(0.06, v / maxPeak));
}

function buildDefaultSections(chords: ChordEvent[]): SongSection[] {
  if (chords.length === 0) return [];
  const totalBars = Math.max(...chords.map((c) => c.barIndex)) + 1;
  if (totalBars <= 8) {
    return [
      {
        label: "Progresión Principal",
        startBar: 0,
        endBar: totalBars - 1,
        startTime: chords[0].startTime,
      },
    ];
  }

  const sections: SongSection[] = [];
  const blockSize = totalBars >= 24 ? 8 : Math.min(8, Math.ceil(totalBars / 2));
  const names = [
    "Sección A · Estrofa",
    "Sección B · Coro",
    "Sección C · Puente",
    "Sección D · Final",
  ];

  for (let start = 0, idx = 0; start < totalBars; start += blockSize, idx++) {
    const end = Math.min(totalBars - 1, start + blockSize - 1);
    const firstChord = chords.find((c) => c.barIndex >= start) ?? chords[0];
    sections.push({
      label: names[idx % names.length],
      startBar: start,
      endBar: end,
      startTime: firstChord.startTime,
    });
  }
  return sections;
}

// ============================================================================
// Main Public MIR DSP Pipeline
// ============================================================================
export async function analyzeAudioBuffer(
  audioBuffer: AudioBuffer,
  title: string,
  source: "demo" | "upload",
  onProgress?: (p: AnalysisProgress) => void
): Promise<AnalysisResult> {
  const t0 = performance.now();
  const sampleRate = audioBuffer.sampleRate;
  const duration = audioBuffer.duration;

  onProgress?.({ stage: "Extrayendo señal Mid (L+R)/2 y forma de onda...", percent: 8 });
  await yieldFrame();

  const mono = extractMidMono(audioBuffer);
  const waveformPeaks = extractWaveformPeaks(mono, 220);

  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const mag = new Float32Array(HALF_FFT);

  // Rule 1: Real Tuning Calibration (±50 cents around 440 Hz)
  onProgress?.({
    stage: "Calibrando afinación real de la grabación (±50 cents / 440 Hz)...",
    percent: 18,
  });
  await yieldFrame();

  const { tuningCents, refA4 } = calibrateTuning(mono, sampleRate, re, im, mag);

  // Rule 2: Peak-Only Harmonic Chromagram (60-1650 Hz) at ~10 Hz resolution
  onProgress?.({
    stage: `Extrayendo picos armónicos limpios (A4 = ${refA4.toFixed(1)} Hz, ${
      tuningCents >= 0 ? `+${Math.round(tuningCents)}` : Math.round(tuningCents)
    } cents)...`,
    percent: 32,
  });
  await yieldFrame();

  const hopSec = duration > 180 ? 0.115 : 0.095;
  const numFineFrames = Math.max(1, Math.floor(duration / hopSec));
  const rawFineFrames: FineChromaFrame[] = new Array(numFineFrames);

  for (let i = 0; i < numFineFrames; i++) {
    const time = (i + 0.5) * hopSec;
    const centerSample = Math.min(mono.length - 1, Math.floor(time * sampleRate));
    computeFftMagnitude(mono, centerSample, re, im, mag);
    const { chroma, bass, energy } = extractPeakChromagramFrame(mag, sampleRate, refA4);
    rawFineFrames[i] = { time, chroma, bass, energy };

    if (i % 140 === 0 && i > 0) {
      const pct = 32 + Math.round((i / numFineFrames) * 34);
      onProgress?.({
        stage: `Filtrando espectro armónico 60–1650 Hz (${Math.round((i / numFineFrames) * 100)}%)...`,
        percent: pct,
      });
      await yieldFrame();
    }
  }

  // Rule 2 (Part B): ~0.65s Temporal Median Filter (anti-vibrato, anti-passing-notes)
  onProgress?.({
    stage: "Aplicando filtro de mediana temporal (0.65s) y descontaminación de sobretonos...",
    percent: 70,
  });
  await yieldFrame();

  const medianFrames = applyTemporalMedianFilter(rawFineFrames, hopSec);

  // Rule 5: Musical BPM Detection (Anti-Double-Time) + Half-Bar Consolidation
  onProgress?.({
    stage: "Normalizando BPM musical y consolidando ventanas de medio compás...",
    percent: 78,
  });
  await yieldFrame();

  const { bpm, beatOffset, beats } = detectMusicalTempoAndBeats(
    mono,
    sampleRate,
    duration,
    medianFrames,
    hopSec
  );
  const halfBarWindows = buildHalfBarWindows(medianFrames, beats, duration);

  // Rule 3: Triad-First Scoring + Strict 7th Occam's Razor Gate
  const rawScoresList = halfBarWindows.map((w) => computeRawChordScores(w));

  // Rule 4: Diatonic Harmonic Fit Key Detection + Strict Functional Harmony Filter
  onProgress?.({
    stage: "Calculando tonalidad por ajuste armónico diatónico y filtro funcional...",
    percent: 88,
  });
  await yieldFrame();

  const key = detectKeyByDiatonicFit(halfBarWindows, rawScoresList);
  const functionalBias = buildFunctionalHarmonyBias(key);

  // Rule 6: Musical Viterbi Decoding + Mandatory Short-Chord Cleanup (>= 2 beats & >= 1.2s)
  onProgress?.({
    stage: "Ejecutando decodificador Viterbi con inercia musical y limpieza final...",
    percent: 95,
  });
  await yieldFrame();

  const { statePath, confidences } = runMusicalViterbi(rawScoresList, functionalBias);
  const chords = cleanAndMergeShortChords(halfBarWindows, statePath, confidences);
  const sections = buildDefaultSections(chords);

  onProgress?.({ stage: "Sincronizando mástil de guitarra y teclado...", percent: 100 });

  return {
    title,
    duration,
    bpm,
    beatOffset,
    beats,
    key,
    chords,
    waveformPeaks,
    sections,
    source,
    engineMode: "BROWSER_HYBRID_DSP",
    analysisMs: Math.round(performance.now() - t0),
  };
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
