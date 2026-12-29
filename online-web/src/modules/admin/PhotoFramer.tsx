import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { TEAM_ARCH } from "@/modules/public/landing/teamApi";

/** What the photo is for: the size it is stored at (like the server's) and the outline it shows in. */
export type PhotoShape = { width: number; height: number; radius: string };
export const TEAM_PHOTO: PhotoShape = { width: 720, height: 900, radius: TEAM_ARCH };
export const CENTER_PHOTO: PhotoShape = { width: 1200, height: 900, radius: "16px" };
export const TOP_STUDENT_PHOTO: PhotoShape = { width: 512, height: 512, radius: "18px" };
const MAX_ZOOM = 3;

/** What stands behind a person cut out of their background, top to bottom. */
const BACKDROPS = {
  gold: { label: "ذهبي", from: "#f0c14e", to: "#d18a1f" },
  purple: { label: "بنفسجي", from: "#cfa6e6", to: "#8a3ea3" },
};
type Backdrop = keyof typeof BACKDROPS;

/** A picked picture and the part of it that shows in its shape. `x`, `y`: the
 *  middle of that part, in pixels of the picture. `backdrop` is set only for a
 *  picture without a background. */
export type Framed = { shape: PhotoShape; file: Blob; w: number; h: number; zoom: number; x: number; y: number; backdrop: Backdrop | null };

/** The largest part of the picture with the shape's proportions, over the zoom. */
function part(f: Framed) {
  const ratio = f.shape.width / f.shape.height;
  const w = Math.min(f.w, f.h * ratio) / f.zoom;
  return { w, h: w / ratio };
}

function keepInside(f: Framed): Framed {
  const { w, h } = part(f);
  const clamp = (v: number, half: number, max: number) => Math.min(Math.max(v, half), max - half);
  return { ...f, x: clamp(f.x, w / 2, f.w), y: clamp(f.y, h / 2, f.h) };
}

const css = (b: Backdrop) => `linear-gradient(${BACKDROPS[b].from}, ${BACKDROPS[b].to})`;

export async function framePicture(file: Blob, shape: PhotoShape): Promise<Framed> {
  const bitmap = await createImageBitmap(file);
  const { width: w, height: h } = bitmap;
  const cutOut = seeThrough(bitmap);
  bitmap.close();
  // Faces are usually above the middle of a picture; a cut-out person starts at the head.
  return keepInside({ shape, file, w, h, zoom: 1, x: w / 2, y: cutOut ? 0 : h * 0.4, backdrop: cutOut ? "gold" : null });
}

/** True for a picture without a background: a good part of it is empty. */
function seeThrough(bitmap: ImageBitmap): boolean {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, 64, 64);
  const { data } = ctx.getImageData(0, 0, 64, 64);
  let empty = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) empty++;
  return empty > 64 * 64 * 0.05;
}

export async function framedJpeg(f: Framed): Promise<Blob> {
  const bitmap = await createImageBitmap(f.file);
  const { w, h } = part(f);
  const { width, height } = f.shape;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const { from, to } = f.backdrop ? BACKDROPS[f.backdrop] : { from: "#ffffff", to: "#ffffff" };
  const paint = ctx.createLinearGradient(0, 0, 0, height);
  paint.addColorStop(0, from);
  paint.addColorStop(1, to);
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, f.x - w / 2, f.y - h / 2, w, h, 0, 0, width, height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("تعذّر تجهيز الصورة"))), "image/jpeg", 0.92),
  );
}

/** The picture in its shape, exactly as it will show on the landing page: drag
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
        className="relative w-full cursor-grab touch-none select-none overflow-hidden bg-fog focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 active:cursor-grabbing"
        style={{
          aspectRatio: `${f.shape.width} / ${f.shape.height}`,
          borderRadius: f.shape.radius,
          background: f.backdrop ? css(f.backdrop) : undefined,
        }}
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
      {f.backdrop && (
        <div role="radiogroup" aria-label="لون الخلفية" className="flex items-center gap-10 text-caption font-semibold text-charcoal">
          لون الخلفية
          {(Object.keys(BACKDROPS) as Backdrop[]).map((b) => (
            <button
              key={b}
              type="button"
              role="radio"
              aria-checked={f.backdrop === b}
              aria-label={BACKDROPS[b].label}
              title={BACKDROPS[b].label}
              onClick={() => onChange({ ...f, backdrop: b })}
              className={`size-[28px] rounded-pills ring-2 ring-offset-2 ring-offset-pure-white focus-visible:outline-none focus-visible:ring-aubergine ${
                f.backdrop === b ? "ring-strong" : "ring-transparent hover:ring-fog"
              }`}
              style={{ background: css(b) }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
