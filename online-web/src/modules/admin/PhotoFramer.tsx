import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { TEAM_ARCH } from "@/modules/public/landing/teamApi";

/** Photo size stored for a team member (4:5, like the server's). */
const WIDTH = 720;
const HEIGHT = 900;
const SHAPE = WIDTH / HEIGHT;
const MAX_ZOOM = 3;

/** A picked picture and the part of it that shows in the arch. `x`, `y`: the
 *  middle of that part, in pixels of the picture. */
export type Framed = { file: Blob; w: number; h: number; zoom: number; x: number; y: number };

/** The largest 4:5 part of the picture, over the zoom. */
function part(f: Framed) {
  const w = Math.min(f.w, f.h * SHAPE) / f.zoom;
  return { w, h: w / SHAPE };
}

function keepInside(f: Framed): Framed {
  const { w, h } = part(f);
  const clamp = (v: number, half: number, max: number) => Math.min(Math.max(v, half), max - half);
  return { ...f, x: clamp(f.x, w / 2, f.w), y: clamp(f.y, h / 2, f.h) };
}

export async function framePicture(file: Blob): Promise<Framed> {
  const bitmap = await createImageBitmap(file);
  const { width: w, height: h } = bitmap;
  bitmap.close();
  // Faces are usually above the middle of a picture.
  return keepInside({ file, w, h, zoom: 1, x: w / 2, y: h * 0.4 });
}

export async function framedJpeg(f: Framed): Promise<Blob> {
  const bitmap = await createImageBitmap(f.file);
  const { w, h } = part(f);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; // transparent PNGs get a white backdrop
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, f.x - w / 2, f.y - h / 2, w, h, 0, 0, WIDTH, HEIGHT);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("تعذّر تجهيز الصورة"))), "image/jpeg", 0.92),
  );
}

/** The picture in the landing page's arch, exactly as it will show there: drag
 *  it (or use the arrow keys) and zoom until the face sits well. */
export function PhotoFramer({ value: f, onChange }: { value: Framed; onChange: (f: Framed) => void }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(f.file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [f.file]);

  const { w, h } = part(f);
  const from = useRef<{ px: number; py: number; x: number; y: number; scale: number } | null>(null);
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    from.current = { px: e.clientX, py: e.clientY, x: f.x, y: f.y, scale: w / e.currentTarget.getBoundingClientRect().width };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = from.current;
    if (!s) return;
    onChange(keepInside({ ...f, x: s.x - (e.clientX - s.px) * s.scale, y: s.y - (e.clientY - s.py) * s.scale }));
  };
  const onUp = () => {
    from.current = null;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!by) return;
    e.preventDefault();
    onChange(keepInside({ ...f, x: f.x + by[0] * w * 0.03, y: f.y + by[1] * h * 0.03 }));
  };

  return (
    <div className="flex flex-col gap-12">
      <div
        role="group"
        tabIndex={0}
        aria-label="ضبط مكان الصورة: اسحبها أو استخدم الأسهم"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKeyDown}
        className="relative aspect-[4/5] w-full cursor-grab touch-none select-none overflow-hidden bg-fog focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 active:cursor-grabbing"
        style={{ borderRadius: TEAM_ARCH }}
      >
        <img
          src={url}
          alt=""
          draggable={false}
          className="absolute max-w-none"
          style={{
            width: `${(f.w / w) * 100}%`,
            left: `${-((f.x - w / 2) / w) * 100}%`,
            top: `${-((f.y - h / 2) / h) * 100}%`,
          }}
        />
      </div>
      <label className="flex items-center gap-10 text-caption font-semibold text-charcoal">
        تكبير
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={f.zoom}
          onChange={(e) => onChange(keepInside({ ...f, zoom: Number(e.target.value) }))}
          className="min-w-0 flex-1 cursor-pointer accent-aubergine"
        />
      </label>
    </div>
  );
}
