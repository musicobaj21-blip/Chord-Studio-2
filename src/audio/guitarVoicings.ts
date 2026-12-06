import type { ChordQuality, GuitarVoicing } from "../types/music";
import { mod12 } from "./musicTheory";

// Standard guitar tuning MIDI numbers: E2(40), A2(45), D3(50), G3(55), B3(59), E4(64)
export const GUITAR_OPEN_MIDI = [40, 45, 50, 55, 59, 64] as const;
export const GUITAR_OPEN_PC = [4, 9, 2, 7, 11, 4] as const;

interface RawShape {
  name: string;
  frets: (number | null)[]; // relative to root or absolute if open
  fingers: (number | null)[];
  barre?: { offset: number; fromString: number; toString: number };
}

// Curated Open-Position Guitar Voicings (key: `${rootPc}:${quality}`)
const OPEN_VOICINGS: Record<string, GuitarVoicing[]> = {
  // C chords (root = 0)
  "0:maj": [
    {
      id: "C-open",
      name: "Abierto (Forma C)",
      positionLabel: "Posición Abierta",
      frets: [null, 3, 2, 0, 1, 0],
      fingers: [null, 3, 2, 0, 1, 0],
      baseFret: 1,
    },
  ],
  "0:maj7": [
    {
      id: "Cmaj7-open",
      name: "Abierto (CMaj7)",
      positionLabel: "Posición Abierta",
      frets: [null, 3, 2, 0, 0, 0],
      fingers: [null, 3, 2, 0, 0, 0],
      baseFret: 1,
    },
  ],
  "0:7": [
    {
      id: "C7-open",
      name: "Abierto (C7)",
      positionLabel: "Posición Abierta",
      frets: [null, 3, 2, 3, 1, 0],
      fingers: [null, 3, 2, 4, 1, 0],
      baseFret: 1,
    },
  ],
  "0:sus4": [
    {
      id: "Csus4-open",
      name: "Abierto (Csus4)",
      positionLabel: "Posición Abierta",
      frets: [null, 3, 3, 0, 1, 1],
      fingers: [null, 3, 4, 0, 1, 1],
      baseFret: 1,
    },
  ],

  // D chords (root = 2)
  "2:maj": [
    {
      id: "D-open",
      name: "Abierto (Forma D)",
      positionLabel: "Posición Abierta",
      frets: [null, null, 0, 2, 3, 2],
      fingers: [null, null, 0, 1, 3, 2],
      baseFret: 1,
    },
  ],
  "2:min": [
    {
      id: "Dm-open",
      name: "Abierto (Dm)",
      positionLabel: "Posición Abierta",
      frets: [null, null, 0, 2, 3, 1],
      fingers: [null, null, 0, 2, 3, 1],
      baseFret: 1,
    },
  ],
  "2:7": [
    {
      id: "D7-open",
      name: "Abierto (D7)",
      positionLabel: "Posición Abierta",
      frets: [null, null, 0, 2, 1, 2],
      fingers: [null, null, 0, 2, 1, 3],
      baseFret: 1,
    },
  ],
  "2:maj7": [
    {
      id: "Dmaj7-open",
      name: "Abierto (DMaj7)",
      positionLabel: "Posición Abierta",
      frets: [null, null, 0, 2, 2, 2],
      fingers: [null, null, 0, 1, 1, 1],
      baseFret: 1,
      barre: { fret: 2, fromString: 3, toString: 5 },
    },
  ],
  "2:m7": [
    {
      id: "Dm7-open",
      name: "Abierto (Dm7)",
      positionLabel: "Posición Abierta",
      frets: [null, null, 0, 2, 1, 1],
      fingers: [null, null, 0, 2, 1, 1],
      baseFret: 1,
      barre: { fret: 1, fromString: 4, toString: 5 },
    },
  ],
  "2:m7b5": [
    {
      id: "Dm7b5-open",
      name: "Abierto (Dm7b5)",
      positionLabel: "Posición Abierta",
      frets: [null, null, 0, 1, 1, 1],
      fingers: [null, null, 0, 1, 1, 1],
      baseFret: 1,
      barre: { fret: 1, fromString: 3, toString: 5 },
    },
  ],
  "2:dim": [
    {
      id: "Ddim-open",
      name: "Abierto (Ddim)",
      positionLabel: "Posición Abierta",
      frets: [null, null, 0, 1, 3, 1],
      fingers: [null, null, 0, 1, 3, 2],
      baseFret: 1,
    },
  ],
  "2:sus4": [
    {
      id: "Dsus4-open",
      name: "Abierto (Dsus4)",
      positionLabel: "Posición Abierta",
      frets: [null, null, 0, 2, 3, 3],
      fingers: [null, null, 0, 1, 2, 3],
      baseFret: 1,
    },
  ],

  // E chords (root = 4)
  "4:maj": [
    {
      id: "E-open",
      name: "Abierto (Forma E)",
      positionLabel: "Posición Abierta",
      frets: [0, 2, 2, 1, 0, 0],
      fingers: [0, 2, 3, 1, 0, 0],
      baseFret: 1,
    },
  ],
  "4:min": [
    {
      id: "Em-open",
      name: "Abierto (Em)",
      positionLabel: "Posición Abierta",
      frets: [0, 2, 2, 0, 0, 0],
      fingers: [0, 2, 3, 0, 0, 0],
      baseFret: 1,
    },
  ],
  "4:7": [
    {
      id: "E7-open",
      name: "Abierto (E7)",
      positionLabel: "Posición Abierta",
      frets: [0, 2, 0, 1, 0, 0],
      fingers: [0, 2, 0, 1, 0, 0],
      baseFret: 1,
    },
  ],
  "4:maj7": [
    {
      id: "Emaj7-open",
      name: "Abierto (EMaj7)",
      positionLabel: "Posición Abierta",
      frets: [0, 2, 1, 1, 0, 0],
      fingers: [0, 3, 1, 2, 0, 0],
      baseFret: 1,
    },
  ],
  "4:m7": [
    {
      id: "Em7-open",
      name: "Abierto (Em7)",
      positionLabel: "Posición Abierta",
      frets: [0, 2, 0, 0, 0, 0],
      fingers: [0, 2, 0, 0, 0, 0],
      baseFret: 1,
    },
  ],
  "4:m7b5": [
    {
      id: "Em7b5-open",
      name: "Abierto (Em7b5)",
      positionLabel: "Posición Abierta",
      frets: [0, 1, 0, 0, 3, 0],
      fingers: [0, 1, 0, 0, 3, 0],
      baseFret: 1,
    },
  ],
  "4:sus4": [
    {
      id: "Esus4-open",
      name: "Abierto (Esus4)",
      positionLabel: "Posición Abierta",
      frets: [0, 2, 2, 2, 0, 0],
      fingers: [0, 1, 2, 3, 0, 0],
      baseFret: 1,
    },
  ],

  // F chords (root = 5)
  "5:maj7": [
    {
      id: "Fmaj7-open",
      name: "Abierto (FMaj7)",
      positionLabel: "Posición Abierta",
      frets: [null, null, 3, 2, 1, 0],
      fingers: [null, null, 3, 2, 1, 0],
      baseFret: 1,
    },
  ],

  // G chords (root = 7)
  "7:maj": [
    {
      id: "G-open",
      name: "Abierto (Forma G)",
      positionLabel: "Posición Abierta",
      frets: [3, 2, 0, 0, 0, 3],
      fingers: [2, 1, 0, 0, 0, 3],
      baseFret: 1,
    },
  ],
  "7:7": [
    {
      id: "G7-open",
      name: "Abierto (G7)",
      positionLabel: "Posición Abierta",
      frets: [3, 2, 0, 0, 0, 1],
      fingers: [3, 2, 0, 0, 0, 1],
      baseFret: 1,
    },
  ],
  "7:maj7": [
    {
      id: "Gmaj7-open",
      name: "Abierto (GMaj7)",
      positionLabel: "Posición Abierta",
      frets: [3, 2, 0, 0, 0, 2],
      fingers: [3, 1, 0, 0, 0, 2],
      baseFret: 1,
    },
  ],
  "7:sus4": [
    {
      id: "Gsus4-open",
      name: "Abierto (Gsus4)",
      positionLabel: "Posición Abierta",
      frets: [3, 3, 0, 0, 1, 3],
      fingers: [2, 3, 0, 0, 1, 4],
      baseFret: 1,
    },
  ],

  // A chords (root = 9)
  "9:maj": [
    {
      id: "A-open",
      name: "Abierto (Forma A)",
      positionLabel: "Posición Abierta",
      frets: [null, 0, 2, 2, 2, 0],
      fingers: [null, 0, 1, 2, 3, 0],
      baseFret: 1,
    },
  ],
  "9:min": [
    {
      id: "Am-open",
      name: "Abierto (Am)",
      positionLabel: "Posición Abierta",
      frets: [null, 0, 2, 2, 1, 0],
      fingers: [null, 0, 2, 3, 1, 0],
      baseFret: 1,
    },
  ],
  "9:7": [
    {
      id: "A7-open",
      name: "Abierto (A7)",
      positionLabel: "Posición Abierta",
      frets: [null, 0, 2, 0, 2, 0],
      fingers: [null, 0, 1, 0, 2, 0],
      baseFret: 1,
    },
  ],
  "9:maj7": [
    {
      id: "Amaj7-open",
      name: "Abierto (AMaj7)",
      positionLabel: "Posición Abierta",
      frets: [null, 0, 2, 1, 2, 0],
      fingers: [null, 0, 2, 1, 3, 0],
      baseFret: 1,
    },
  ],
  "9:m7": [
    {
      id: "Am7-open",
      name: "Abierto (Am7)",
      positionLabel: "Posición Abierta",
      frets: [null, 0, 2, 0, 1, 0],
      fingers: [null, 0, 2, 0, 1, 0],
      baseFret: 1,
    },
  ],
  "9:m7b5": [
    {
      id: "Am7b5-open",
      name: "Abierto (Am7b5)",
      positionLabel: "Posición Abierta",
      frets: [null, 0, 1, 0, 1, 0],
      fingers: [null, 0, 1, 0, 2, 0],
      baseFret: 1,
    },
  ],
  "9:sus4": [
    {
      id: "Asus4-open",
      name: "Abierto (Asus4)",
      positionLabel: "Posición Abierta",
      frets: [null, 0, 2, 2, 3, 0],
      fingers: [null, 0, 1, 2, 3, 0],
      baseFret: 1,
    },
  ],

  // B chords (root = 11)
  "11:7": [
    {
      id: "B7-open",
      name: "Abierto (B7)",
      positionLabel: "Posición Abierta",
      frets: [null, 2, 1, 2, 0, 2],
      fingers: [null, 2, 1, 3, 0, 4],
      baseFret: 1,
    },
  ],
  "11:m7b5": [
    {
      id: "Bm7b5-open",
      name: "Posición 1 (Bm7b5)",
      positionLabel: "Traste 2 (Cuerda 5)",
      frets: [null, 2, 3, 2, 3, null],
      fingers: [null, 1, 3, 2, 4, null],
      baseFret: 2,
    },
  ],
};

