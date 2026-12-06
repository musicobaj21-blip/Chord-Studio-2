import { jsPDF } from "jspdf";
import type { AnalysisResult, ChordQuality, NotationSystem } from "../types/music";
import { getGuitarVoicings } from "../audio/guitarVoicings";
import {
  formatChordName,
  formatKeyLabel,
  formatTimeMMSS,
  getPianoVoicing,
  mod12,
  shouldPreferFlats,
  simplifyQuality,
} from "../audio/musicTheory";

interface ExportOptions {
  transpose: number;
  capoFret: number;
  easyMode: boolean;
  notation: NotationSystem;
}

function sanitizeFilename(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "rumie_song";
}

// ============================================================================
// 1. REAL PRINT-READY PDF EXPORT (Vector Guitar Diagrams + Piano + Cancionero)
// ============================================================================
export function exportSongbookPdf(
  analysis: AnalysisResult,
  options: ExportOptions
): void {
  const { transpose, capoFret, easyMode, notation } = options;
  const preferFlats = shouldPreferFlats(analysis.key, transpose);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 15;

  // Header Band
  doc.setFillColor(13, 16, 23);
  doc.rect(0, 0, pageW, 30, "F");
  doc.setFillColor(242, 81, 0);
  doc.rect(0, 30, pageW, 1.5, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(analysis.title, margin, 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  const keyText = formatKeyLabel(analysis.key, transpose, notation);
  const metaParts = [
    `${analysis.bpm} BPM`,
    `Tonalidad: ${keyText}`,
    transpose !== 0 ? `Transposición: ${transpose > 0 ? `+${transpose}` : transpose} st` : null,
    capoFret > 0 ? `Capo Traste ${capoFret}` : "Sin Capo",
    easyMode ? "Modo Fácil (Tríadas)" : "Acordes Reales",
  ].filter(Boolean);
  doc.text(metaParts.join("   ·   "), margin, 21);

  doc.setFontSize(8);
  doc.setTextColor(255, 107, 26);
  doc.text("RUMIE CHORD STUDIO · Instituto de las Artes de Chile", pageW - margin, 13, {
    align: "right",
  });
  doc.setTextColor(148, 163, 184);
  doc.text(new Date().toLocaleDateString("es-CL"), pageW - margin, 21, {
    align: "right",
  });

  // Collect Unique Chords for Diagrams
  const uniqueMap = new Map<
    string,
    { shapeRoot: number; soundingRoot: number; quality: ChordQuality; label: string }
  >();
  for (const ch of analysis.chords) {
    const soundingRoot = mod12(ch.root + transpose);
    const shapeRoot = mod12(soundingRoot - capoFret);
    const q = easyMode ? simplifyQuality(ch.quality) : ch.quality;
    const key = `${shapeRoot}:${q}`;
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, {
        shapeRoot,
        soundingRoot,
        quality: q,
        label: formatChordName(shapeRoot, q, { notation, preferFlats }),
      });
    }
  }
  const uniqueChords = Array.from(uniqueMap.values()).slice(0, 12);

  let y = 39;

  // Section 1: Guitar Chord Diagrams
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(
    capoFret > 0
      ? `Diagramas de Guitarra (Formas con Capo en Traste ${capoFret})`
      : "Diagramas de Guitarra",
    margin,
    y
  );
  y += 5;

  const cols = 6;
  const diagW = 26;
  const diagH = 30;
  const gapX = (pageW - margin * 2 - cols * diagW) / Math.max(1, cols - 1);

  uniqueChords.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const dx = margin + col * (diagW + gapX);
    const dy = y + row * (diagH + 8);
    drawPdfGuitarDiagram(doc, dx, dy, diagW, item.shapeRoot, item.quality, item.label);
  });

  const diagramRows = Math.ceil(uniqueChords.length / cols);
  y += diagramRows * (diagH + 8) + 6;

  // Section 2: Cancionero Bar Grid (4 Bars per Row)
  if (y > pageH - 45) {
    doc.addPage();
    y = 20;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Progresión Compás por Compás (Cancionero 4/4)", margin, y);
  y += 6;

  // Group into bars
  const barMap = new Map<number, typeof analysis.chords>();
  for (const ch of analysis.chords) {
    const arr = barMap.get(ch.barIndex) ?? [];
    arr.push(ch);
    barMap.set(ch.barIndex, arr);
  }
  const maxBar = analysis.chords.length > 0 ? Math.max(...analysis.chords.map((c) => c.barIndex)) : -1;

  const cellW = (pageW - margin * 2 - 9) / 4;
  const cellH = 15;
  let colIdx = 0;

  for (let bar = 0; bar <= maxBar; bar++) {
    const list = barMap.get(bar);
    if (!list || list.length === 0) continue;

    // Check if a section starts at this bar
    const secStart = analysis.sections.find((s) => s.startBar === bar);
    if (secStart) {
      if (colIdx !== 0) {
        y += cellH + 3;
        colIdx = 0;
      }
      if (y > pageH - 30) {
        doc.addPage();
        y = 20;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(242, 81, 0);
      doc.text(secStart.label, margin, y + 3);
      y += 6;
    }

    if (y > pageH - 24) {
      doc.addPage();
      y = 20;
    }

    const cx = margin + colIdx * (cellW + 3);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(cx, y, cellW, cellH, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`${String(bar + 1).padStart(2, "0")}`, cx + 2.5, y + 4.5);
    doc.text(formatTimeMMSS(list[0].startTime), cx + cellW - 2.5, y + 4.5, {
      align: "right",
    });

    const chordStr = list
      .map((c) =>
        formatChordName(mod12(c.root + transpose - capoFret), c.quality, {
          notation,
          easyMode,
          preferFlats,
        })
      )
      .join(" / ");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(list.length > 1 ? 10 : 12);
    doc.setTextColor(15, 23, 42);
    doc.text(chordStr, cx + 2.5, y + 11.5);

    colIdx++;
    if (colIdx === 4) {
      colIdx = 0;
      y += cellH + 3;
    }
  }

  // Footer
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    "Generado con Rumie Chord Studio · Rumie Music Tools × Instituto de las Artes de Chile",
    pageW / 2,
    pageH - 8,
    { align: "center" }
  );

  doc.save(`${sanitizeFilename(analysis.title)}_rumie_cancionero.pdf`);
}

