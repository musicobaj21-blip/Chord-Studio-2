export type ChordQuality =
  | "maj"
  | "min"
  | "7"
  | "maj7"
  | "m7"
  | "m7b5"
  | "dim"
  | "sus4";

export type NotationSystem = "american" | "latin";
export type FretboardLabelMode = "notes" | "degrees";
export type InstrumentView = "guitar" | "piano" | "dual";
export type AdapterMode = "BROWSER_HYBRID_DSP" | "VPS_PYTHON_MIR_API";
export type CurrencyCode = "CLP" | "USD";

export interface ChordEvent {
  id: string;
  root: number; // 0 = C ... 11 = B
  quality: ChordQuality;
  bass: number; // 0..11 detected fundamental bass pitch class
  startTime: number; // seconds
  endTime: number; // seconds
  startBeat: number;
  durationBeats: number;
  barIndex: number; // 0-indexed measure
  beatInBar: number; // 0..3
  confidence: number; // 0..1
  section?: string;
}

export interface DetectedKey {
  root: number;
  mode: "major" | "minor";
  confidence: number;
}

export interface SongSection {
  label: string;
  startBar: number;
  endBar: number;
  startTime: number;
  tip?: string;
}

export interface AnalysisResult {
  title: string;
  duration: number;
  bpm: number;
  beatOffset: number;
  beats: number[];
  key: DetectedKey;
  chords: ChordEvent[];
  waveformPeaks: number[];
  sections: SongSection[];
  source: "demo" | "upload";
  engineMode: AdapterMode;
  analysisMs: number;
}

export interface GuitarVoicing {
  id: string;
  name: string;
  positionLabel: string;
  frets: (number | null)[]; // index 0 = 6th string (Low E), index 5 = 1st string (High E)
  fingers: (number | null)[];
  baseFret: number;
  barre?: {
    fret: number;
    fromString: number; // 0..5
    toString: number; // 0..5
  };
}

export interface CapoSuggestion {
  capoFret: number;
  score: number;
  sampleChords: string[];
  originalSample: string[];
  easyRatio: number;
}

export interface UserAccessState {
  unlocked: boolean;
  planId: "free" | "single" | "month_1" | "month_3" | "annual" | "admin_test";
  planLabel: string;
  previewLimitSec: number;
  expiresAt?: string;
}

export interface AnalysisProgress {
  stage: string;
  percent: number;
}

export interface PracticeMix {
  songVolume: number; // 0..1
  chordGuideVolume: number; // 0..1
  metronomeVolume: number; // 0..1
}
