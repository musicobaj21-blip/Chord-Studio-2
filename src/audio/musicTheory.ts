import type {
  CapoSuggestion,
  ChordEvent,
  ChordQuality,
  DetectedKey,
  NotationSystem,
} from "../types/music";

const AMERICAN_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const AMERICAN_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

const LATIN_SHARP = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
const LATIN_FLAT = ["Do", "Reb", "Re", "Mib", "Mi", "Fa", "Solb", "Sol", "Lab", "La", "Sib", "Si"];

// Pitch classes that are musically preferred as flats in standard jazz/pop charts
const PREFER_FLAT_KEYS = new Set([1, 3, 5, 8, 10]); // Db, Eb, F, Ab, Bb

export function mod12(n: number): number {
  return ((n % 12) + 12) % 12;
}

export function formatNoteName(
  pitchClass: number,
  notation: NotationSystem = "american",
  preferFlats = false
): string {
  const pc = mod12(pitchClass);
  if (notation === "latin") {
    return preferFlats ? LATIN_FLAT[pc] : LATIN_SHARP[pc];
  }
  return preferFlats ? AMERICAN_FLAT[pc] : AMERICAN_SHARP[pc];
}

export function shouldPreferFlats(key?: DetectedKey, transpose = 0): boolean {
  if (!key) return false;
  const transposedKeyRoot = mod12(key.root + transpose);
  if (key.mode === "minor") {
    // Minor flat keys: Dm (2), Gm (7), Cm (0), Fm (5), Bbm (10), Ebm (3)
    return new Set([0, 2, 3, 5, 7, 10]).has(transposedKeyRoot);
  }
  return PREFER_FLAT_KEYS.has(transposedKeyRoot);
}

export function simplifyQuality(quality: ChordQuality): ChordQuality {
  switch (quality) {
    case "maj":
    case "7":
    case "maj7":
    case "sus4":
      return "maj";
    case "min":
    case "m7":
    case "m7b5":
    case "dim":
      return "min";
  }
}

export function getQualitySuffix(quality: ChordQuality): string {
  switch (quality) {
    case "maj":
      return "";
    case "min":
      return "m";
    case "7":
      return "7";
    case "maj7":
      return "Maj7";
    case "m7":
      return "m7";
    case "m7b5":
      return "m7b5";
    case "dim":
      return "dim";
    case "sus4":
      return "sus4";
  }
}

export function formatChordName(
  root: number,
  quality: ChordQuality,
  options?: {
    notation?: NotationSystem;
    easyMode?: boolean;
    preferFlats?: boolean;
    bass?: number;
    showSlashBass?: boolean;
  }
): string {
  const notation = options?.notation ?? "american";
  const effectiveQuality = options?.easyMode ? simplifyQuality(quality) : quality;
  const preferFlats =
    options?.preferFlats ?? new Set([1, 3, 8, 10]).has(mod12(root));

  const rootStr = formatNoteName(root, notation, preferFlats);
  const suffix = getQualitySuffix(effectiveQuality);

  if (
    options?.showSlashBass &&
    options.bass !== undefined &&
    mod12(options.bass) !== mod12(root) &&
    !options.easyMode
  ) {
    const bassStr = formatNoteName(options.bass, notation, preferFlats);
    return `${rootStr}${suffix}/${bassStr}`;
  }
  return `${rootStr}${suffix}`;
}

export function formatKeyLabel(
  key: DetectedKey,
  transpose = 0,
  notation: NotationSystem = "american"
): string {
  const root = mod12(key.root + transpose);
  const preferFlats = shouldPreferFlats(key, transpose);
  const note = formatNoteName(root, notation, preferFlats);
  const modeLabel = key.mode === "major" ? "Mayor" : "Menor";
  return `${note} ${modeLabel}`;
}

export interface ChordIntervalInfo {
  semitones: number;
  degree: string;
  role: "root" | "chord" | "tension";
}

