import React, { useMemo } from "react";
import { Lock } from "lucide-react";
import type { ChordEvent, NotationSystem, SongSection } from "../types/music";
import { formatChordName, formatTimeMMSS, mod12 } from "../audio/musicTheory";

interface SongbookGridProps {
  chords: ChordEvent[];
  sections: SongSection[];
  activeChordId: string | null;
  transpose: number;
  capoFret: number;
  easyMode: boolean;
  preferFlats: boolean;
  notation: NotationSystem;
  previewLimitSec: number | null;
  onSelectBar: (chord: ChordEvent) => void;
  onOpenPricing: () => void;
}

interface BarCell {
  barIndex: number;
  chords: ChordEvent[];
  startTime: number;
  locked: boolean;
}

export const SongbookGrid: React.FC<SongbookGridProps> = ({
  chords,
  sections,
  activeChordId,
  transpose,
  capoFret,
  easyMode,
  preferFlats,
  notation,
  previewLimitSec,
  onSelectBar,
  onOpenPricing,
}) => {
  // Group chord events into discrete musical measures (bars)
  const bars = useMemo<BarCell[]>(() => {
    const map = new Map<number, ChordEvent[]>();
    for (const ch of chords) {
      const arr = map.get(ch.barIndex) ?? [];
      arr.push(ch);
      map.set(ch.barIndex, arr);
    }
    const maxBar = chords.length > 0 ? Math.max(...chords.map((c) => c.barIndex)) : -1;
    const result: BarCell[] = [];
    for (let b = 0; b <= maxBar; b++) {
      const list = map.get(b) ?? [];
      if (list.length === 0) continue;
      const startTime = list[0].startTime;
      result.push({
        barIndex: b,
        chords: list,
        startTime,
        locked: previewLimitSec !== null && startTime >= previewLimitSec,
      });
    }
    return result;
  }, [chords, previewLimitSec]);

  const groupedSections = useMemo(() => {
    if (sections.length === 0) {
      return [
        {
          label: "Cancionero por Compases",
          startBar: 0,
          endBar: bars.length - 1,
          startTime: 0,
          bars,
          tip: undefined,
        },
      ];
    }

    return sections
      .map((sec) => ({
        ...sec,
        bars: bars.filter(
          (b) => b.barIndex >= sec.startBar && b.barIndex <= sec.endBar
        ),
      }))
      .filter((sec) => sec.bars.length > 0);
  }, [bars, sections]);

  const formatLabel = (ch: ChordEvent) => {
    const root = mod12(ch.root + transpose - capoFret);
    const bass = mod12(ch.bass + transpose - capoFret);
    return formatChordName(root, ch.quality, {
      notation,
      easyMode,
      preferFlats,
      bass,
      showSlashBass: !easyMode,
    });
  };

  return (
    <section className="rounded-xl bg-[#0D1017] border border-white/[0.08] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-white tracking-tight">
            Cancionero · Grilla de Compases (4/4)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Haz clic en cualquier compás para saltar directo a ese segundo de la canción.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-400">
          {bars.length} compases detectados
        </div>
      </div>

      <div className="space-y-6">
        {groupedSections.map((sec, sIdx) => (
          <div key={`${sec.label}-${sIdx}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5 pb-1.5 border-b border-white/[0.06]">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-200">{sec.label}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-500">
                  Compases {sec.startBar + 1}–{sec.endBar + 1}
                </span>
              </div>
              {sec.tip && (
                <span className="text-xs text-slate-400">{sec.tip}</span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {sec.bars.map((bar) => {
                const isActive = bar.chords.some((c) => c.id === activeChordId);
                return (
                  <button
                    key={bar.barIndex}
                    type="button"
                    onClick={() => {
                      if (bar.locked) {
                        onOpenPricing();
                      } else {
                        onSelectBar(bar.chords[0]);
                      }
                    }}
                    className={`group relative rounded-lg p-3 text-left border transition-all cursor-pointer ${
                      bar.locked
                        ? "bg-[#10131C]/60 border-white/[0.05] hover:border-[#F25100]/40"
                        : isActive
                        ? "bg-[#F25100]/16 border-[#F25100] shadow-[0_0_20px_rgba(242,81,0,0.22)]"
                        : "bg-[#141822] border-white/[0.07] hover:border-white/[0.18]"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500 mb-1.5">
                      <span>{String(bar.barIndex + 1).padStart(2, "0")}</span>
                      <span>{formatTimeMMSS(bar.startTime)}</span>
                    </div>

                    {bar.locked ? (
                      <div className="flex items-center justify-between py-1">
                        <span className="text-lg font-bold text-slate-500 blur-[5px] select-none">
                          {formatLabel(bar.chords[0])}
                        </span>
                        <Lock className="w-3.5 h-3.5 text-[#F25100]/80" />
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        {bar.chords.map((c, idx) => (
                          <span
                            key={c.id}
                            className={`font-bold tracking-tight ${
                              bar.chords.length > 1 ? "text-base" : "text-xl"
                            } ${
                              c.id === activeChordId
                                ? "text-white"
                                : "text-slate-100 group-hover:text-[#FF8A4C]"
                            }`}
                          >
                            {formatLabel(c)}
                            {idx < bar.chords.length - 1 && (
                              <span className="text-slate-600 font-normal ml-1.5">/</span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