// ============================================================================
// Algorithmic CAGED Movable Templates (6th-string E-shape, 5th-string A-shape, 4th-string D-shape)
// ============================================================================
const E_STRING_SHAPES: Record<ChordQuality, RawShape> = {
  maj: {
    name: "Cejilla Forma E",
    frets: [0, 2, 2, 1, 0, 0],
    fingers: [1, 3, 4, 2, 1, 1],
    barre: { offset: 0, fromString: 0, toString: 5 },
  },
  min: {
    name: "Cejilla Forma Em",
    frets: [0, 2, 2, 0, 0, 0],
    fingers: [1, 3, 4, 1, 1, 1],
    barre: { offset: 0, fromString: 0, toString: 5 },
  },
  "7": {
    name: "Cejilla Forma E7",
    frets: [0, 2, 0, 1, 0, 0],
    fingers: [1, 3, 1, 2, 1, 1],
    barre: { offset: 0, fromString: 0, toString: 5 },
  },
  maj7: {
    name: "Jazz Forma E (Maj7)",
    frets: [0, null, 1, 1, 0, null],
    fingers: [1, null, 3, 4, 2, null],
  },
  m7: {
    name: "Cejilla Forma Em7",
    frets: [0, 2, 0, 0, 0, 0],
    fingers: [1, 3, 1, 1, 1, 1],
    barre: { offset: 0, fromString: 0, toString: 5 },
  },
  m7b5: {
    name: "Semidisminuido (Cuerda 6)",
    frets: [0, null, 0, 0, -1, null],
    fingers: [2, null, 3, 4, 1, null],
  },
  dim: {
    name: "Disminuido (Cuerda 6)",
    frets: [0, null, -1, 0, -1, null],
    fingers: [2, null, 1, 3, 1, null],
  },
  sus4: {
    name: "Cejilla Forma Esus4",
    frets: [0, 2, 2, 2, 0, 0],
    fingers: [1, 2, 3, 4, 1, 1],
    barre: { offset: 0, fromString: 0, toString: 5 },
  },
};

