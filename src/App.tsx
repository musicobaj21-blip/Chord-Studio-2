import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FileText,
  Guitar,
  Layers,
  Lock,
  Music,
  Piano,
  Sparkles,
  Upload,
} from "lucide-react";
import type {
  AdapterMode,
  AnalysisProgress,
  AnalysisResult,
  ChordEvent,
  FretboardLabelMode,
  InstrumentView,
  NotationSystem,
  PracticeMix,
  UserAccessState,
} from "./types/music";
import { audioBufferToWavBlob, synthesizeDemoTrack } from "./audio/demoSynth";
import {
  getSharedAudioContext,
  playChordGuideHit,
  playMetronomeClick,
  playPianoChord,
} from "./audio/instrumentSynth";
import {
  calculateCapoSuggestions,
  formatKeyLabel,
  formatTimeMMSS,
  mod12,
  shouldPreferFlats,
  simplifyQuality,
} from "./audio/musicTheory";
import { StudioPlaybackEngine } from "./audio/playbackEngine";
import { createChordApiAdapter } from "./services/chordApiAdapter";
import { exportChordsMidi, exportSongbookPdf } from "./services/exportService";
import { AudioUploadZone } from "./components/AudioUploadZone";
import { ChordRibbon } from "./components/ChordRibbon";
import { WaveformTimeline } from "./components/WaveformTimeline";
import { PracticeConsole } from "./components/PracticeConsole";
import { GuitarFretboard } from "./components/GuitarFretboard";
import { PianoKeyboard } from "./components/PianoKeyboard";
import { SongbookGrid } from "./components/SongbookGrid";
import { PricingModal } from "./components/PricingModal";