export function getChordIntervals(quality: ChordQuality): ChordIntervalInfo[] {
  switch (quality) {
    case "maj":
      return [
        { semitones: 0, degree: "1", role: "root" },
        { semitones: 4, degree: "3", role: "chord" },
        { semitones: 7, degree: "5", role: "chord" },
      ];
    case "min":
      return [
        { semitones: 0, degree: "1", role: "root" },
        { semitones: 3, degree: "b3", role: "chord" },
        { semitones: 7, degree: "5", role: "chord" },
      ];
    case "7":
      return [
        { semitones: 0, degree: "1", role: "root" },
        { semitones: 4, degree: "3", role: "chord" },
        { semitones: 7, degree: "5", role: "chord" },
        { semitones: 10, degree: "b7", role: "tension" },
      ];
    case "maj7":
      return [
        { semitones: 0, degree: "1", role: "root" },
        { semitones: 4, degree: "3", role: "chord" },
        { semitones: 7, degree: "5", role: "chord" },
        { semitones: 11, degree: "7", role: "tension" },
      ];
    case "m7":
      return [
        { semitones: 0, degree: "1", role: "root" },
        { semitones: 3, degree: "b3", role: "chord" },
        { semitones: 7, degree: "5", role: "chord" },
        { semitones: 10, degree: "b7", role: "tension" },
      ];
    case "m7b5":
      return [
        { semitones: 0, degree: "1", role: "root" },
        { semitones: 3, degree: "b3", role: "chord" },
        { semitones: 6, degree: "b5", role: "tension" },
        { semitones: 10, degree: "b7", role: "tension" },
      ];
    case "dim":
      return [
        { semitones: 0, degree: "1", role: "root" },
        { semitones: 3, degree: "b3", role: "chord" },
        { semitones: 6, degree: "b5", role: "tension" },
      ];
    case "sus4":
      return [
        { semitones: 0, degree: "1", role: "root" },
        { semitones: 5, degree: "4", role: "tension" },
        { semitones: 7, degree: "5", role: "chord" },
      ];
  }
}

export function getIntervalForPitchClass(
  pitchClass: number,
  root: number,
  quality: ChordQuality
): ChordIntervalInfo | undefined {
  const semi = mod12(pitchClass - root);
  return getChordIntervals(quality).find((item) => item.semitones === semi);
}

/**
 * Generates an ergonomic 2-hand Piano Voicing across 3 octaves (C2=36 to B4=71):
 * - Left Hand (C2-B2, MIDI 36-47): Root or slash bass note
 * - Right Hand (C3-B4, MIDI 48-71): Compact, musical root/close voicing centered around C3-G4
 */
export interface PianoVoicing {
  leftBassMidi: number;
  rightMidis: Array<{
    midi: number;
    pitchClass: number;
    degree: string;
    role: "root" | "chord" | "tension";
  }>;
}

export function getPianoVoicing(
  root: number,
  quality: ChordQuality,
  bass?: number
): PianoVoicing {
  const r = mod12(root);
  const b = bass !== undefined ? mod12(bass) : r;
  // Left hand strictly in C2 (36) .. B2 (47)
  const leftBassMidi = 36 + b;

  // Right hand starts in C3 (48) .. B3 (59), keeping voicing compact inside C3..B4 (48..71)
  const intervals = getChordIntervals(quality);
  const baseMidi = 48 + r; // C3..B3

  const rightMidis = intervals.map((info) => {
    let midi = baseMidi + info.semitones;
    // Keep right hand comfortably within C3 (48) to B4 (71)
    if (midi > 71) midi -= 12;
    if (midi < 48) midi += 12;
    return {
      midi,
      pitchClass: mod12(midi),
      degree: info.degree,
      role: info.role,
    };
  });

  rightMidis.sort((a, bItem) => a.midi - bItem.midi);

  return { leftBassMidi, rightMidis };
}

