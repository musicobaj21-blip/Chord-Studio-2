import React, { useRef, useState } from "react";
import { Disc3, FileAudio, Play, Upload } from "lucide-react";
import type { AnalysisProgress } from "../types/music";

interface AudioUploadZoneProps {
  isAnalyzing: boolean;
  progress: AnalysisProgress | null;
  errorMessage: string | null;
  onFileSelected: (file: File) => void;
  onLoadDemo: () => void;
}

const ACCEPTED_FORMATS = ".mp3,.wav,.m4a,.flac,.ogg,audio/*";

export const AudioUploadZone: React.FC<AudioUploadZoneProps> = ({
  isAnalyzing,
  progress,
  errorMessage,
  onFileSelected,
  onLoadDemo,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
      e.target.value = "";
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-8 sm:py-14 px-4">
      {/* Studio Hero Header */}
      <div className="text-center max-w-2xl mx-auto mb-10">
        <div className="text-xs font-semibold text-[#FF6B1A] mb-3 tracking-wide">
          Rumie Music Tools · En alianza con Instituto de las Artes de Chile
        </div>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.12] text-balance">
          Saca los acordes reales de cualquier canción en tiempo real
        </h1>
        <p className="text-sm sm:text-base text-slate-400 mt-4 leading-relaxed">
          Sube tu audio en MP3, WAV, M4A, FLAC u OGG. Nuestro motor DSP detecta BPM, tonalidad
          y acordes compás por compás sincronizados con mástil de guitarra y teclado de piano.
        </p>
      </div>

      {/* Main Dropzone / Processing Panel */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isAnalyzing) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={isAnalyzing ? undefined : handleDrop}
        className={`rounded-2xl border transition-all p-7 sm:p-10 text-center ${
          isDragging
            ? "bg-[#141822] border-[#F25100] shadow-[0_0_36px_rgba(242,81,0,0.22)]"
            : "bg-[#0D1017] border-white/[0.08]"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_FORMATS}
          onChange={handleInputChange}
          className="hidden"
        />

        {isAnalyzing ? (
          <div className="max-w-md mx-auto py-6">
            <div className="w-12 h-12 rounded-xl bg-[#F25100]/15 border border-[#F25100]/40 flex items-center justify-center mx-auto mb-4 text-[#FF6B1A]">
              <Disc3 className="w-6 h-6 animate-spin" />
            </div>
            <h2 className="text-lg font-bold text-white">Analizando armonía y pulso...</h2>
            <p className="text-xs text-slate-400 mt-1.5 min-h-[1.25rem]">
              {progress?.stage ?? "Decodificando archivo de audio..."}
            </p>
            <div className="mt-5 h-2 w-full rounded-full bg-[#141822] overflow-hidden border border-white/[0.06]">
              <div
                className="h-full bg-gradient-to-r from-[#F25100] to-[#FF6B1A] transition-[width] duration-200 rounded-full"
                style={{ width: `${Math.max(8, progress?.percent ?? 15)}%` }}
              />
            </div>
            <div className="mt-2 font-mono text-xs tabular-nums text-slate-400">
              {progress?.percent ?? 15}%
            </div>
          </div>
        ) : (
          <>
            <div className="w-14 h-14 rounded-2xl bg-[#141822] border border-white/[0.08] flex items-center justify-center mx-auto mb-5 text-[#FF6B1A]">
              <FileAudio className="w-7 h-7" />
            </div>

            <h2 className="text-lg sm:text-xl font-bold text-white">
              Arrastra tu canción aquí o selecciónala desde tu equipo
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
              Formatos compatibles: MP3, WAV, M4A, FLAC y OGG · Vista previa gratuita de 60 segundos
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 mt-7">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#F25100] hover:bg-[#FF6B1A] text-white text-sm font-semibold shadow-[0_0_28px_rgba(242,81,0,0.35)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                Subir Archivo de Audio
              </button>

              <button
                type="button"
                onClick={onLoadDemo}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#141822] hover:bg-[#1B2130] border border-white/[0.1] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 text-[#10B981] fill-current" />
                Probar con Canción Demo
              </button>
            </div>

            {errorMessage && (
              <div className="mt-5 max-w-md mx-auto rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-2.5 text-xs text-red-300">
                {errorMessage}
              </div>
            )}
          </>
        )}
      </div>

      {/* Concise 3-Column Studio Capabilities Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-10 pt-8 border-t border-white/[0.06]">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Motor DSP Armónico Real
          </h3>
          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
            Cromagrama de doble banda (bajo 55–230 Hz + espectro armónico FFT 8192) con suavizado Viterbi sin parpadeos.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-white">
            Guitarra CAGED y Piano en Vivo
          </h3>
          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
            Voicings ergonómicos en 3 posiciones, modo diestro/zurdo, capo inteligente y teclado de 3 octavas con bajo separado.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-white">
            Prepago sin Suscripciones
          </h3>
          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
            Prueba 60 segundos gratis o activa un pase prepago sin renovaciones automáticas para exportar PDF Cancionero y MIDI.
          </p>
        </div>
      </div>
    </div>
  );
};
