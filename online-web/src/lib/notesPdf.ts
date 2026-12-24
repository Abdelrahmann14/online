// Student notes → a plain white A4 PDF, written the way they typed them.
//
// Arabic shaping in hand-built PDFs needs an embedded font and a shaper, so
// instead each page is drawn on a canvas (the browser shapes Arabic
// correctly with the app's own font) and the pages are wrapped as JPEG
// images in a minimal PDF. No library, nothing leaves the browser.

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

export async function downloadNotesPdf(sheet: NotesSheet, fileName: string): Promise<void> {
  await Promise.all([
    document.fonts.load(`400 26px ${FONT}`),
    document.fonts.load(`700 26px ${FONT}`),
  ]).catch(() => undefined);

  const pages: HTMLCanvasElement[] = [];
  let ctx!: CanvasRenderingContext2D;
  let y = 0;

  const newPage = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    pages.push(c);
    y = M;
  };
  const ensure = (h: number) => {
    if (y + h > H - M) newPage();
  };
  const font = (size: number, bold = false) => {
    ctx.font = `${bold ? 700 : 400} ${size}px ${FONT}`;
  };

  newPage();

  // Header
  font(24, true);
  ctx.fillStyle = ACCENT;
  ctx.fillText("ملخصي", W - M, y + 24);
  y += 70;
  font(44, true);
  ctx.fillStyle = INK;
  for (const line of wrap(ctx, sheet.title, W - 2 * M)) {
    ctx.fillText(line, W - M, y + 44);
    y += 66;
  }
  font(26);
  ctx.fillStyle = MUTED;
  for (const line of wrap(ctx, sheet.subtitle, W - 2 * M)) {
    ctx.fillText(line, W - M, y + 26);
    y += 44;
  }
  font(22);
  ctx.fillText(`${sheet.owner} · ${new Date().toLocaleDateString("ar-EG-u-nu-latn", { dateStyle: "long" })}`, W - M, y + 22);
  y += 50;
  ctx.fillStyle = "#e4e4e4";
  ctx.fillRect(M, y, W - 2 * M, 2);
  y += 50;

  // Notes, one after the other
  const bodyW = W - 2 * M - 70;
  sheet.notes.forEach((n, i) => {
    font(28);
    const lines = n.body.split(/\r?\n/).flatMap((p) => (p.trim() ? wrap(ctx, p, bodyW) : [""]));
    const lineH = 50;
    ensure(Math.min(lines.length, 3) * lineH + (n.at_seconds != null ? 44 : 0));

    // number badge
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.arc(W - M - 22, y + 18, 22, 0, Math.PI * 2);
    ctx.fill();
    font(22, true);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.direction = "ltr";
    ctx.fillText(String(i + 1), W - M - 22, y + 26);
    ctx.textAlign = "right";
    ctx.direction = "rtl";

    const x = W - M - 70;
    if (n.at_seconds != null) {
      font(20, true);
      ctx.fillStyle = MUTED;
      ctx.fillText(`عند الدقيقة ${clock(n.at_seconds)}`, x, y + 22);
      y += 40;
    }
    font(28);
    ctx.fillStyle = INK;
    for (const line of lines) {
      ensure(lineH);
      ctx.fillText(line, x, y + 30);
      y += lineH;
    }
    y += 30;
  });

  // Page numbers
  pages.forEach((c, i) => {
    const g = c.getContext("2d")!;
    g.font = `400 20px ${FONT}`;
    g.fillStyle = "#9a9a9a";
    g.textAlign = "center";
    g.direction = "rtl";
    g.fillText(`صفحة ${i + 1} من ${pages.length}`, W / 2, H - 50);
  });

  const images = await Promise.all(pages.map(toJpeg));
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
