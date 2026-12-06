import React, { useRef } from "react";
import { Lock, Repeat, RotateCcw } from "lucide-react";
import type { ChordEvent, NotationSystem } from "../types/music";
import { formatChordName, formatTimeMMSS, mod12 } from "../audio/musicTheory";

interface WaveformTimelineProps {
  peaks: number[];
  duration: number;
  currentTime: number;
  chords: ChordEvent[];
  transpose: number;
  capoFret: number;
  easyMode: boolean;
  preferFlats: boolean;
  notation: NotationSystem;
  loopStart: number | null;
  loopEnd: number | null;
  previewLimitSec: number | null;
  onSeek: (timeSec: number) => void;
  onSetLoopStart: () => void;
  onSetLoopEnd: () => void;
  onClearLoop: () => void;
  onOpenPricing: () => void;
}

export const WaveformTimeline: React.FC<WaveformTimelineProps> = ({
  peaks,
  duration,
  currentTime,
  chords,
  transpose,
  capoFret,
  easyMode,
  preferFlats,
  notation,
  loopStart,
  loopEnd,
  previewLimitSec,
  onSeek,
  onSetLoopStart,
  onSetLoopEnd,
  onClearLoop,
  onOpenPricing,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);

  const handlePointerInteraction = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!trackRef.current || duration <= 0) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetSec = ratio * duration;
    if (previewLimitSec !== null && targetSec >= previewLimitSec) {
      onOpenPricing();
      return;
    }
    onSeek(targetSec);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const loopAPct = loopStart !== null && duration > 0 ? (loopStart / duration) * 100 : null;
  const loopBPct = loopEnd !== null && duration > 0 ? (loopEnd / duration) * 100 : null;
  const previewPct =
    previewLimitSec !== null && duration > previewLimitSec
      ? (previewLimitSec / duration) * 100
      : null;

  // Pick evenly spaced chord markers so timeline stays uncluttered on long songs
  const visibleMarkers = React.useMemo(() => {
    if (duration <= 0 || chords.length === 0) return [];
    const minSpacingSec = Math.max(1.8, duration / 22);
    const out: ChordEvent[] = [];
    let lastTime = -999;
    for (const ch of chords) {
      if (ch.startTime - lastTime >= minSpacingSec) {
        out.push(ch);
        lastTime = ch.startTime;
      }
    }
    return out;
  }, [chords, duration]);

  const hasLoop = loopStart !== null || loopEnd !== null;

  return (
    <section className="rounded-xl bg-[#0D1017] border border-white/[0.08] p-4 sm:p-5">
      {/* Header + Loop A-B Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5 text-xs">
          <span className="font-semibold text-slate-200">Línea de Tiempo & Forma de Onda</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[#FF6B1A] font-semibold">
            {formatTimeMMSS(currentTime)}
          </span>
          <span className="text-slate-600">/</span>
          <span className="font-mono tabular-nums text-slate-400">
            {formatTimeMMSS(duration)}
          </span>
        </div>

        {/* Loop A-B Studio Controls */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1 text-slate-400 mr-1">
            <Repeat className="w-3.5 h-3.5 text-[#F59E0B]" />
            Loop A–B:
          </span>
          <button
            type="button"
            onClick={onSetLoopStart}
            className={`px-2.5 py-1 rounded-md border font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
              loopStart !== null
                ? "bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#F59E0B]"
                : "bg-[#141822] border-white/[0.08] text-slate-300 hover:text-white"
            }`}
          >
            {loopStart !== null ? `A · ${formatTimeMMSS(loopStart)}` : "Fijar A"}
          </button>
          <button
            type="button"
            onClick={onSetLoopEnd}
            className={`px-2.5 py-1 rounded-md border font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
              loopEnd !== null
                ? "bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#F59E0B]"
                : "bg-[#141822] border-white/[0.08] text-slate-300 hover:text-white"
            }`}
          >
            {loopEnd !== null ? `B · ${formatTimeMMSS(loopEnd)}` : "Fijar B"}
          </button>
          {hasLoop && (
            <button
              type="button"
              onClick={onClearLoop}
              aria-label="Limpiar Loop A-B"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#141822] border border-white/[0.08] text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Interactive Waveform Track */}
      <div
        ref={trackRef}
        onClick={handlePointerInteraction}
        role="slider"
        aria-label="Posición de reproducción"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        tabIndex={0}
        className="relative h-24 w-full rounded-lg bg-[#080A0F] border border-white/[0.07] overflow-hidden cursor-pointer select-none group"
      >
        {/* Top Chord Marker Rail */}
        <div className="absolute inset-x-0 top-0 h-5 border-b border-white/[0.05] bg-black/30 pointer-events-none z-10">
          {visibleMarkers.map((ch) => {
            const leftPct = (ch.startTime / Math.max(0.01, duration)) * 100;
            const locked = previewLimitSec !== null && ch.startTime >= previewLimitSec;
            const label = formatChordName(
              mod12(ch.root + transpose - capoFret),
              ch.quality,
              { notation, easyMode, preferFlats }
            );
            return (
              <div
                key={ch.id}
                style={{ left: `${leftPct}%` }}
                className="absolute top-0 h-full flex items-center pl-1 border-l border-white/[0.12]"
              >
                <span
                  className={`text-[10px] font-mono font-semibold leading-none ${
                    locked ? "text-slate-600 blur-[2px]" : "text-slate-300"
                  }`}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Loop A-B Shaded Highlight */}
        {loopAPct !== null && loopBPct !== null && loopBPct > loopAPct && (
          <div
            style={{ left: `${loopAPct}%`, width: `${loopBPct - loopAPct}%` }}
            className="absolute top-5 bottom-0 bg-[#F59E0B]/16 border-x border-[#F59E0B]/70 pointer-events-none z-10"
          />
        )}
        {loopAPct !== null && loopBPct === null && (
          <div
            style={{ left: `${loopAPct}%` }}
            className="absolute top-5 bottom-0 w-0.5 bg-[#F59E0B] pointer-events-none z-10"
          />
        )}

        {/* Free 60s Preview Locked Curtain */}
        {previewPct !== null && (
          <div
            style={{ left: `${previewPct}%`, right: 0 }}
            className="absolute top-5 bottom-0 bg-[#06070A]/75 backdrop-blur-[1px] border-l border-dashed border-[#F25100]/70 flex items-center justify-center z-20"
          >
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0D1017]/95 border border-[#F25100]/40 text-[11px] font-medium text-[#FF8A4C]">
              <Lock className="w-3 h-3" />
              Vista previa hasta 1:00 · Desbloquear canción completa
            </span>
          </div>
        )}

        {/* Stereo-Mirrored Waveform Bars */}
        <div className="absolute inset-x-0 top-5 bottom-0 flex items-center px-1 gap-[2px]">
          {peaks.map((amp, idx) => {
            const barPct = (idx / Math.max(1, peaks.length)) * 100;
            const isPlayed = barPct <= progressPct;
            const isLockedBar = previewPct !== null && barPct >= previewPct;
            const hPct = Math.max(10, Math.round(amp * 84));
            return (
              <div
                key={idx}
                style={{ height: `${hPct}%` }}
                className={`flex-1 rounded-full transition-colors duration-75 ${
                  isLockedBar
                    ? "bg-slate-800"
                    : isPlayed
                    ? "bg-[#F25100]"
                    : "bg-slate-600/55 group-hover:bg-slate-500/70"
                }`}
              />
            );
          })}
        </div>

        {/* Live Playhead Needle */}
        <div
          style={{ left: `${progressPct}%` }}
          className="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_12px_rgba(242,81,0,0.9)] pointer-events-none z-30"
        >
          <div className="w-2.5 h-2.5 -ml-[4px] -mt-0.5 rounded-full bg-[#F25100] border border-white" />
        </div>
      </div>
    </section>
  );
};