const A_STRING_SHAPES: Record<ChordQuality, RawShape> = {
  maj: {
    name: "Cejilla Forma A",
    frets: [null, 0, 2, 2, 2, 0],
    fingers: [null, 1, 3, 3, 3, 1],
    barre: { offset: 0, fromString: 1, toString: 5 },
  },
  min: {
    name: "Cejilla Forma Am",
    frets: [null, 0, 2, 2, 1, 0],
    fingers: [null, 1, 3, 4, 2, 1],
    barre: { offset: 0, fromString: 1, toString: 5 },
  },
  "7": {
    name: "Cejilla Forma A7",
    frets: [null, 0, 2, 0, 2, 0],
    fingers: [null, 1, 3, 1, 4, 1],
    barre: { offset: 0, fromString: 1, toString: 5 },
  },
  maj7: {
    name: "Cejilla Forma AMaj7",
    frets: [null, 0, 2, 1, 2, 0],
    fingers: [null, 1, 3, 2, 4, 1],
    barre: { offset: 0, fromString: 1, toString: 5 },
  },
  m7: {
    name: "Cejilla Forma Am7",
    frets: [null, 0, 2, 0, 1, 0],
    fingers: [null, 1, 3, 1, 2, 1],
    barre: { offset: 0, fromString: 1, toString: 5 },
  },
  m7b5: {
    name: "Semidisminuido (Cuerda 5)",
    frets: [null, 0, 1, 0, 1, null],
    fingers: [null, 1, 3, 2, 4, null],
  },
  dim: {
    name: "Disminuido (Cuerda 5)",
    frets: [null, 0, 1, 2, 1, null],
    fingers: [null, 1, 2, 4, 3, null],
  },
  sus4: {
    name: "Cejilla Forma Asus4",
    frets: [null, 0, 2, 2, 3, 0],
    fingers: [null, 1, 2, 3, 4, 1],
    barre: { offset: 0, fromString: 1, toString: 5 },
  },
};

