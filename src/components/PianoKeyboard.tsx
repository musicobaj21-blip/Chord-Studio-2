import React, { useMemo } from "react";
import { Volume2 } from "lucide-react";
import type {
  ChordQuality,
  FretboardLabelMode,
  NotationSystem,
} from "../types/music";
import {
  formatChordName,
  formatNoteName,
  getPianoVoicing,
  mod12,
  simplifyQuality,
} from "../audio/musicTheory";
import { playPianoChord, playPianoKey } from "../audio/instrumentSynth";

interface PianoKeyboardProps {
  root: number;
  quality: ChordQuality;
  bass: number;
  easyMode: boolean;
  preferFlats: boolean;
  notation: NotationSystem;
  labelMode: FretboardLabelMode;
}

const WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);

interface KeyGeometry {
  midi: number;
  pc: number;
  octave: number;
  isBlack: boolean;
  x: number;
  width: number;
  height: number;
}

export const PianoKeyboard: React.FC<PianoKeyboardProps> = ({
  root,
  quality,
  bass,
  easyMode,
  preferFlats,
  notation,
  labelMode,
}) => {
  const effectiveQuality = easyMode ? simplifyQuality(quality) : quality;
  const effectiveBass = easyMode ? root : bass;

  const voicing = useMemo(
    () => getPianoVoicing(root, effectiveQuality, effectiveBass),
    [root, effectiveQuality, effectiveBass]
  );

  const chordLabel = formatChordName(root, effectiveQuality, {
    notation,
    preferFlats,
    bass: effectiveBass,
    showSlashBass: !easyMode,
  });

  // 3 octaves: C2 (36) to B4 (71) -> 21 white keys, 15 black keys
  const whiteW = 46;
  const whiteH = 166;
  const blackW = 28;
  const blackH = 104;
  const padX = 16;
  const topY = 30;
  const totalW = padX * 2 + 21 * whiteW;
  const totalH = topY + whiteH + 16;

  const { whiteKeys, blackKeys } = useMemo(() => {
    const whites: KeyGeometry[] = [];
    const blacks: KeyGeometry[] = [];
    let whiteIdx = 0;

    for (let midi = 36; midi <= 71; midi++) {
      const pc = mod12(midi);
      const octave = Math.floor(midi / 12) - 1;
      if (WHITE_PCS.has(pc)) {
        whites.push({
          midi,
          pc,
          octave,
          isBlack: false,
          x: padX + whiteIdx * whiteW,
          width: whiteW,
          height: whiteH,
        });
        whiteIdx++;
      } else {
        // Place black key neatly straddling boundary before current whiteIdx
        const x = padX + whiteIdx * whiteW - blackW * 0.52;
        blacks.push({
          midi,
          pc,
          octave,
          isBlack: true,
          x,
          width: blackW,
          height: blackH,
        });
      }
    }
    return { whiteKeys: whites, blackKeys: blacks };
  }, []);

  // Build active lookup map
  const activeMap = useMemo(() => {
    const map = new Map<
      number,
      { hand: "left" | "right"; role: "root" | "chord" | "tension"; degree: string }
    >();
    map.set(voicing.leftBassMidi, {
      hand: "left",
      role: "root",
      degree: "Bajo",
    });
    for (const r of voicing.rightMidis) {
      map.set(r.midi, {
        hand: "right",
        role: r.role,
        degree: r.degree,
      });
    }
    return map;
  }, [voicing]);

  const getActiveColors = (
    info: { hand: "left" | "right"; role: "root" | "chord" | "tension" },
    isBlack: boolean
  ) => {
    if (info.hand === "left") {
      return { fill: "#F25100", stroke: "#FF8547", text: "#FFFFFF" };
    }
    if (info.role === "root") {
      return { fill: "#FF6B1A", stroke: "#FFA166", text: "#FFFFFF" };
    }
    if (info.role === "tension") {
      return { fill: "#F59E0B", stroke: "#FCD34D", text: "#06070A" };
    }
    return {
      fill: isBlack ? "#10B981" : "#10B981",
      stroke: "#34D399",
      text: "#06070A",
    };
  };

  const splitLineX = padX + 7 * whiteW; // Boundary between B2 and C3

  return (
    <section className="rounded-xl bg-[#0D1017] border border-white/[0.08] p-4 sm:p-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-sm font-semibold text-white tracking-tight">
            Teclado de Piano (3 Octavas · C2–B4)
          </h3>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="text-[#FF6B1A] font-semibold">{chordLabel}</span>
            <span aria-hidden="true">·</span>
            <span>
              Bajo: {formatNoteName(effectiveBass, notation, preferFlats)}2
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => playPianoChord(root, effectiveQuality, effectiveBass)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F25100] hover:bg-[#FF6B1A] text-white text-xs font-semibold shadow-[0_0_20px_rgba(242,81,0,0.3)] transition-colors whitespace-nowrap cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5" />
          Escuchar Acorde en Piano
        </button>
      </div>

      {/* Precision SVG Piano */}
      <div className="w-full overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${totalW} ${totalH}`}
          className="w-full min-w-[680px] h-auto select-none"
          role="img"
          aria-label={`Teclado de piano mostrando el acorde ${chordLabel}`}
        >
          <defs>
            <linearGradient id="whiteKeyIdle" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ECEFF4" />
              <stop offset="85%" stopColor="#DCE2EC" />
              <stop offset="100%" stopColor="#C3CCD9" />
            </linearGradient>
            <linearGradient id="blackKeyIdle" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E2330" />
              <stop offset="80%" stopColor="#0E1118" />
              <stop offset="100%" stopColor="#050609" />
            </linearGradient>
          </defs>

          {/* Hand Zone Labels above Keybed */}
          <text
            x={padX + 3.5 * whiteW}
            y={18}
            textAnchor="middle"
            fill="#94A3B8"
            fontSize={11}
            fontWeight={600}
          >
            Mano Izquierda · Bajo (C2–B2)
          </text>
          <text
            x={splitLineX + 7 * whiteW}
            y={18}
            textAnchor="middle"
            fill="#94A3B8"
            fontSize={11}
            fontWeight={600}
          >
            Mano Derecha · Voicing Armónico (C3–B4)
          </text>

          {/* Subtle divider tick between Left Hand and Right Hand */}
          <line
            x1={splitLineX}
            y1={10}
            x2={splitLineX}
            y2={topY - 2}
            stroke="rgba(242,81,0,0.5)"
            strokeWidth={1.5}
            strokeDasharray="2 2"
          />

          {/* Keybed Chassis + Rumie Felt Rail */}
          <rect
            x={padX - 6}
            y={topY - 5}
            width={21 * whiteW + 12}
            height={whiteH + 12}
            rx={8}
            fill="#07090D"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={1}
          />
          <rect
            x={padX}
            y={topY - 2}
            width={21 * whiteW}
            height={3.5}
            fill="#F25100"
            opacity={0.75}
          />

          {/* White Keys */}
          {whiteKeys.map((k) => {
            const active = activeMap.get(k.midi);
            const colors = active ? getActiveColors(active, false) : null;
            const noteLabel = formatNoteName(k.pc, notation, preferFlats);
            const displayLabel =
              active && labelMode === "degrees" && active.hand === "right"
                ? active.degree
                : noteLabel;

            return (
              <g
                key={`wk-${k.midi}`}
                className="cursor-pointer"
                onClick={() => playPianoKey(k.midi)}
              >
                <rect
                  x={k.x + 1}
                  y={topY + 1}
                  width={k.width - 2}
                  height={k.height - 2}
                  rx={4}
                  fill={colors ? colors.fill : "url(#whiteKeyIdle)"}
                  stroke={colors ? colors.stroke : "#0B0E14"}
                  strokeWidth={colors ? 1.5 : 1}
                />
                {/* Subtle octave C indicator or active note label */}
                {active ? (
                  <g>
                    <text
                      x={k.x + k.width / 2}
                      y={topY + k.height - 24}
                      textAnchor="middle"
                      fill={colors!.text}
                      fontSize={displayLabel.length > 2 ? 10 : 12}
                      fontWeight={800}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {displayLabel}
                    </text>
                    <text
                      x={k.x + k.width / 2}
                      y={topY + k.height - 10}
                      textAnchor="middle"
                      fill={colors!.text}
                      opacity={0.82}
                      fontSize={9}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {active.hand === "left" ? "BAJO" : active.degree}
                    </text>
                  </g>
                ) : (
                  k.pc === 0 && (
                    <text
                      x={k.x + k.width / 2}
                      y={topY + k.height - 10}
                      textAnchor="middle"
                      fill="#64748B"
                      fontSize={10}
                      fontWeight={600}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {noteLabel}
                      {k.octave}
                    </text>
                  )
                )}
              </g>
            );
          })}

          {/* Black Keys */}
          {blackKeys.map((k) => {
            const active = activeMap.get(k.midi);
            const colors = active ? getActiveColors(active, true) : null;
            const noteLabel = formatNoteName(k.pc, notation, preferFlats);
            const displayLabel =
              active && labelMode === "degrees" && active.hand === "right"
                ? active.degree
                : noteLabel;

            return (
              <g
                key={`bk-${k.midi}`}
                className="cursor-pointer"
                onClick={() => playPianoKey(k.midi)}
              >
                <rect
                  x={k.x}
                  y={topY + 1}
                  width={k.width}
                  height={k.height}
                  rx={3.5}
                  fill={colors ? colors.fill : "url(#blackKeyIdle)"}
                  stroke={colors ? colors.stroke : "#2B3242"}
                  strokeWidth={colors ? 1.5 : 1}
                />
                {active && (
                  <text
                    x={k.x + k.width / 2}
                    y={topY + k.height - 12}
                    textAnchor="middle"
                    fill={colors!.text}
                    fontSize={displayLabel.length > 2 ? 8 : 9.5}
                    fontWeight={800}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {displayLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Footer Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-2 border-t border-white/[0.06] text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F25100]" />
            Bajo / Fundamental
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
            Voces de Tríada
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" />
            Séptimas y Tensiones
          </span>
        </div>
        <span className="text-slate-500">
          Haz clic en cualquier tecla para tocarla en vivo
        </span>
      </div>
    </section>
  );
};
