// Student notes → a plain white A4 PDF, written the way they typed them.
//
// Arabic shaping in hand-built PDFs needs an embedded font and a shaper, so
// instead each page is drawn on a canvas (the browser shapes Arabic
// correctly with the app's own font) and the pages are wrapped as JPEG
// images in a minimal PDF. No library, nothing leaves the browser.
//
// The text is laid out first and drawn after, one page at a time on the same
// canvas: a canvas per page (9 MB each) runs a phone out of memory.

import { formatDate } from "@/lib/format";

export type NotesSheet = {
  title: string;
  subtitle: string;
  owner: string;
  notes: { body: string; at_seconds: number | null }[];
};

const W = 1240; // A4 at 150 dpi
const H = 1754;
const M = 110; // page margin
const FONT = '"Noto Kufi Arabic", system-ui, sans-serif';
const INK = "#1d1c1d";
const MUTED = "#6b6a6b";
const ACCENT = "#611f69";

type Draw = (ctx: CanvasRenderingContext2D) => void;

export async function downloadNotesPdf(sheet: NotesSheet, fileName: string): Promise<void> {
  // With a sample of both scripts: fonts come in one file per script.
  await Promise.all([
    document.fonts.load(`400 26px ${FONT}`, "نص Text 1"),
    document.fonts.load(`700 26px ${FONT}`, "نص Text 1"),
  ]).catch(() => undefined);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");

  const pages: Draw[][] = [];
  let y = 0;
  const newPage = () => {
    pages.push([]);
    y = M;
  };
  const ensure = (h: number) => {
    if (y + h > H - M) newPage();
  };
  const draw = (d: Draw) => pages[pages.length - 1].push(d);
  const text = (s: string, x: number, baseline: number, size: number, color: string, bold = false) =>
    draw((c) => {
      c.font = fontOf(size, bold);
      c.fillStyle = color;
      c.fillText(s, x, baseline);
    });
  const lines = (s: string, max: number, size: number, bold = false) => {
    ctx.font = fontOf(size, bold);
    return wrap(ctx, s, max);
  };

  newPage();

  // Header
  text("ملخصي", W - M, y + 24, 24, ACCENT, true);
  y += 70;
  for (const line of lines(sheet.title, W - 2 * M, 44, true)) {
    text(line, W - M, y + 44, 44, INK, true);
    y += 66;
  }
  for (const line of lines(sheet.subtitle, W - 2 * M, 26)) {
    text(line, W - M, y + 26, 26, MUTED);
    y += 44;
  }
  text(`${sheet.owner} · ${formatDate(new Date())}`, W - M, y + 22, 22, MUTED);
  y += 50;
  const rule = y;
  draw((c) => {
    c.fillStyle = "#e4e4e4";
    c.fillRect(M, rule, W - 2 * M, 2);
  });
  y += 50;

  // Notes, one after the other
  const bodyW = W - 2 * M - 70;
  sheet.notes.forEach((n, i) => {
    const body = n.body.split(/\r?\n/).flatMap((p) => (p.trim() ? lines(p, bodyW, 28) : [""]));
    const lineH = 50;
    ensure(Math.min(body.length, 3) * lineH + (n.at_seconds != null ? 44 : 0));

    // number badge
    const top = y;
    draw((c) => {
      c.fillStyle = ACCENT;
      c.beginPath();
      c.arc(W - M - 22, top + 18, 22, 0, Math.PI * 2);
      c.fill();
      c.font = fontOf(22, true);
      c.fillStyle = "#ffffff";
      c.textAlign = "center";
      c.direction = "ltr";
      c.fillText(String(i + 1), W - M - 22, top + 26);
      c.textAlign = "right";
      c.direction = "rtl";
    });

    const x = W - M - 70;
    if (n.at_seconds != null) {
      text(`عند الدقيقة ${clock(n.at_seconds)}`, x, y + 22, 20, MUTED, true);
      y += 40;
    }
    for (const line of body) {
      ensure(lineH);
      text(line, x, y + 30, 28, INK);
      y += lineH;
    }
    y += 30;
  });

  const images: Awaited<ReturnType<typeof toJpeg>>[] = [];
  for (const [i, ops] of pages.entries()) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    for (const op of ops) op(ctx);
    ctx.font = fontOf(20);
    ctx.fillStyle = "#9a9a9a";
    ctx.textAlign = "center";
    ctx.fillText(`صفحة ${i + 1} من ${pages.length}`, W / 2, H - 50);
    images.push(await toJpeg(canvas));
  }
  // Hand the memory back now, not whenever the canvas is collected.
  canvas.width = canvas.height = 0;
  const blob = buildPdf(images);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fontOf = (size: number, bold = false) => `${bold ? 700 : 400} ${size}px ${FONT}`;

/** Greedy word wrap; words longer than the line are split by character. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= max) {
      line = next;
      continue;
    }
    if (line) out.push(line);
    if (ctx.measureText(word).width <= max) {
      line = word;
      continue;
    }
    let chunk = "";
    for (const ch of word) {
      if (ctx.measureText(chunk + ch).width > max) {
        out.push(chunk);
        chunk = ch;
      } else chunk += ch;
    }
    line = chunk;
  }
  if (line) out.push(line);
  return out.length ? out : [""];
}

async function toJpeg(c: HTMLCanvasElement): Promise<{ bytes: Uint8Array; w: number; h: number }> {
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("canvas"))), "image/jpeg", 0.9));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
}

/** Minimal PDF: one full-page JPEG per A4 page. */
function buildPdf(images: { bytes: Uint8Array; w: number; h: number }[]): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (p: Uint8Array | string) => {
    const b = typeof p === "string" ? enc.encode(p) : p;
    parts.push(b);
    size += b.length;
  };
  const obj = (n: number, body: () => void) => {
    offsets[n] = size;
    push(`${n} 0 obj\n`);
    body();
    push("\nendobj\n");
  };

  const pw = 595.28;
  const ph = 841.89;
  const pageIds = images.map((_, i) => 3 + i * 3);

  push("%PDF-1.4\n%âãÏÓ\n");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${images.length} >>`));
  images.forEach((img, i) => {
    const page = 3 + i * 3;
    const content = page + 1;
    const image = page + 2;
    obj(page, () =>
      push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>`,
      ),
    );
    const draw = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    obj(content, () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    obj(image, () => {
      push(
        `<< /Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`,
      );
      push(img.bytes);
      push("\nendstream");
    });
  });

  const count = 3 + images.length * 3;
  const xref = size;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) table += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

function clock(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
