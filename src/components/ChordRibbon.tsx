import React from "react";
import type { ChordEvent, NotationSystem } from "../types/music";
import { formatChordName, mod12 } from "../audio/musicTheory";

interface ChordRibbonProps {
  chords: ChordEvent[];
  activeIndex: number;
  currentTime: number;
  currentBeatInBar: number; // 0..3
  transpose: number;
  capoFret: number;
  easyMode: boolean;
  preferFlats: boolean;
  notation: NotationSystem;
  previewLimitSec: number | null; // null if unlocked or demo
  onSelectChord: (chord: ChordEvent) => void;
}

export const ChordRibbon: React.FC<ChordRibbonProps> = ({
  chords,
  activeIndex,
  currentTime,
  currentBeatInBar,
  transpose,
  capoFret,
  easyMode,
  preferFlats,
  notation,
  previewLimitSec,
  onSelectChord,
}) => {
  if (chords.length === 0) return null;

  const prevChord = activeIndex > 0 ? chords[activeIndex - 1] : null;
  const activeChord = chords[activeIndex] ?? chords[0];
  const nextChords = chords.slice(activeIndex + 1, activeIndex + 4);

  const chordSpan = Math.max(0.05, activeChord.endTime - activeChord.startTime);
  const progressPct = Math.max(
    0,
    Math.min(100, ((currentTime - activeChord.startTime) / chordSpan) * 100)
  );

  const getDisplayName = (ch: ChordEvent) => {
    const soundingRoot = mod12(ch.root + transpose);
    const shapeRoot = mod12(soundingRoot - capoFret);
    const bass = mod12(ch.bass + transpose - capoFret);
    return formatChordName(shapeRoot, ch.quality, {
      notation,
      easyMode,
      preferFlats,
      bass,
      showSlashBass: !easyMode,
    });
  };

  const isLockedChord = (ch: ChordEvent) =>
    previewLimitSec !== null && ch.startTime >= previewLimitSec;

  return (
    <section className="rounded-xl bg-[#0D1017] border border-white/[0.08] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="font-semibold text-slate-200">Cinta de Acordes en Vivo</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            Compás {activeChord.barIndex + 1}
          </span>
          {capoFret > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#FF6B1A]">Mostrando formas con Capo {capoFret}</span>
            </>
          )}
        </div>

        {/* 4-Beat Visual Pulse Counter */}
        <div className="flex items-center gap-2" aria-label="Contador de pulsos">
          <span className="text-xs text-slate-500 mr-1">Pulso</span>
          {[0, 1, 2, 3].map((b) => {
            const isActiveBeat = currentBeatInBar === b;
            return (
              <div
                key={b}
                className={`w-7 h-7 rounded-lg flex items-center justify-center font-mono text-xs font-bold tabular-nums transition-all duration-100 ${
                  isActiveBeat
                    ? b === 0
                      ? "bg-[#F25100] text-white shadow-[0_0_16px_rgba(242,81,0,0.55)] scale-105"
                      : "bg-[#10B981] text-[#06070A] scale-105"
                    : "bg-[#141822] text-slate-500 border border-white/[0.06]"
                }`}
              >
                {b + 1}
              </div>
            );
          })}
        </div>
      </div>

      {/* Horizontal Carousel: Prev | ACTIVE | Next 1 | Next 2 | Next 3 */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-stretch">
        {/* Previous Chord */}
        <button
          type="button"
          disabled={!prevChord}
          onClick={() => prevChord && onSelectChord(prevChord)}
          className={`hidden sm:flex flex-col justify-between rounded-xl p-3.5 text-left border transition-colors ${
            prevChord
              ? "bg-[#141822]/55 border-white/[0.06] hover:border-white/[0.15] cursor-pointer"
              : "bg-[#0A0D13] border-white/[0.04] opacity-40 cursor-default"
          }`}
        >
          <span className="text-[11px] text-slate-500 font-medium">Anterior</span>
          <span className="text-xl font-bold text-slate-400 tracking-tight truncate">
            {prevChord ? getDisplayName(prevChord) : "—"}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-600">
            {prevChord ? `Compás ${prevChord.barIndex + 1}` : ""}
          </span>
        </button>

        {/* ACTIVE CHORD (Hero Focal Anchor) */}
        <button
          type="button"
          onClick={() => onSelectChord(activeChord)}
          className="col-span-2 sm:col-span-1 relative overflow-hidden rounded-xl p-4 text-left bg-gradient-to-b from-[#F25100]/22 to-[#141822] border border-[#F25100]/70 shadow-[0_0_28px_rgba(242,81,0,0.22)] cursor-pointer transition-transform active:scale-[0.99]"
        >
          <div className="flex items-center justify-between text-[11px] text-[#FF8A4C] font-semibold mb-1">
            <span>Acorde Actual</span>
            <span className="font-mono tabular-nums">
              {activeChord.durationBeats} {activeChord.durationBeats === 1 ? "pulso" : "pulsos"}
            </span>
          </div>
          <div className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight truncate py-0.5">
            {getDisplayName(activeChord)}
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-black/40 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#F25100] to-[#FF6B1A] rounded-full transition-[width] duration-75"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </button>

        {/* Upcoming 3 Chords */}
        {[0, 1, 2].map((offset) => {
          const ch = nextChords[offset];
          const locked = ch ? isLockedChord(ch) : false;
          return (
            <button
              key={offset}
              type="button"
              disabled={!ch}
              onClick={() => ch && onSelectChord(ch)}
              className={`flex flex-col justify-between rounded-xl p-3.5 text-left border transition-colors ${
                offset === 2 ? "hidden sm:flex" : "flex"
              } ${
                ch
                  ? locked
                    ? "bg-[#141822]/40 border-white/[0.06] hover:border-[#F25100]/40 cursor-pointer"
                    : "bg-[#141822] border-white/[0.08] hover:border-white/[0.2] cursor-pointer"
                  : "bg-[#0A0D13] border-white/[0.04] opacity-35 cursor-default"
              }`}
            >
              <span className="text-[11px] text-slate-500 font-medium">
                {offset === 0 ? "Siguiente" : `En +${offset + 1}`}
              </span>
              <span
                className={`text-xl font-bold tracking-tight truncate ${
                  locked
                    ? "text-slate-500 blur-[4px] select-none"
                    : offset === 0
                    ? "text-slate-100"
                    : "text-slate-300"
                }`}
              >
                {ch ? getDisplayName(ch) : "Fin"}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {ch ? `Compás ${ch.barIndex + 1}` : ""}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