const D_STRING_SHAPES: Record<ChordQuality, RawShape> = {
  maj: {
    name: "Forma D Aguda",
    frets: [null, null, 0, 2, 3, 2],
    fingers: [null, null, 1, 2, 4, 3],
  },
  min: {
    name: "Forma Dm Aguda",
    frets: [null, null, 0, 2, 3, 1],
    fingers: [null, null, 1, 3, 4, 2],
  },
  "7": {
    name: "Forma D7 Aguda",
    frets: [null, null, 0, 2, 1, 2],
    fingers: [null, null, 1, 3, 2, 4],
  },
  maj7: {
    name: "Forma DMaj7 Aguda",
    frets: [null, null, 0, 2, 2, 2],
    fingers: [null, null, 1, 2, 3, 4],
  },
  m7: {
    name: "Forma Dm7 Aguda",
    frets: [null, null, 0, 2, 1, 1],
    fingers: [null, null, 1, 4, 2, 2],
    barre: { offset: 1, fromString: 4, toString: 5 },
  },
  m7b5: {
    name: "Forma Dm7b5 Aguda",
    frets: [null, null, 0, 1, 1, 1],
    fingers: [null, null, 1, 2, 3, 4],
  },
  dim: {
    name: "Forma Ddim Aguda",
    frets: [null, null, 0, 1, 3, 1],
    fingers: [null, null, 1, 2, 4, 3],
  },
  sus4: {
    name: "Forma Dsus4 Aguda",
    frets: [null, null, 0, 2, 3, 3],
    fingers: [null, null, 1, 2, 3, 4],
  },
};

