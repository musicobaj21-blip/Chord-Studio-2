import type {
  AdapterMode,
  AnalysisProgress,
  AnalysisResult,
  SongSection,
  UserAccessState,
} from "../types/music";
import { analyzeAudioBuffer } from "../audio/chordDetector";
import { formatChordName, formatKeyLabel } from "../audio/musicTheory";

export interface SessionResponse {
  authenticated: boolean;
  provider: string;
  planId: UserAccessState["planId"];
  planLabel: string;
  unlocked: boolean;
  previewLimitSec: number;
  vpsConfigured: boolean;
  geminiAvailable: boolean;
}

export interface ChordRecognitionAdapter {
  readonly mode: AdapterMode;
  analyze(
    audioBuffer: AudioBuffer,
    file: File | null,
    title: string,
    source: "demo" | "upload",
    onProgress?: (p: AnalysisProgress) => void
  ): Promise<AnalysisResult>;
  fetchSession(adminBypass: boolean): Promise<SessionResponse>;
  enrichStructure(result: AnalysisResult): Promise<SongSection[] | null>;
}

/**
 * Default Browser Hybrid DSP Adapter:
 * Runs 100% real Web Audio DSP analysis locally in browser and optionally enriches
 * musical sections (Intro/Estrofa/Coro) via server-side /api/chords/structure.
 */
class BrowserHybridDspAdapter implements ChordRecognitionAdapter {
  readonly mode: AdapterMode = "BROWSER_HYBRID_DSP";

  async analyze(
    audioBuffer: AudioBuffer,
    _file: File | null,
    title: string,
    source: "demo" | "upload",
    onProgress?: (p: AnalysisProgress) => void
  ): Promise<AnalysisResult> {
    const result = await analyzeAudioBuffer(audioBuffer, title, source, onProgress);
    return { ...result, engineMode: this.mode };
  }

  async fetchSession(adminBypass: boolean): Promise<SessionResponse> {
    try {
      const qs = adminBypass ? "?admin=1" : "";
      const res = await fetch(`/api/chords/session${qs}`);
      if (!res.ok) throw new Error("Session check failed");
      return (await res.json()) as SessionResponse;
    } catch {
      return {
        authenticated: adminBypass,
        provider: "browser-offline",
        planId: adminBypass ? "admin_test" : "free",
        planLabel: adminBypass ? "Acceso Admin / Prueba" : "Vista Previa Gratuita (60s)",
        unlocked: adminBypass,
        previewLimitSec: 60,
        vpsConfigured: false,
        geminiAvailable: false,
      };
    }
  }

  async enrichStructure(result: AnalysisResult): Promise<SongSection[] | null> {
    try {
      const progression = result.chords.map((c) => ({
        bar: c.barIndex,
        chord: formatChordName(c.root, c.quality, { notation: "american" }),
        startTime: c.startTime,
      }));

      const res = await fetch("/api/chords/structure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: result.title,
          bpm: result.bpm,
          keyLabel: formatKeyLabel(result.key, 0, "american"),
          progression,
        }),
      });

      if (!res.ok) return null;
      const data = (await res.json()) as {
        sections?: Array<{
          label: string;
          startBar: number;
          endBar: number;
          tip?: string;
        }>;
      };
      if (!Array.isArray(data.sections) || data.sections.length === 0) {
        return null;
      }

      return data.sections.map((sec) => {
        const match = result.chords.find((c) => c.barIndex >= sec.startBar);
        return {
          label: sec.label,
          startBar: sec.startBar,
          endBar: sec.endBar,
          startTime: match?.startTime ?? 0,
          tip: sec.tip,
        };
      });
    } catch {
      return null;
    }
  }
}

/**
 * Future VPS Python MIR API Adapter (Laravel + Python Librosa / Basic Pitch worker).
 * Sends audio file to configured VPS endpoint and parses standardized AnalysisResult;
 * cleanly falls back to Browser DSP if VPS URL is not yet provisioned.
 */
class VpsPythonMirAdapter implements ChordRecognitionAdapter {
  readonly mode: AdapterMode = "VPS_PYTHON_MIR_API";
  private readonly baseUrl: string;
  private readonly fallback = new BrowserHybridDspAdapter();

  constructor(baseUrl?: string) {
    this.baseUrl = (baseUrl || "").replace(/\/+$/, "");
  }

  async analyze(
    audioBuffer: AudioBuffer,
    file: File | null,
    title: string,
    source: "demo" | "upload",
    onProgress?: (p: AnalysisProgress) => void
  ): Promise<AnalysisResult> {
    if (!this.baseUrl || !file) {
      // Fallback cleanly to local browser DSP if no VPS worker is configured or Demo is used
      const local = await this.fallback.analyze(audioBuffer, file, title, source, onProgress);
      return { ...local, engineMode: this.baseUrl ? this.mode : "BROWSER_HYBRID_DSP" };
    }

    onProgress?.({ stage: "Enviando audio a worker Python MIR (Librosa / Basic Pitch)...", percent: 20 });
    const form = new FormData();
    form.append("audio", file);
    form.append("title", title);

    const response = await fetch(`${this.baseUrl}/api/chords/analyze`, {
      method: "POST",
      body: form,
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`Error del servidor MIR (${response.status})`);
    }

    onProgress?.({ stage: "Procesando resultado armónico del servidor...", percent: 92 });
    const payload = (await response.json()) as AnalysisResult;
    return { ...payload, engineMode: this.mode };
  }

  async fetchSession(adminBypass: boolean): Promise<SessionResponse> {
    if (!this.baseUrl) {
      return this.fallback.fetchSession(adminBypass);
    }
    const res = await fetch(`${this.baseUrl}/api/chords/session`, {
      credentials: "include",
    });
    if (!res.ok) {
      return this.fallback.fetchSession(adminBypass);
    }
    return (await res.json()) as SessionResponse;
  }

  async enrichStructure(result: AnalysisResult): Promise<SongSection[] | null> {
    return this.fallback.enrichStructure(result);
  }
}

export function createChordApiAdapter(
  mode: AdapterMode = "BROWSER_HYBRID_DSP"
): ChordRecognitionAdapter {
  const vpsUrl = import.meta.env.VITE_VPS_MIR_API_URL as string | undefined;
  if (mode === "VPS_PYTHON_MIR_API") {
    return new VpsPythonMirAdapter(vpsUrl);
  }
  return new BrowserHybridDspAdapter();
}