export default function App() {
  // Core studio data
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Playback state
  const engineRef = useRef<StudioPlaybackEngine | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [loopStart, setLoopStart] = useState<number | null>(null);
  const [loopEnd, setLoopEnd] = useState<number | null>(null);

  // Musical practice & display controls
  const [transpose, setTranspose] = useState(0);
  const [capoFret, setCapoFret] = useState(0);
  const [easyMode, setEasyMode] = useState(false);
  const [notation, setNotation] = useState<NotationSystem>("american");
  const [labelMode, setLabelMode] = useState<FretboardLabelMode>("notes");
  const [leftHanded, setLeftHanded] = useState(false);
  const [voicingIndex, setVoicingIndex] = useState(0);
  const [instrumentView, setInstrumentView] = useState<InstrumentView>("guitar");
  const [activeTab, setActiveTab] = useState<"studio" | "songbook">("studio");
  const [mix, setMix] = useState<PracticeMix>({
    songVolume: 0.85,
    chordGuideVolume: 0.25,
    metronomeVolume: 0,
  });

  // Adapter & optional Gemini structure enrichment
  const [adapterMode] = useState<AdapterMode>("BROWSER_HYBRID_DSP");
  const [geminiAvailable, setGeminiAvailable] = useState(false);
  const [isEnrichingStructure, setIsEnrichingStructure] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Commercial Prepaid Access State
  const [pricingOpen, setPricingOpen] = useState(false);
  const [access, setAccess] = useState<UserAccessState>({
    unlocked: false,
    planId: "free",
    planLabel: "Vista Previa Gratuita (60s)",
    previewLimitSec: 60,
  });

  const hiddenUploadRef = useRef<HTMLInputElement>(null);

  // Track last triggered chord/beat to fire Practice Mixer audio cleanly once per change
  const lastTriggeredChordIdRef = useRef<string | null>(null);
  const lastTriggeredBeatRef = useRef<number>(-1);

  // Refs synced for rAF loop
  const mixRef = useRef(mix);
  mixRef.current = mix;
  const transposeRef = useRef(transpose);
  transposeRef.current = transpose;
  const easyModeRef = useRef(easyMode);
  easyModeRef.current = easyMode;
  const loopRef = useRef({ start: loopStart, end: loopEnd });
  loopRef.current = { start: loopStart, end: loopEnd };

  // Initialize playback engine + check /api/chords/session (?admin=1 auto-unlock)
  useEffect(() => {
    const engine = new StudioPlaybackEngine();
    engineRef.current = engine;
    const unsubEnd = engine.onEnded(() => {
      setIsPlaying(false);
    });

    const params = new URLSearchParams(window.location.search);
    const adminBypass = params.get("admin") === "1";
    const adapter = createChordApiAdapter(adapterMode);
    adapter.fetchSession(adminBypass).then((session) => {
      setGeminiAvailable(session.geminiAvailable);
      if (session.unlocked) {
        setAccess({
          unlocked: true,
          planId: session.planId,
          planLabel: session.planLabel,
          previewLimitSec: Infinity,
        });
      }
    });

    return () => {
      unsubEnd();
      engine.dispose();
      engineRef.current = null;
    };
  }, [adapterMode]);

  // Apply mixer song volume, speed, and transposition to Web Audio playback engine
  useEffect(() => {
    engineRef.current?.setVolume(mix.songVolume);
  }, [mix.songVolume]);

  useEffect(() => {
    engineRef.current?.setPlaybackRate(playbackRate);
  }, [playbackRate]);

  useEffect(() => {
    engineRef.current?.setTranspose(transpose);
  }, [transpose]);

  // Determine effective preview limit (Demo track is always 100% unlocked; uploaded tracks cap at 60s if free)
  const effectivePreviewLimit = useMemo<number | null>(() => {
    if (!analysis) return null;
    if (analysis.source === "demo" || access.unlocked) return null;
    return access.previewLimitSec;
  }, [analysis, access]);

  // Compute active chord index & current beat-in-bar
  const { activeChordIndex, currentBeatInBar } = useMemo(() => {
    if (!analysis || analysis.chords.length === 0) {
      return { activeChordIndex: 0, currentBeatInBar: 0 };
    }
    let idx = 0;
    for (let i = 0; i < analysis.chords.length; i++) {
      if (currentTime >= analysis.chords[i].startTime - 0.03) {
        idx = i;
      } else {
        break;
      }
    }

    let beatIdx = 0;
    for (let b = 0; b < analysis.beats.length; b++) {
      if (currentTime >= analysis.beats[b] - 0.025) {
        beatIdx = b;
      } else {
        break;
      }
    }
    return { activeChordIndex: idx, currentBeatInBar: beatIdx % 4 };
  }, [analysis, currentTime]);

  const activeChord: ChordEvent | null =
    analysis && analysis.chords.length > 0
      ? analysis.chords[activeChordIndex] ?? analysis.chords[0]
      : null;

  const preferFlats = useMemo(
    () => (analysis ? shouldPreferFlats(analysis.key, transpose) : false),
    [analysis, transpose]
  );

  // Smart Capo Suggestions
  const capoSuggestions = useMemo(() => {
    if (!analysis) return [];
    return calculateCapoSuggestions(analysis.chords, transpose, easyMode, notation);
  }, [analysis, transpose, easyMode, notation]);

  // Reset voicing selector smoothly when chord root/quality changes so open voicings stay prioritized
  useEffect(() => {
    setVoicingIndex(0);
  }, [activeChord?.id]);

  // High-precision 60fps Sync Loop (Playhead, Loop A-B, Preview Cap, Chord Guide & Metronome)
  useEffect(() => {
    if (!isPlaying || !analysis) return;

    let rafId = 0;
    const tick = () => {
      const engine = engineRef.current;
      if (!engine) return;
      let t = engine.getCurrentTime();

      // Enforce 60s Free Preview limit on uploaded songs
      if (effectivePreviewLimit !== null && t >= effectivePreviewLimit) {
        engine.pause();
        engine.seek(effectivePreviewLimit - 0.05);
        setCurrentTime(effectivePreviewLimit - 0.05);
        setIsPlaying(false);
        setPricingOpen(true);
        return;
      }

      // Enforce Loop A-B
      const { start, end } = loopRef.current;
      if (start !== null && end !== null && end > start + 0.25 && t >= end) {
        engine.seek(start);
        t = start;
        lastTriggeredChordIdRef.current = null;
        lastTriggeredBeatRef.current = -1;
      }

      setCurrentTime(t);

      // Synchronized Chord Guide Synth
      if (mixRef.current.chordGuideVolume > 0.01) {
        let matched: ChordEvent | null = null;
        for (let i = 0; i < analysis.chords.length; i++) {
          if (t >= analysis.chords[i].startTime - 0.02) {
            matched = analysis.chords[i];
          } else {
            break;
          }
        }
        if (matched && matched.id !== lastTriggeredChordIdRef.current) {
          lastTriggeredChordIdRef.current = matched.id;
          const tRoot = mod12(matched.root + transposeRef.current);
          const tBass = mod12(matched.bass + transposeRef.current);
          const q = easyModeRef.current
            ? simplifyQuality(matched.quality)
            : matched.quality;
          playChordGuideHit(
            tRoot,
            q,
            tBass,
            mixRef.current.chordGuideVolume,
            (matched.endTime - matched.startTime) / playbackRate
          );
        }
      }

      // Synchronized Metronome Click
      if (mixRef.current.metronomeVolume > 0.01) {
        let bIdx = -1;
        for (let b = 0; b < analysis.beats.length; b++) {
          if (t >= analysis.beats[b] - 0.02) {
            bIdx = b;
          } else {
            break;
          }
        }
        if (bIdx >= 0 && bIdx !== lastTriggeredBeatRef.current) {
          lastTriggeredBeatRef.current = bIdx;
          playMetronomeClick(bIdx % 4 === 0, mixRef.current.metronomeVolume);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, analysis, effectivePreviewLimit, playbackRate]);

  // Playback handlers
  const handleTogglePlay = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !analysis) return;

    if (isPlaying) {
      engine.pause();
      setIsPlaying(false);
    } else {
      if (effectivePreviewLimit !== null && engine.getCurrentTime() >= effectivePreviewLimit - 0.1) {
        engine.seek(0);
        setCurrentTime(0);
      }
      lastTriggeredChordIdRef.current = null;
      lastTriggeredBeatRef.current = -1;
      await engine.play();
      setIsPlaying(true);
    }
  }, [isPlaying, analysis, effectivePreviewLimit]);

  const handleSeek = useCallback((timeSec: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.seek(timeSec);
    setCurrentTime(timeSec);
    lastTriggeredChordIdRef.current = null;
    lastTriggeredBeatRef.current = -1;
  }, []);

  const handleSelectChord = useCallback(
    (ch: ChordEvent) => {
      if (effectivePreviewLimit !== null && ch.startTime >= effectivePreviewLimit) {
        setPricingOpen(true);
        return;
      }
      handleSeek(ch.startTime);
      // Audition the chord immediately when paused so musician hears it right away
      if (!isPlaying) {
        const root = mod12(ch.root + transpose);
        const bass = mod12(ch.bass + transpose);
        const q = easyMode ? simplifyQuality(ch.quality) : ch.quality;
        playPianoChord(root, q, easyMode ? root : bass, 0.18);
      }
    },
    [effectivePreviewLimit, handleSeek, isPlaying, transpose, easyMode]
  );

  // Spacebar play/pause shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !analysis || pricingOpen) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
      e.preventDefault();
      handleTogglePlay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [analysis, pricingOpen, handleTogglePlay]);

  // Reset per-song practice settings on new audio load
  const resetSongSession = () => {
    engineRef.current?.pause();
    setIsPlaying(false);
    setCurrentTime(0);
    setLoopStart(null);
    setLoopEnd(null);
    setTranspose(0);
    setCapoFret(0);
    setPlaybackRate(1.0);
    setStatusNotice(null);
    lastTriggeredChordIdRef.current = null;
    lastTriggeredBeatRef.current = -1;
  };

  // Load real user audio file
  const handleFileUpload = async (file: File) => {
    resetSongSession();
    setErrorMsg(null);
    setIsAnalyzing(true);
    setProgress({ stage: `Decodificando "${file.name}"...`, percent: 5 });

    try {
      const ctx = getSharedAudioContext();
      const arrayBuf = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));

      const cleanTitle = file.name.replace(/\.[^.]+$/, "");
      const adapter = createChordApiAdapter(adapterMode);
      const result = await adapter.analyze(decoded, file, cleanTitle, "upload", setProgress);

      engineRef.current?.loadBlob(file);
      setAnalysis(result);
      setActiveTab("studio");
    } catch (err) {
      console.error("Audio decode/analyze error:", err);
      setErrorMsg(
        "No se pudo decodificar este archivo de audio. Prueba con MP3, WAV, M4A, FLAC u OGG válido."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Synthesize & analyze the built-in 32-second Demo track through the real DSP engine
  const handleLoadDemo = async () => {
    resetSongSession();
    setErrorMsg(null);
    setIsAnalyzing(true);
    setProgress({ stage: "Sintetizando pista Demo estéreo (Rhodes, Bajo y Batería)...", percent: 8 });

    try {
      const ctx = getSharedAudioContext();
      const demoBuffer = synthesizeDemoTrack(ctx);
      const wavBlob = audioBufferToWavBlob(demoBuffer);

      const adapter = createChordApiAdapter(adapterMode);
      const result = await adapter.analyze(
        demoBuffer,
        null,
        "Sesión Demo Rumie — Progresión Jazz-Pop (Am7)",
        "demo",
        setProgress
      );

      engineRef.current?.loadBlob(wavBlob);
      setAnalysis(result);
      setActiveTab("studio");
    } catch (err) {
      console.error("Demo synthesis error:", err);
      setErrorMsg("Error al iniciar el motor de audio del navegador.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Optional Gemini structural section enrichment
  const handleEnrichStructure = async () => {
    if (!analysis || isEnrichingStructure) return;
    setIsEnrichingStructure(true);
    setStatusNotice(null);
    try {
      const adapter = createChordApiAdapter(adapterMode);
      const enriched = await adapter.enrichStructure(analysis);
      if (enriched && enriched.length > 0) {
        setAnalysis({ ...analysis, sections: enriched });
        setStatusNotice("Estructura de secciones actualizada para el Cancionero.");
      } else {
        setStatusNotice("Análisis estructural IA no disponible; usando bloques de compases.");
      }
    } finally {
      setIsEnrichingStructure(false);
    }
  };

  // PDF & MIDI export handlers (unlocked for Demo or active Prepaid Plan)
  const canExport = analysis !== null && (analysis.source === "demo" || access.unlocked);

  const handleExportPdf = () => {
    if (!analysis) return;
    if (!canExport) {
      setPricingOpen(true);
      return;
    }
    exportSongbookPdf(analysis, { transpose, capoFret, easyMode, notation });
    setStatusNotice("PDF Cancionero con diagramas descargado correctamente.");
  };

  const handleExportMidi = () => {
    if (!analysis) return;
    if (!canExport) {
      setPricingOpen(true);
      return;
    }
    exportChordsMidi(analysis, { transpose, capoFret, easyMode, notation });
    setStatusNotice("Archivo MIDI armónico (.mid) descargado correctamente.");
  };

  const activeSoundingRoot = activeChord ? mod12(activeChord.root + transpose) : 9;
  const activeSoundingBass = activeChord ? mod12(activeChord.bass + transpose) : 9;
  const activeQuality = activeChord?.quality ?? "m7";

  return (
    <div className="min-h-screen flex flex-col bg-[#06070A] text-[#F5F7FA]">
      <input
        ref={hiddenUploadRef}
        type="file"
        accept=".mp3,.wav,.m4a,.flac,.ogg,audio/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            handleFileUpload(f);
            e.target.value = "";
          }
        }}
        className="hidden"
      />

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#06070A]/90 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              if (analysis) setActiveTab("studio");
            }}
            className="inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-lg bg-[#F25100] flex items-center justify-center shadow-[0_0_16px_rgba(242,81,0,0.45)]">
              <Music className="w-4 h-4 text-white" />
            </span>
            <span className="text-base sm:text-lg font-extrabold tracking-tight text-white">
              Rumie Chord Studio
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <button
              type="button"
              onClick={() => setActiveTab("studio")}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === "studio"
                  ? "text-white"
                  : "hover:text-white"
              }`}
            >
              Estudio en Vivo
            </button>
            <button
              type="button"
              onClick={() => {
                if (analysis) setActiveTab("songbook");
                else handleLoadDemo();
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === "songbook"
                  ? "text-white"
                  : "hover:text-white"
              }`}
            >
              Cancionero
            </button>
            <button
              type="button"
              onClick={() => setPricingOpen(true)}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Planes Prepago
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            {analysis ? (
              <button
                type="button"
                onClick={() => hiddenUploadRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F25100] hover:bg-[#FF6B1A] text-white text-xs font-semibold shadow-[0_0_18px_rgba(242,81,0,0.35)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Subir Canción
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPricingOpen(true)}
                className="px-4 py-2 rounded-lg bg-[#141822] hover:bg-[#1C2230] border border-white/[0.1] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ver Planes
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Canvas */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-6">
        {!analysis || isAnalyzing ? (
          <AudioUploadZone
            isAnalyzing={isAnalyzing}
            progress={progress}
            errorMessage={errorMsg}
            onFileSelected={handleFileUpload}
            onLoadDemo={handleLoadDemo}
          />
        ) : (
          <div className="space-y-5">
            {/* Track Summary & Export Action Row */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-white/[0.08]">
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight truncate">
                  {analysis.title}
                </h1>
                {/* Clean unboxed typographic metadata (Zero-Pill discipline) */}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 text-xs sm:text-sm text-slate-400">
                  <span className="font-mono tabular-nums font-semibold text-white">
                    {analysis.bpm} BPM
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Tonalidad:{" "}
                    <strong className="text-[#10B981] font-semibold">
                      {formatKeyLabel(analysis.key, transpose, notation)}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatTimeMMSS(analysis.duration)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {analysis.chords.length} eventos armónicos
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={access.unlocked || analysis.source === "demo" ? "text-[#10B981]" : "text-[#F59E0B]"}>
                    {analysis.source === "demo"
                      ? "Demo Libre Completo"
                      : access.unlocked
                      ? access.planLabel
                      : "Vista Previa 60s"}
                  </span>
                </div>
              </div>

              {/* Export & Action Controls */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {geminiAvailable && (
                  <button
                    type="button"
                    disabled={isEnrichingStructure}
                    onClick={handleEnrichStructure}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#141822] hover:bg-[#1B2130] border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
                    {isEnrichingStructure ? "Analizando..." : "Detectar Secciones"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#141822] hover:bg-[#1C2230] border border-white/[0.09] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  {!canExport && <Lock className="w-3 h-3 text-[#FF6B1A]" />}
                  <FileText className="w-3.5 h-3.5 text-[#FF6B1A]" />
                  Exportar PDF
                </button>

                <button
                  type="button"
                  onClick={handleExportMidi}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#141822] hover:bg-[#1C2230] border border-white/[0.09] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  {!canExport && <Lock className="w-3 h-3 text-[#FF6B1A]" />}
                  <Download className="w-3.5 h-3.5 text-[#10B981]" />
                  Exportar MIDI (.mid)
                </button>

                {!access.unlocked && analysis.source === "upload" && (
                  <button
                    type="button"
                    onClick={() => setPricingOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F25100] hover:bg-[#FF6B1A] text-white text-xs font-semibold shadow-[0_0_20px_rgba(242,81,0,0.3)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Desbloquear Canción
                  </button>
                )}
              </div>
            </div>

            {statusNotice && (
              <div className="flex items-center justify-between rounded-lg bg-[#10B981]/10 border border-[#10B981]/30 px-4 py-2 text-xs text-[#10B981]">
                <span>{statusNotice}</span>
                <button
                  type="button"
                  onClick={() => setStatusNotice(null)}
                  className="text-slate-400 hover:text-white ml-4 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            )}

            {/* Mobile View Switcher (Studio vs Cancionero) */}
            <div className="flex md:hidden items-center bg-[#0D1017] border border-white/[0.08] rounded-lg p-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab("studio")}
                className={`flex-1 py-2 rounded-md font-semibold transition-colors ${
                  activeTab === "studio" ? "bg-[#F25100] text-white" : "text-slate-400"
                }`}
              >
                Estudio en Vivo
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("songbook")}
                className={`flex-1 py-2 rounded-md font-semibold transition-colors ${
                  activeTab === "songbook" ? "bg-[#F25100] text-white" : "text-slate-400"
                }`}
              >
                Cancionero
              </button>
            </div>

            {/* Live Chord Ribbon */}
            <ChordRibbon
              chords={analysis.chords}
              activeIndex={activeChordIndex}
              currentTime={currentTime}
              currentBeatInBar={currentBeatInBar}
              transpose={transpose}
              capoFret={capoFret}
              easyMode={easyMode}
              preferFlats={preferFlats}
              notation={notation}
              previewLimitSec={effectivePreviewLimit}
              onSelectChord={handleSelectChord}
            />

            {/* Practice Console (Transport, Speed, Transpose, Smart Capo, Mixer) */}
            <PracticeConsole
              isPlaying={isPlaying}
              currentTime={currentTime}
              duration={analysis.duration}
              playbackRate={playbackRate}
              transpose={transpose}
              capoFret={capoFret}
              easyMode={easyMode}
              detectedKey={analysis.key}
              notation={notation}
              capoSuggestions={capoSuggestions}
              mix={mix}
              onTogglePlay={handleTogglePlay}
              onRestart={() => handleSeek(loopStart ?? 0)}
              onPlaybackRateChange={setPlaybackRate}
              onTransposeChange={setTranspose}
              onCapoFretChange={setCapoFret}
              onEasyModeChange={setEasyMode}
              onMixChange={setMix}
            />

            {/* Interactive Waveform Timeline + Loop A-B */}
            <WaveformTimeline
              peaks={analysis.waveformPeaks}
              duration={analysis.duration}
              currentTime={currentTime}
              chords={analysis.chords}
              transpose={transpose}
              capoFret={capoFret}
              easyMode={easyMode}
              preferFlats={preferFlats}
              notation={notation}
              loopStart={loopStart}
              loopEnd={loopEnd}
              previewLimitSec={effectivePreviewLimit}
              onSeek={handleSeek}
              onSetLoopStart={() => {
                setLoopStart(currentTime);
                if (loopEnd !== null && loopEnd <= currentTime) {
                  setLoopEnd(null);
                }
              }}
              onSetLoopEnd={() => {
                if (loopStart === null) {
                  setLoopStart(Math.max(0, currentTime - 4));
                }
                if (loopStart === null || currentTime > loopStart + 0.3) {
                  setLoopEnd(currentTime);
                }
              }}
              onClearLoop={() => {
                setLoopStart(null);
                setLoopEnd(null);
              }}
              onOpenPricing={() => setPricingOpen(true)}
            />

            {/* Main Studio Instruments Stage OR Full Cancionero Focus */}
            {activeTab === "studio" ? (
              <div className="space-y-4">
                {/* Prominent Capsule Selector: Guitar / Piano / Dual View */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div
                    className="inline-flex items-center bg-[#0D1017] border border-white/[0.09] rounded-xl p-1"
                    role="tablist"
                    aria-label="Selector de instrumento visual"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={instrumentView === "guitar"}
                      onClick={() => setInstrumentView("guitar")}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        instrumentView === "guitar"
                          ? "bg-[#F25100] text-white shadow-[0_0_18px_rgba(242,81,0,0.35)]"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Guitar className="w-4 h-4" />
                      Mástil de Guitarra
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={instrumentView === "piano"}
                      onClick={() => setInstrumentView("piano")}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        instrumentView === "piano"
                          ? "bg-[#F25100] text-white shadow-[0_0_18px_rgba(242,81,0,0.35)]"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Piano className="w-4 h-4" />
                      Teclado de Piano
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={instrumentView === "dual"}
                      onClick={() => setInstrumentView("dual")}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        instrumentView === "dual"
                          ? "bg-[#F25100] text-white shadow-[0_0_18px_rgba(242,81,0,0.35)]"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Layers className="w-4 h-4" />
                      Vista Dual
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab("songbook")}
                    className="text-xs font-medium text-slate-400 hover:text-[#FF6B1A] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Ver Cancionero Completo ({analysis.chords.length} acordes) →
                  </button>
                </div>

                {/* Synchronized Instruments */}
                {(instrumentView === "guitar" || instrumentView === "dual") && (
                  <GuitarFretboard
                    root={activeSoundingRoot}
                    quality={activeQuality}
                    capoFret={capoFret}
                    easyMode={easyMode}
                    preferFlats={preferFlats}
                    notation={notation}
                    labelMode={labelMode}
                    leftHanded={leftHanded}
                    voicingIndex={voicingIndex}
                    onVoicingIndexChange={setVoicingIndex}
                    onNotationChange={setNotation}
                    onLabelModeChange={setLabelMode}
                    onLeftHandedChange={setLeftHanded}
                  />
                )}

                {(instrumentView === "piano" || instrumentView === "dual") && (
                  <PianoKeyboard
                    root={activeSoundingRoot}
                    quality={activeQuality}
                    bass={activeSoundingBass}
                    easyMode={easyMode}
                    preferFlats={preferFlats}
                    notation={notation}
                    labelMode={labelMode}
                  />
                )}

                {/* Full Bar Grid below instruments for seamless study */}
                <SongbookGrid
                  chords={analysis.chords}
                  sections={analysis.sections}
                  activeChordId={activeChord?.id ?? null}
                  transpose={transpose}
                  capoFret={capoFret}
                  easyMode={easyMode}
                  preferFlats={preferFlats}
                  notation={notation}
                  previewLimitSec={effectivePreviewLimit}
                  onSelectBar={handleSelectChord}
                  onOpenPricing={() => setPricingOpen(true)}
                />
              </div>
            ) : (
              <SongbookGrid
                chords={analysis.chords}
                sections={analysis.sections}
                activeChordId={activeChord?.id ?? null}
                transpose={transpose}
                capoFret={capoFret}
                easyMode={easyMode}
                preferFlats={preferFlats}
                notation={notation}
                previewLimitSec={effectivePreviewLimit}
                onSelectBar={handleSelectChord}
                onOpenPricing={() => setPricingOpen(true)}
              />
            )}
          </div>
        )}
      </main>

      {/* Clean Studio Footer */}
      <footer className="mt-12 border-t border-white/[0.06] bg-[#06070A]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            <span className="text-slate-300 font-semibold">Rumie Chord Studio</span>{" "}
            · Suite Rumie Music Tools en alianza con Instituto de las Artes de Chile
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleLoadDemo}
              className="hover:text-slate-200 transition-colors cursor-pointer"
            >
              Cargar Demo
            </button>
            <button
              type="button"
              onClick={() => setPricingOpen(true)}
              className="hover:text-slate-200 transition-colors cursor-pointer"
            >
              Planes Prepago
            </button>
          </div>
        </div>
      </footer>

      {/* Prepaid Plans Modal (No Subscription) */}
      <PricingModal
        isOpen={pricingOpen}
        currentAccess={access}
        onClose={() => setPricingOpen(false)}
        onSelectPlan={(plan) => {
          setAccess(plan);
          setStatusNotice(`Plan activado: ${plan.planLabel}. Exportación PDF y MIDI habilitada.`);
        }}
      />
    </div>
  );
}
