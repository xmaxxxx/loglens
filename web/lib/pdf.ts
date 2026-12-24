import { jsPDF } from "jspdf";
import type { Group, Report } from "./logs";

// US Letter, in points.
const PAGE = { width: 612, height: 792, margin: 54, bottom: 730 };
const WIDTH = PAGE.width - PAGE.margin * 2;
const RIGHT = PAGE.width - PAGE.margin;
const MAX_SAMPLE_LINES = 40;

const INK = "#18222c";
const MUTED = "#5d6b77";
const RULE = "#d5dce2";
const SHADE = "#f3f6f8";
const FIX_SHADE = "#e8f5f2";
const FIX = "#1b7265";
/** The page's error colors, darkened to stay readable on white. */
const COLORS = ["#c8322f", "#b0660f", "#1b7a6c", "#2f63ab", "#7a4da8"];

const FONTS = [
  {
    family: "Sans",
    style: "normal",
    url: new URL(
      "@expo-google-fonts/schibsted-grotesk/400Regular/SchibstedGrotesk_400Regular.ttf",
      import.meta.url,
    ),
  },
  {
    family: "Sans",
    style: "bold",
    url: new URL(
      "@expo-google-fonts/schibsted-grotesk/700Bold/SchibstedGrotesk_700Bold.ttf",
      import.meta.url,
    ),
  },
  {
    family: "Mono",
    style: "normal",
    url: new URL(
      "@expo-google-fonts/jetbrains-mono/400Regular/JetBrainsMono_400Regular.ttf",
      import.meta.url,
    ),
  },
  {
    family: "Mono",
    style: "bold",
    url: new URL(
      "@expo-google-fonts/jetbrains-mono/700Bold/JetBrainsMono_700Bold.ttf",
      import.meta.url,
    ),
  },
];

type Style = { font?: "Sans" | "Mono"; bold?: boolean; size: number; color?: string; leading?: number };

async function loadFonts(doc: jsPDF) {
  await Promise.all(
    FONTS.map(async ({ family, style, url }) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Font failed to load: ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      const name = `${family}-${style}.ttf`;
      doc.addFileToVFS(name, btoa(binary));
      doc.addFont(name, family, style);
    }),
  );
}