function drawPdfGuitarDiagram(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  root: number,
  quality: ChordQuality,
  label: string
): void {
  const voicings = getGuitarVoicings(root, quality);
  const v = voicings[0];
  if (!v) return;

  // Chord Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(label, x + w / 2, y + 4, { align: "center" });

  const gridTop = y + 9;
  const gridLeft = x + 3;
  const gridW = w - 6;
  const gridH = 18;
  const fretsShown = 5;
  const stringStep = gridW / 5;
  const fretStep = gridH / fretsShown;

  const numericFrets = v.frets.filter((f): f is number => f !== null && f > 0);
  const minFret = numericFrets.length > 0 ? Math.min(...numericFrets) : 1;
  const startFret = minFret > 3 ? minFret : 1;

  // Nut or Start Fret Label
  if (startFret === 1) {
    doc.setFillColor(15, 23, 42);
    doc.rect(gridLeft, gridTop - 0.8, gridW, 1.2, "F");
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(242, 81, 0);
    doc.text(`${startFret}fr`, gridLeft - 1.2, gridTop + fretStep * 0.7, { align: "right" });
  }

  // Fret Lines
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.2);
  for (let f = 0; f <= fretsShown; f++) {
    const fy = gridTop + f * fretStep;
    doc.line(gridLeft, fy, gridLeft + gridW, fy);
  }
  // String Lines (0 = 6th low E on left .. 5 = 1st high E on right)
  for (let s = 0; s < 6; s++) {
    const sx = gridLeft + s * stringStep;
    doc.line(sx, gridTop, sx, gridTop + gridH);
  }

  // Dots / Open / Muted
  for (let s = 0; s < 6; s++) {
    const f = v.frets[s];
    const sx = gridLeft + s * stringStep;
    if (f === null) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text("x", sx, gridTop - 1.6, { align: "center" });
    } else if (f === 0) {
      doc.setDrawColor(16, 185, 129);
      doc.setLineWidth(0.35);
      doc.circle(sx, gridTop - 2.3, 1.0, "S");
    } else {
      const rel = f - startFret + 1;
      if (rel >= 1 && rel <= fretsShown) {
        const fy = gridTop + (rel - 0.5) * fretStep;
        const isRoot = mod12([4, 9, 2, 7, 11, 4][s] + f) === root;
        if (isRoot) {
          doc.setFillColor(242, 81, 0);
        } else {
          doc.setFillColor(15, 23, 42);
        }
        doc.circle(sx, fy, 1.35, "F");
      }
    }
  }
}

