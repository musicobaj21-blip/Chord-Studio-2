import React from "react";
import {
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
} from "lucide-react";
import type {
  CapoSuggestion,
  DetectedKey,
  NotationSystem,
  PracticeMix,
} from "../types/music";
import { formatKeyLabel, formatTimeMMSS } from "../audio/musicTheory";

interface PracticeConsoleProps {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  transpose: number;
  capoFret: number;
  easyMode: boolean;
  detectedKey: DetectedKey;
  notation: NotationSystem;
  capoSuggestions: CapoSuggestion[];
  mix: PracticeMix;
  onTogglePlay: () => void;
  onRestart: () => void;
  onPlaybackRateChange: (rate: number) => void;
  onTransposeChange: (semitones: number) => void;
  onCapoFretChange: (fret: number) => void;
  onEasyModeChange: (easy: boolean) => void;
  onMixChange: (next: PracticeMix) => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 0.9, 1.0, 1.25];

export const PracticeConsole: React.FC<PracticeConsoleProps> = ({
  isPlaying,
  currentTime,
  duration,
  playbackRate,
  transpose,
  capoFret,
  easyMode,
  detectedKey,
  notation,
  capoSuggestions,
  mix,
  onTogglePlay,
  onRestart,
  onPlaybackRateChange,
  onTransposeChange,
  onCapoFretChange,
  onEasyModeChange,
  onMixChange,
}) => {
  const bestNonZeroCapo = capoSuggestions.find((c) => c.capoFret > 0);
  const zeroCapo = capoSuggestions.find((c) => c.capoFret === 0);
  const recommendCapo =
    bestNonZeroCapo &&
    (!zeroCapo || bestNonZeroCapo.score > zeroCapo.score + 0.4);

  return (
    <section className="rounded-xl bg-[#0D1017] border border-white/[0.08] p-4 sm:p-5 space-y-5">
      {/* Row 1: Primary Transport + Speed + Transposition + Easy Mode */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Transport Controls */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onRestart}
            aria-label="Volver al inicio"
            className="w-10 h-10 rounded-xl bg-[#141822] border border-white/[0.08] flex items-center justify-center text-slate-300 hover:text-white hover:border-white/[0.2] transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            className="h-11 px-5 rounded-xl bg-[#F25100] hover:bg-[#FF6B1A] text-white font-semibold text-sm inline-flex items-center gap-2 shadow-[0_0_24px_rgba(242,81,0,0.38)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4 fill-current" />
                Pausar
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                Reproducir
              </>
            )}
          </button>

          <div className="font-mono tabular-nums text-sm text-slate-200 pl-1">
            <span>{formatTimeMMSS(currentTime)}</span>
            <span className="text-slate-600 mx-1">/</span>
            <span className="text-slate-400">{formatTimeMMSS(duration)}</span>
          </div>
        </div>

        {/* Speed Selector (preservesPitch = true) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 font-medium">Velocidad</span>
          <div className="flex items-center bg-[#141822] border border-white/[0.08] rounded-lg p-0.5">
            {SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => onPlaybackRateChange(spd)}
                className={`px-2.5 py-1.5 rounded-md font-mono text-xs tabular-nums font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  playbackRate === spd
                    ? "bg-[#F25100] text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>

        {/* Transposition (-6 to +6) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 font-medium">Tono</span>
          <div className="flex items-center bg-[#141822] border border-white/[0.08] rounded-lg p-0.5">
            <button
              type="button"
              disabled={transpose <= -6}
              onClick={() => onTransposeChange(Math.max(-6, transpose - 1))}
              aria-label="Bajar un semitono"
              className="p-1.5 text-slate-300 hover:text-white disabled:opacity-35 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onTransposeChange(0)}
              title="Restablecer tono original"
              className="px-2.5 py-1 font-mono text-xs tabular-nums font-semibold text-white hover:text-[#FF6B1A] cursor-pointer whitespace-nowrap"
            >
              {transpose > 0 ? `+${transpose}` : transpose} st ·{" "}
              {formatKeyLabel(detectedKey, transpose, notation)}
            </button>
            <button
              type="button"
              disabled={transpose >= 6}
              onClick={() => onTransposeChange(Math.min(6, transpose + 1))}
              aria-label="Subir un semitono"
              className="p-1.5 text-slate-300 hover:text-white disabled:opacity-35 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Easy Mode Toggle */}
        <div className="flex items-center bg-[#141822] border border-white/[0.08] rounded-lg p-0.5 text-xs shrink-0">
          <button
            type="button"
            onClick={() => onEasyModeChange(false)}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
              !easyMode
                ? "bg-white/12 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Acordes Reales
          </button>
          <button
            type="button"
            onClick={() => onEasyModeChange(true)}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
              easyMode
                ? "bg-[#10B981] text-[#06070A] font-semibold"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Modo Fácil
          </button>
        </div>
      </div>

      {/* Row 2: Smart Capo Calculator + Practice Mixer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-white/[0.06]">
        {/* Smart Capo Calculator (7 cols) */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-200">
              Calculador Inteligente de Cejilla (Capo)
            </div>
            <div className="flex items-center gap-1 overflow-x-auto">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((fret) => (
                <button
                  key={fret}
                  type="button"
                  onClick={() => onCapoFretChange(fret)}
                  className={`px-2 py-1 rounded-md text-xs font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                    capoFret === fret
                      ? "bg-[#F25100] text-white font-semibold"
                      : "bg-[#141822] text-slate-400 hover:text-white border border-white/[0.06]"
                  }`}
                >
                  {fret === 0 ? "Sin Capo" : `T${fret}`}
                </button>
              ))}
            </div>
          </div>

          {recommendCapo && bestNonZeroCapo ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#141822] border border-white/[0.07] px-3.5 py-2.5 text-xs">
              <div className="flex items-start gap-2 text-slate-300">
                <Sparkles className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                <span>
                  Usa <strong className="text-white">Capo en Traste {bestNonZeroCapo.capoFret}</strong>{" "}
                  para tocar con acordes abiertos más cómodos (
                  <span className="font-mono text-[#10B981]">
                    {bestNonZeroCapo.sampleChords.join(", ")}
                  </span>
                  ).
                </span>
              </div>
              {capoFret !== bestNonZeroCapo.capoFret && (
                <button
                  type="button"
                  onClick={() => onCapoFretChange(bestNonZeroCapo.capoFret)}
                  className="px-2.5 py-1 rounded-md bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981] hover:bg-[#10B981]/25 font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Aplicar Capo {bestNonZeroCapo.capoFret}
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-lg bg-[#141822] border border-white/[0.07] px-3.5 py-2.5 text-xs text-slate-400">
              Esta tonalidad ya usa posiciones abiertas cómodas en guitarra sin necesidad de cejilla (
              <span className="font-mono text-slate-200">
                {zeroCapo?.sampleChords.join(", ") ?? "—"}
              </span>
              ).
            </div>
          )}
        </div>

        {/* Practice Mixer (5 cols) */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-2.5 lg:pl-4 lg:border-l lg:border-white/[0.06]">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <Sliders className="w-3.5 h-3.5 text-[#FF6B1A]" />
            Mezclador de Práctica
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2.5">
            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-400 w-28 shrink-0">Canción Original</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(mix.songVolume * 100)}
                onChange={(e) =>
                  onMixChange({ ...mix, songVolume: Number(e.target.value) / 100 })
                }
                className="rumie-slider flex-1"
              />
              <span className="font-mono tabular-nums text-slate-300 w-9 text-right">
                {Math.round(mix.songVolume * 100)}%
              </span>
            </label>

            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-400 w-28 shrink-0">Guía de Acordes</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(mix.chordGuideVolume * 100)}
                onChange={(e) =>
                  onMixChange({
                    ...mix,
                    chordGuideVolume: Number(e.target.value) / 100,
                  })
                }
                className="rumie-slider flex-1"
              />
              <span className="font-mono tabular-nums text-slate-300 w-9 text-right">
                {Math.round(mix.chordGuideVolume * 100)}%
              </span>
            </label>

            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-400 w-28 shrink-0">Metrónomo</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(mix.metronomeVolume * 100)}
                onChange={(e) =>
                  onMixChange({
                    ...mix,
                    metronomeVolume: Number(e.target.value) / 100,
                  })
                }
                className="rumie-slider flex-1"
              />
              <span className="font-mono tabular-nums text-slate-300 w-9 text-right">
                {Math.round(mix.metronomeVolume * 100)}%
              </span>
            </label>
          </div>
        </div>
      </div>
    </section>
  );
};
