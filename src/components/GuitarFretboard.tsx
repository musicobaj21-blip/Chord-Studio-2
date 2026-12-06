import React, { useMemo } from "react";
import { ChevronLeft, ChevronRight, Volume2 } from "lucide-react";
import type {
  ChordQuality,
  FretboardLabelMode,
  NotationSystem,
} from "../types/music";
import {
  GUITAR_OPEN_MIDI,
  GUITAR_OPEN_PC,
  getGuitarVoicings,
} from "../audio/guitarVoicings";
import {
  formatChordName,
  formatNoteName,
  getIntervalForPitchClass,
  mod12,
  simplifyQuality,
} from "../audio/musicTheory";
import { playGuitarNote, strumGuitarVoicing } from "../audio/instrumentSynth";

interface GuitarFretboardProps {
  root: number; // Sounding root (already includes user transpose)
  quality: ChordQuality;
  capoFret: number;
  easyMode: boolean;
  preferFlats: boolean;
  notation: NotationSystem;
  labelMode: FretboardLabelMode;
  leftHanded: boolean;
  voicingIndex: number;
  onVoicingIndexChange: (next: number) => void;
  onNotationChange: (n: NotationSystem) => void;
  onLabelModeChange: (m: FretboardLabelMode) => void;
  onLeftHandedChange: (lh: boolean) => void;
}

const TOTAL_FRETS = 15;
const INLAY_FRETS = [3, 5, 7, 9, 12, 15];
const STRING_THICKNESS = [2.6, 2.2, 1.85, 1.5, 1.15, 0.9]; // index 0=Low E (6th) .. 5=High E (1st)