// ============================================================================
// 2. REAL STANDARD MIDI FILE (.mid) EXPORT (SMF Format 1)
// ============================================================================
function encodeVarLen(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function uint32Bytes(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function uint16Bytes(n: number): number[] {
  return [(n >>> 8) & 0xff, n & 0xff];
}

function stringBytes(s: string): number[] {
  return Array.from(s).map((c) => c.charCodeAt(0) & 0x7f);
}

function buildMidiTrack(events: number[]): number[] {
  return [
    ...stringBytes("MTrk"),
    ...uint32Bytes(events.length),
    ...events,
  ];
}

export function exportChordsMidi(
  analysis: AnalysisResult,
  options: ExportOptions
): void {
  const { transpose, easyMode } = options;
  const ppq = 480;
  const bpm = Math.max(40, Math.min(240, analysis.bpm || 120));
  const microPerBeat = Math.round(60_000_000 / bpm);

  // Track 0: Tempo & Time Signature Meta Track
  const track0Events: number[] = [
    // Track name
    0x00, 0xff, 0x03, ...encodeVarLen(analysis.title.length), ...stringBytes(analysis.title),
    // Tempo
    0x00, 0xff, 0x51, 0x03,
    (microPerBeat >>> 16) & 0xff,
    (microPerBeat >>> 8) & 0xff,
    microPerBeat & 0xff,
    // 4/4 time signature
    0x00, 0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08,
    // End of track
    0x00, 0xff, 0x2f, 0x00,
  ];

  // Track 1: Polyphonic Chords Track
  interface MidiMsg {
    tick: number;
    bytes: number[];
  }
  const msgs: MidiMsg[] = [];
  // Program Change 0 (Acoustic Grand Piano) on Channel 0
  msgs.push({ tick: 0, bytes: [0xc0, 0x00] });

  const secondsToTicks = (sec: number) => Math.max(0, Math.round((sec * bpm / 60) * ppq));

  for (const ch of analysis.chords) {
    const startTick = secondsToTicks(ch.startTime);
    const endTick = Math.max(startTick + ppq / 2, secondsToTicks(ch.endTime) - 12);
    const root = mod12(ch.root + transpose);
    const bass = mod12(ch.bass + transpose);
    const q = easyMode ? simplifyQuality(ch.quality) : ch.quality;
    const voicing = getPianoVoicing(root, q, easyMode ? root : bass);

    const allMidis = [
      voicing.leftBassMidi,
      ...voicing.rightMidis.map((m) => m.midi),
    ];

    for (const midi of allMidis) {
      msgs.push({ tick: startTick, bytes: [0x90, midi & 0x7f, 88] });
      msgs.push({ tick: endTick, bytes: [0x80, midi & 0x7f, 0] });
    }
  }

  msgs.sort((a, b) => a.tick - b.tick);

  const track1Events: number[] = [];
  const trackLabel = "Rumie Chord Studio";
  track1Events.push(0x00, 0xff, 0x03, ...encodeVarLen(trackLabel.length), ...stringBytes(trackLabel));

  let prevTick = 0;
  for (const m of msgs) {
    const delta = Math.max(0, m.tick - prevTick);
    prevTick = m.tick;
    track1Events.push(...encodeVarLen(delta), ...m.bytes);
  }
  track1Events.push(0x00, 0xff, 0x2f, 0x00);

  // Header Chunk: MThd, length=6, format=1, nTracks=2, division=480
  const header = [
    ...stringBytes("MThd"),
    ...uint32Bytes(6),
    ...uint16Bytes(1),
    ...uint16Bytes(2),
    ...uint16Bytes(ppq),
  ];

  const fileBytes = new Uint8Array([
    ...header,
    ...buildMidiTrack(track0Events),
    ...buildMidiTrack(track1Events),
  ]);

  const blob = new Blob([fileBytes], { type: "audio/midi" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${sanitizeFilename(analysis.title)}_rumie_chords.mid`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
