import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // Session & access validation endpoint (ready to proxy to Laravel VPS backend)
  app.get("/api/chords/session", (req, res) => {
    const adminBypass = req.query.admin === "1";
    res.json({
      authenticated: adminBypass,
      provider: "rumie-local-session",
      planId: adminBypass ? "admin_test" : "free",
      planLabel: adminBypass ? "Acceso Admin / Prueba" : "Vista Previa Gratuita (60s)",
      unlocked: adminBypass,
      previewLimitSec: 60,
      vpsConfigured: Boolean(process.env.VPS_MIR_API_URL),
      geminiAvailable: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Optional Gemini structural analysis endpoint (server-side only, never exposes API key)
  app.post("/api/chords/structure", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: "GEMINI_UNAVAILABLE",
        message: "Análisis estructural asistido no configurado en este entorno.",
      });
    }

    const { title, bpm, keyLabel, progression } = req.body as {
      title?: string;
      bpm?: number;
      keyLabel?: string;
      progression?: Array<{ bar: number; chord: string; startTime: number }>;
    };

    if (!Array.isArray(progression) || progression.length === 0) {
      return res.status(400).json({ error: "INVALID_PROGRESSION" });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const compactBars = progression
        .slice(0, 64)
        .map((p) => `Compás ${p.bar + 1} (${p.startTime.toFixed(1)}s): ${p.chord}`)
        .join("\n");

      const prompt = `Analiza esta progresión de acordes detectada automáticamente por DSP para la canción "${title || "Sin título"}" (${bpm || 120} BPM, tonalidad ${keyLabel || "Desconocida"}).
Agrupa los compases en secciones musicales coherentes en español (ej: Intro, Estrofa, Pre-Coro, Coro, Puente, Ciclo Armónico, Outro) y da un consejo breve de práctica (máx 12 palabras) para cada sección.
Devuelve entre 2 y 6 secciones cubriendo desde el compás 0 hasta el compás ${Math.max(0, progression[progression.length - 1].bar)}.

Progresión:
${compactBars}`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    startBar: { type: Type.INTEGER },
                    endBar: { type: Type.INTEGER },
                    tip: { type: Type.STRING },
                  },
                  required: ["label", "startBar", "endBar", "tip"],
                },
              },
            },
            required: ["sections"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      return res.json({ sections: parsed.sections ?? [] });
    } catch (err) {
      console.error("Gemini structure error:", err);
      return res.status(500).json({
        error: "GEMINI_ERROR",
        message: "No fue posible obtener sugerencias estructurales en este momento.",
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Rumie Chord Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