export async function createPdf(report: Report): Promise<jsPDF> {
  const doc = new jsPDF({ unit: "pt", format: "letter", compress: true });
  await loadFonts(doc);
  doc.setProperties({ title: "LogLens report", creator: "LogLens" });

  let y = PAGE.margin;

  function applyStyle({ font = "Sans", bold = false, size, color = INK }: Style) {
    doc.setFont(font, bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(color);
  }

  function wrap(text: string, style: Style, width: number): string[] {
    applyStyle(style);
    return doc.splitTextToSize(text.replace(/\t/g, "    "), width);
  }

  const height = (lines: string[], style: Style) => lines.length * style.size * (style.leading ?? 1.45);

  /** Draw lines with their top edge at `top`. */
  function put(lines: string[], x: number, top: number, style: Style) {
    applyStyle(style);
    const step = style.size * (style.leading ?? 1.45);
    lines.forEach((line, i) => doc.text(line, x, top + step * i + style.size));
  }

  /** Start a new page if the next block would not fit. */
  function room(needed: number) {
    if (y + needed <= PAGE.bottom) return;
    doc.addPage();
    y = PAGE.margin;
  }

  function rule() {
    doc.setDrawColor(RULE);
    doc.setLineWidth(0.75);
    doc.line(PAGE.margin, y, RIGHT, y);
  }

  function header() {
    const total = report.groups.reduce((sum, group) => sum + group.count, 0);
    put(["LogLens"], PAGE.margin, y, { size: 11, bold: true });
    applyStyle({ size: 9.5, color: MUTED });
    const date = new Date().toLocaleDateString("en-US", { dateStyle: "long" });
    doc.text(date, RIGHT, y + 11, { align: "right" });
    y += 40;
    put([`${total} error${total === 1 ? "" : "s"}, ${report.groups.length} distinct`], PAGE.margin, y, {
      size: 27,
      bold: true,
    });
    y += 38;
    put([`Found in a log of ${report.line_count} lines. Most common first.`], PAGE.margin, y, {
      size: 10.5,
      color: MUTED,
    });
    y += 32;
  }

  /** A bar per error, so the reader sees what matters before reading on. */
  function overview() {
    const most = Math.max(...report.groups.map((group) => group.count));
    const barWidth = 120;
    const labelX = PAGE.margin + barWidth + 46;
    report.groups.forEach((group, i) => {
      room(21);
      const style: Style = { font: "Mono", size: 8.5 };
      applyStyle(style);
      let label = group.title;
      while (label.length > 1 && doc.getTextWidth(label) > RIGHT - labelX) label = label.slice(0, -1);
      if (label !== group.title) label = `${label.slice(0, -1)}…`;
      doc.setFillColor(COLORS[Math.min(i, COLORS.length - 1)]);
      doc.roundedRect(PAGE.margin, y + 2, Math.max(4, (barWidth * group.count) / most), 9, 2, 2, "F");
      put([`${group.count}×`], PAGE.margin + barWidth + 12, y, { size: 10, bold: true });
      put([label], labelX, y + 1, style);
      y += 21;
    });
    y += 14;
  }

  function strip(group: Group, color: string) {
    doc.setDrawColor(RULE);
    doc.setLineWidth(0.75);
    doc.line(PAGE.margin, y + 6, RIGHT, y + 6);
    doc.setDrawColor(color);
    doc.setLineWidth(2);
    for (const line of group.lines) {
      const x = PAGE.margin + 2 + ((WIDTH - 4) * (line - 1)) / Math.max(1, report.line_count - 1);
      doc.line(x, y + 1, x, y + 11);
    }
    y += 17;
    const shown = group.lines.slice(0, 15).join(", ") + (group.count > 15 ? ", …" : "");
    put([`${group.count === 1 ? "Line" : "Lines"} ${shown} of ${report.line_count}`], PAGE.margin, y, {
      size: 8.5,
      color: MUTED,
    });
    y += 24;
  }

  function paragraph(label: string, text: string) {
    const body: Style = { size: 10.5, leading: 1.5 };
    const lines = wrap(text, body, WIDTH);
    room(17 + height(lines, body));
    put([label], PAGE.margin, y, { size: 10.5, bold: true });
    y += 17;
    put(lines, PAGE.margin, y, body);
    y += height(lines, body) + 11;
  }

  function fix(text: string) {
    const body: Style = { size: 10.5, leading: 1.5 };
    const lines = wrap(text, body, WIDTH - 32);
    const box = height(lines, body) + 40;
    room(box);
    doc.setFillColor(FIX_SHADE);
    doc.roundedRect(PAGE.margin, y, WIDTH, box, 5, 5, "F");
    put(["Suggested fix"], PAGE.margin + 16, y + 11, { size: 10.5, bold: true, color: FIX });
    put(lines, PAGE.margin + 16, y + 28, body);
    y += box + 16;
  }

  function excerpt(sample: string) {
    const style: Style = { font: "Mono", size: 8, leading: 1.5 };
    const step = style.size * 1.5;
    let lines = wrap(sample, style, WIDTH - 24);
    if (lines.length > MAX_SAMPLE_LINES) {
      const hidden = lines.length - MAX_SAMPLE_LINES;
      lines = [...lines.slice(0, MAX_SAMPLE_LINES), `… ${hidden} more lines`];
    }
    room(16 + 20 + step * Math.min(lines.length, 4));
    put(["Log excerpt"], PAGE.margin, y, { size: 8.5, color: MUTED });
    y += 16;
    // A long excerpt continues in a second box on the next page.
    while (lines.length) {
      room(20 + step);
      const part = lines.splice(0, Math.floor((PAGE.bottom - y - 20) / step));
      const box = part.length * step + 18;
      doc.setFillColor(SHADE);
      doc.roundedRect(PAGE.margin, y, WIDTH, box, 5, 5, "F");
      put(part, PAGE.margin + 12, y + 9, style);
      y += box + 10;
    }
  }

  function error(group: Group, index: number) {
    const color = COLORS[Math.min(index, COLORS.length - 1)];
    const titleStyle: Style = { font: "Mono", bold: true, size: 10.5, leading: 1.5 };
    const title = wrap(group.title, titleStyle, WIDTH);
    // Keep the heading with the first part of its explanation.
    room(175 + height(title, titleStyle));
    if (y > PAGE.margin) {
      rule();
      y += 18;
    }
    put([`${group.count}×`], PAGE.margin, y, { size: 24, bold: true, color });
    y += 36;
    put(title, PAGE.margin, y, titleStyle);
    y += height(title, titleStyle) + 8;
    strip(group, color);
    if (group.ai) {
      paragraph("What happened", group.ai.explanation);
      paragraph("Likely cause", group.ai.likely_cause);
      fix(group.ai.suggested_fix);
    } else {
      put(["No AI explanation for this error."], PAGE.margin, y, { size: 10.5, color: MUTED });
      y += 26;
    }
    excerpt(group.sample);
    y += 16;
  }

  function footers() {
    const pages = doc.getNumberOfPages();
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page);
      applyStyle({ size: 8.5, color: MUTED });
      doc.text("AI explanations can be wrong. Check a fix before you run it.", PAGE.margin, 758);
      doc.text(`${page} of ${pages}`, RIGHT, 758, { align: "right" });
    }
  }

  header();
  overview();
  report.groups.forEach(error);
  footers();
  return doc;
}