/**
 * Smart Capo Calculator:
 * Evaluates capo frets 0..9 against the unique chords in the song (with current transpose applied)
 * and ranks which capo yields the easiest open-guitar chords (G, C, D, Em, Am, E, A, Dm).
 */
const OPEN_FRIENDLY_SCORES: Record<string, number> = {
  "0:maj": 10, // C
  "2:maj": 10, // D
  "4:maj": 10, // E
  "7:maj": 10, // G
  "9:maj": 10, // A
  "2:min": 10, // Dm
  "4:min": 10, // Em
  "9:min": 10, // Am
  "0:maj7": 9, // CMaj7
  "5:maj7": 8.5, // FMaj7 (easy open!)
  "7:maj7": 8.5, // GMaj7
  "2:maj7": 9, // DMaj7
  "9:maj7": 9, // AMaj7
  "2:m7": 9.5, // Dm7
  "4:m7": 10, // Em7
  "9:m7": 10, // Am7
  "7:7": 9.5, // G7
  "2:7": 9.5, // D7
  "4:7": 10, // E7
  "9:7": 9.5, // A7
  "0:7": 8.5, // C7
  "11:7": 8, // B7 open
  "2:sus4": 9.5,
  "9:sus4": 9.5,
  "4:sus4": 9.5,
  "7:sus4": 8.5,
  "0:sus4": 8,
  "5:maj": 6, // F barre (playable)
  "11:min": 5.5, // Bm barre
  "11:m7b5": 7.5, // Bm7b5 open-ish
};

export function calculateCapoSuggestions(
  chords: ChordEvent[],
  transpose: number,
  easyMode: boolean,
  notation: NotationSystem
): CapoSuggestion[] {
  if (chords.length === 0) return [];

  // Count frequency of unique chords in the song
  const freqMap = new Map<string, { root: number; quality: ChordQuality; weight: number }>();
  for (const ch of chords) {
    const tRoot = mod12(ch.root + transpose);
    const q = easyMode ? simplifyQuality(ch.quality) : ch.quality;
    const key = `${tRoot}:${q}`;
    const existing = freqMap.get(key);
    if (existing) {
      existing.weight += ch.durationBeats;
    } else {
      freqMap.set(key, { root: tRoot, quality: q, weight: ch.durationBeats });
    }
  }

  const uniqueList = Array.from(freqMap.values()).sort((a, b) => b.weight - a.weight);
  const totalWeight = uniqueList.reduce((acc, item) => acc + item.weight, 0) || 1;
  const originalSample = uniqueList
    .slice(0, 4)
    .map((u) => formatChordName(u.root, u.quality, { notation }));

  const results: CapoSuggestion[] = [];

  for (let capoFret = 0; capoFret <= 9; capoFret++) {
    let weightedScore = 0;
    let easyWeight = 0;

    for (const u of uniqueList) {
      // With capo on fret N, guitarist plays chord shape N semitones LOWER
      const shapeRoot = mod12(u.root - capoFret);
      const shapeKey = `${shapeRoot}:${u.quality}`;
      const baseScore = OPEN_FRIENDLY_SCORES[shapeKey] ?? 3.2;
      weightedScore += baseScore * u.weight;
      if (baseScore >= 8) {
        easyWeight += u.weight;
      }
    }

    // Slight preference for lower capo frets when scores tie (frets 0-5 sound fullest)
    const fretComfortPenalty = capoFret > 5 ? (capoFret - 5) * 0.32 : capoFret * 0.08;
    const avgScore = weightedScore / totalWeight - fretComfortPenalty;
    const sampleChords = uniqueList
      .slice(0, 4)
      .map((u) => formatChordName(mod12(u.root - capoFret), u.quality, { notation }));

    results.push({
      capoFret,
      score: Math.round(avgScore * 10) / 10,
      sampleChords,
      originalSample,
      easyRatio: easyWeight / totalWeight,
    });
  }

  return results.sort((a, b) => b.score - a.score);
}

export function formatTimeMMSS(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}