function instantiateMovable(
  raw: RawShape,
  rootFret: number,
  idPrefix: string
): GuitarVoicing | null {
  const frets = raw.frets.map((f) => (f === null ? null : f + rootFret));
  // Ensure all fretted notes lie cleanly within frets 1..15 (or 0 for open)
  const numericFrets = frets.filter((f): f is number => f !== null);
  const minFret = Math.min(...numericFrets);
  const maxFret = Math.max(...numericFrets);
  if (minFret < 1 || maxFret > 15) return null;

  return {
    id: `${idPrefix}-f${rootFret}`,
    name: raw.name,
    positionLabel: `Traste ${minFret}`,
    frets,
    fingers: raw.fingers,
    baseFret: minFret,
    barre: raw.barre
      ? {
          fret: rootFret + raw.barre.offset,
          fromString: raw.barre.fromString,
          toString: raw.barre.toString,
        }
      : undefined,
  };
}

/**
 * Returns 3 distinct, ergonomic, playable guitar voicings for any (root, quality)
 * covering Open Position + CAGED barre positions from fret 1 to 12.
 */
export function getGuitarVoicings(
  root: number,
  quality: ChordQuality
): GuitarVoicing[] {
  const r = mod12(root);
  const candidates: GuitarVoicing[] = [];

  // 1. Curated open position if available
  const openList = OPEN_VOICINGS[`${r}:${quality}`];
  if (openList) {
    candidates.push(...openList);
  }

  // 2. E-shape on 6th string (open E = pc 4)
  let eFret = mod12(r - 4);
  if (eFret === 0) eFret = 12;
  const eVoicing = instantiateMovable(E_STRING_SHAPES[quality], eFret, `E-${r}-${quality}`);
  if (eVoicing) candidates.push(eVoicing);

  // 3. A-shape on 5th string (open A = pc 9)
  let aFret = mod12(r - 9);
  if (aFret === 0) aFret = 12;
  const aVoicing = instantiateMovable(A_STRING_SHAPES[quality], aFret, `A-${r}-${quality}`);
  if (aVoicing) candidates.push(aVoicing);

  // 4. D-shape on 4th string (open D = pc 2)
  let dFret = mod12(r - 2);
  if (dFret === 0) dFret = 12;
  const dVoicing = instantiateMovable(D_STRING_SHAPES[quality], dFret, `D-${r}-${quality}`);
  if (dVoicing) candidates.push(dVoicing);

  // Deduplicate identical fret arrays & sort from lowest position up the neck
  const seen = new Set<string>();
  const unique: GuitarVoicing[] = [];
  for (const v of candidates) {
    const sig = v.frets.map((f) => (f === null ? "x" : f)).join("-");
    if (!seen.has(sig)) {
      seen.add(sig);
      unique.push(v);
    }
  }

  unique.sort((a, b) => {
    // Open voicings first
    const aOpen = a.frets.some((f) => f === 0) ? 0 : 1;
    const bOpen = b.frets.some((f) => f === 0) ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return a.baseFret - b.baseFret;
  });

  return unique.slice(0, 3);
}

/**
 * Returns the exact MIDI notes sounded by a GuitarVoicing (respecting optional Capo offset)
 */
export function getGuitarVoicingMidiNotes(
  voicing: GuitarVoicing,
  capoFret = 0
): number[] {
  const notes: number[] = [];
  for (let s = 0; s < 6; s++) {
    const f = voicing.frets[s];
    if (f !== null) {
      notes.push(GUITAR_OPEN_MIDI[s] + f + capoFret);
    }
  }
  return notes;
}