export const GuitarFretboard: React.FC<GuitarFretboardProps> = ({
  root,
  quality,
  capoFret,
  easyMode,
  preferFlats,
  notation,
  labelMode,
  leftHanded,
  voicingIndex,
  onVoicingIndexChange,
  onNotationChange,
  onLabelModeChange,
  onLeftHandedChange,
}) => {
  const effectiveQuality = easyMode ? simplifyQuality(quality) : quality;
  // Shape root is shifted down by capoFret so guitarist reads open/capo shapes naturally
  const shapeRoot = mod12(root - capoFret);

  const voicings = useMemo(
    () => getGuitarVoicings(shapeRoot, effectiveQuality),
    [shapeRoot, effectiveQuality]
  );

  const safeIndex = voicings.length > 0 ? voicingIndex % voicings.length : 0;
  const activeVoicing = voicings[safeIndex] ?? voicings[0];

  const soundingChordLabel = formatChordName(root, effectiveQuality, {
    notation,
    preferFlats,
  });
  const shapeChordLabel = formatChordName(shapeRoot, effectiveQuality, {
    notation,
    preferFlats,
  });

  // SVG Geometry (1040 x 252)
  const svgW = 1040;
  const svgH = 252;
  const boardTop = 40;
  const boardBottom = 204;
  const boardH = boardBottom - boardTop;
  const marginLeft = 68;
  const marginRight = 32;
  const usableW = svgW - marginLeft - marginRight;

  // Logarithmic-inspired slight fret tapering for realistic neck proportions
  const fretPositions = useMemo(() => {
    const pos: number[] = [0];
    const weights: number[] = [];
    let totalWeight = 0;
    for (let f = 1; f <= TOTAL_FRETS; f++) {
      const w = Math.pow(0.958, f - 1);
      weights.push(w);
      totalWeight += w;
    }
    let acc = 0;
    for (let f = 0; f < TOTAL_FRETS; f++) {
      acc += (weights[f] / totalWeight) * usableW;
      pos.push(acc);
    }
    return pos;
  }, [usableW]);

  // Convert fret offset (0 = nut, 1..15 = fret wire) to SVG X coordinate (supports Left-Handed flip)
  const getFretWireX = (fret: number): number => {
    const rel = fretPositions[fret] ?? 0;
    return leftHanded ? svgW - marginLeft - rel : marginLeft + rel;
  };

  const getFretCenterX = (fret: number): number => {
    if (fret === 0) {
      return leftHanded ? svgW - marginLeft + 24 : marginLeft - 24;
    }
    const x1 = getFretWireX(fret - 1);
    const x2 = getFretWireX(fret);
    return (x1 + x2) * 0.5;
  };

  // String Y: stringIndex 5 (1st High E) at top, stringIndex 0 (6th Low E) at bottom
  const getStringY = (stringIndex: number): number => {
    const visualRow = 5 - stringIndex; // 0 = top (1st), 5 = bottom (6th)
    const padY = 16;
    return boardTop + padY + (visualRow / 5) * (boardH - padY * 2);
  };

  const handleStrum = () => {
    if (activeVoicing) {
      strumGuitarVoicing(activeVoicing, capoFret);
    }
  };

  return (
    <section className="rounded-xl bg-[#0D1017] border border-white/[0.08] p-4 sm:p-5">
      {/* Header Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-sm font-semibold text-white tracking-tight">
            Mástil de Guitarra
          </h3>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="text-[#FF6B1A] font-semibold">
              {capoFret > 0
                ? `${soundingChordLabel} (Forma ${shapeChordLabel} · Capo ${capoFret})`
                : soundingChordLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{activeVoicing?.positionLabel ?? "Abierto"}</span>
          </div>
        </div>

        {/* Interactive Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Voicing Switcher */}
          <div className="flex items-center bg-[#141822] border border-white/[0.08] rounded-lg p-0.5">
            <button
              type="button"
              onClick={() =>
                onVoicingIndexChange(
                  (safeIndex - 1 + voicings.length) % Math.max(1, voicings.length)
                )
              }
              aria-label="Voicing anterior"
              className="p-1.5 text-slate-400 hover:text-white transition-colors rounded-md"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs font-mono tabular-nums text-slate-200 whitespace-nowrap">
              Posición {safeIndex + 1} / {Math.max(1, voicings.length)}
            </span>
            <button
              type="button"
              onClick={() =>
                onVoicingIndexChange((safeIndex + 1) % Math.max(1, voicings.length))
              }
              aria-label="Siguiente voicing"
              className="p-1.5 text-slate-400 hover:text-white transition-colors rounded-md"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Notes vs Degrees Toggle */}
          <div className="flex items-center bg-[#141822] border border-white/[0.08] rounded-lg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onLabelModeChange("notes")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                labelMode === "notes"
                  ? "bg-[#F25100] text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Notas
            </button>
            <button
              type="button"
              onClick={() => onLabelModeChange("degrees")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                labelMode === "degrees"
                  ? "bg-[#F25100] text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Grados
            </button>
          </div>

          {/* American vs Latin Notation */}
          <div className="flex items-center bg-[#141822] border border-white/[0.08] rounded-lg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onNotationChange("american")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                notation === "american"
                  ? "bg-white/12 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              C D E
            </button>
            <button
              type="button"
              onClick={() => onNotationChange("latin")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                notation === "latin"
                  ? "bg-white/12 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Do Re Mi
            </button>
          </div>

          {/* Right / Left Handed */}
          <button
            type="button"
            onClick={() => onLeftHandedChange(!leftHanded)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
              leftHanded
                ? "bg-[#141822] border-[#F25100]/60 text-[#FF6B1A]"
                : "bg-[#141822] border-white/[0.08] text-slate-300 hover:text-white"
            }`}
          >
            {leftHanded ? "Modo Zurdo" : "Modo Diestro"}
          </button>

          {/* Strum Button */}
          <button
            type="button"
            onClick={handleStrum}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F25100] hover:bg-[#FF6B1A] text-white text-xs font-semibold shadow-[0_0_20px_rgba(242,81,0,0.3)] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Rasguear Acorde
          </button>
        </div>
      </div>

      {/* Precision SVG Fretboard */}
      <div className="w-full overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full min-w-[720px] h-auto select-none"
          role="img"
          aria-label={`Diagrama de guitarra para ${soundingChordLabel}`}
        >
          <defs>
            <linearGradient id="rumieWood" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#161922" />
              <stop offset="50%" stopColor="#11131A" />
              <stop offset="100%" stopColor="#0B0D13" />
            </linearGradient>
            <linearGradient id="rumieFretWire" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#525B6E" />
              <stop offset="50%" stopColor="#9DA7BA" />
              <stop offset="100%" stopColor="#3B4252" />
            </linearGradient>
            <linearGradient id="rumieNut" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#D6CFC2" />
              <stop offset="50%" stopColor="#F5F0E6" />
              <stop offset="100%" stopColor="#B8B0A0" />
            </linearGradient>
            <filter id="rumieRootGlow" x="-40%" y="-40%" width="180%" height="180%">
              <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#F25100" floodOpacity="0.65" />
            </filter>
          </defs>

          {/* Rosewood / Ebony Fretboard Slab */}
          <rect
            x={leftHanded ? marginRight : marginLeft}
            y={boardTop}
            width={usableW}
            height={boardH}
            rx={6}
            fill="url(#rumieWood)"
            stroke="rgba(255,255,255,0.09)"
            strokeWidth={1}
          />

          {/* Pearloid Fret Inlays (3, 5, 7, 9, 12 double, 15) */}
          {INLAY_FRETS.map((fret) => {
            const cx = getFretCenterX(fret);
            const midY = boardTop + boardH * 0.5;
            if (fret === 12) {
              return (
                <g key={`inlay-${fret}`} opacity={0.28}>
                  <circle cx={cx} cy={midY - 36} r={5.5} fill="#CBD5E1" />
                  <circle cx={cx} cy={midY + 36} r={5.5} fill="#CBD5E1" />
                </g>
              );
            }
            return (
              <circle
                key={`inlay-${fret}`}
                cx={cx}
                cy={midY}
                r={5.5}
                fill="#CBD5E1"
                opacity={0.24}
              />
            );
          })}

          {/* Metallic Fret Wires (1..15) */}
          {Array.from({ length: TOTAL_FRETS }, (_, idx) => {
            const fret = idx + 1;
            const x = getFretWireX(fret);
            return (
              <line
                key={`wire-${fret}`}
                x1={x}
                y1={boardTop}
                x2={x}
                y2={boardBottom}
                stroke="url(#rumieFretWire)"
                strokeWidth={2.2}
              />
            );
          })}

          {/* Bone Nut or Capo Bar at Fret 0 */}
          <rect
            x={getFretWireX(0) - 3.5}
            y={boardTop - 2}
            width={7}
            height={boardH + 4}
            rx={2}
            fill={capoFret > 0 ? "#F25100" : "url(#rumieNut)"}
          />
          {capoFret > 0 && (
            <text
              x={getFretWireX(0)}
              y={boardTop - 12}
              textAnchor="middle"
              fill="#FF6B1A"
              fontSize={10}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
            >
              CAPO {capoFret}
            </text>
          )}

          {/* Fret Numbers along bottom */}
          {Array.from({ length: TOTAL_FRETS }, (_, idx) => {
            const fret = idx + 1;
            const cx = getFretCenterX(fret);
            const isMarked = INLAY_FRETS.includes(fret);
            return (
              <text
                key={`fnum-${fret}`}
                x={cx}
                y={boardBottom + 24}
                textAnchor="middle"
                fill={isMarked ? "#CBD5E1" : "#64748B"}
                fontSize={11}
                fontWeight={isMarked ? 600 : 400}
                fontFamily="JetBrains Mono, monospace"
              >
                {fret + capoFret}
              </text>
            );
          })}

          {/* 6 Guitar Strings with Graduated Gauges */}
          {[0, 1, 2, 3, 4, 5].map((sIdx) => {
            const y = getStringY(sIdx);
            const isActiveString = activeVoicing?.frets[sIdx] !== null;
            const openPc = mod12(GUITAR_OPEN_PC[sIdx] + capoFret);
            const openLabel = formatNoteName(openPc, notation, preferFlats);
            const labelX = leftHanded ? svgW - 14 : 14;

            return (
              <g key={`str-${sIdx}`}>
                {/* String name label on outer edge */}
                <text
                  x={labelX}
                  y={y + 4}
                  textAnchor="middle"
                  fill="#64748B"
                  fontSize={10}
                  fontWeight={500}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {openLabel}
                </text>
                {/* Actual string wire */}
                <line
                  x1={leftHanded ? marginRight : marginLeft}
                  y1={y}
                  x2={leftHanded ? svgW - marginLeft : svgW - marginRight}
                  y2={y}
                  stroke={isActiveString ? "#94A3B8" : "#334155"}
                  strokeOpacity={isActiveString ? 0.78 : 0.4}
                  strokeWidth={STRING_THICKNESS[sIdx]}
                />
              </g>
            );
          })}

          {/* Curved Barre Bar Indicator when voicing has a barre */}
          {activeVoicing?.barre && (() => {
            const { fret, fromString, toString } = activeVoicing.barre;
            const x = getFretCenterX(fret);
            const yTop = Math.min(getStringY(fromString), getStringY(toString));
            const yBot = Math.max(getStringY(fromString), getStringY(toString));
            return (
              <g>
                <rect
                  x={x - 9}
                  y={yTop - 10}
                  width={18}
                  height={yBot - yTop + 20}
                  rx={9}
                  fill="rgba(242, 81, 0, 0.2)"
                  stroke="rgba(255, 107, 26, 0.72)"
                  strokeWidth={1.6}
                />
              </g>
            );
          })()}

          {/* Voicing Notes, Open (O) and Muted (X) Markers */}
          {activeVoicing &&
            activeVoicing.frets.map((fret, sIdx) => {
              const y = getStringY(sIdx);
              const nutIndicatorX = getFretCenterX(0);

              if (fret === null) {
                // Muted String (X)
                return (
                  <g key={`mute-${sIdx}`}>
                    <text
                      x={nutIndicatorX}
                      y={y + 4.5}
                      textAnchor="middle"
                      fill="#64748B"
                      fontSize={13}
                      fontWeight={700}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      ×
                    </text>
                  </g>
                );
              }

              const soundingMidi = GUITAR_OPEN_MIDI[sIdx] + fret + capoFret;
              const soundingPc = mod12(soundingMidi);
              const interval = getIntervalForPitchClass(
                soundingPc,
                root,
                effectiveQuality
              );
              const role = interval?.role ?? (soundingPc === root ? "root" : "chord");

              const fillColor =
                role === "root"
                  ? "#F25100"
                  : role === "tension"
                  ? "#F59E0B"
                  : "#10B981";
              const textColor = role === "root" ? "#FFFFFF" : "#06070A";

              const displayText =
                labelMode === "degrees"
                  ? interval?.degree ?? "1"
                  : formatNoteName(soundingPc, notation, preferFlats);

              if (fret === 0) {
                // Open String (O) with colored ring
                return (
                  <g
                    key={`open-${sIdx}`}
                    className="cursor-pointer"
                    onClick={() => playGuitarNote(soundingMidi)}
                  >
                    <circle
                      cx={nutIndicatorX}
                      cy={y}
                      r={10.5}
                      fill={role === "root" ? "#F25100" : "#0D1017"}
                      stroke={fillColor}
                      strokeWidth={2}
                      filter={role === "root" ? "url(#rumieRootGlow)" : undefined}
                    />
                    <text
                      x={nutIndicatorX}
                      y={y + 3.5}
                      textAnchor="middle"
                      fill={role === "root" ? "#FFFFFF" : fillColor}
                      fontSize={displayText.length > 2 ? 8 : 9.5}
                      fontWeight={700}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {displayText}
                    </text>
                  </g>
                );
              }

              // Fretted Note Dot
              const cx = getFretCenterX(fret);
              return (
                <g
                  key={`dot-${sIdx}-${fret}`}
                  className="cursor-pointer"
                  onClick={() => playGuitarNote(soundingMidi)}
                >
                  <circle
                    cx={cx}
                    cy={y}
                    r={12.5}
                    fill={fillColor}
                    stroke="#06070A"
                    strokeWidth={1.6}
                    filter={role === "root" ? "url(#rumieRootGlow)" : undefined}
                  />
                  <text
                    x={cx}
                    y={y + 3.8}
                    textAnchor="middle"
                    fill={textColor}
                    fontSize={displayText.length > 2 ? 8.5 : 10}
                    fontWeight={800}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {displayText}
                  </text>
                </g>
              );
            })}
        </svg>
      </div>

      {/* Minimal Legend Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-2 border-t border-white/[0.06] text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F25100]" />
            Tónica (1)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
            Tríada (3ª / 5ª)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" />
            Séptimas y tensiones
          </span>
        </div>
        <span className="text-slate-500">
          Haz clic en cualquier nota del mástil para escucharla
        </span>
      </div>
    </section>
  );
};
