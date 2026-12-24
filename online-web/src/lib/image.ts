/** Shrinks any image the browser can decode so its longer side is at most
 *  `maxSide` (never enlarges) and returns it as a JPEG blob, whole, uncropped. */
export async function fitJpeg(file: Blob, maxSide: number, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("تعذّر قراءة الصورة. جرّب صورة أخرى");
  });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; // transparent PNGs get a white backdrop
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("تعذّر تجهيز الصورة"))), "image/jpeg", quality),
  );
}

/** Center-crops any image the browser can decode to width x height and
 *  returns it as a JPEG blob. Used before uploading pictures, so the server
 *  always receives a plain JPEG (it re-encodes it again anyway). */
export async function toJpeg(file: Blob, width: number, height: number, quality = 0.88): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("تعذّر قراءة الصورة. جرّب صورة أخرى");
  });
  const target = width / height;
  let cw = bitmap.width;
  let ch = bitmap.height;
  if (cw / ch > target) cw = Math.round(ch * target);
  else ch = Math.round(cw / target);
  const sx = Math.round((bitmap.width - cw) / 2);
  const sy = Math.round((bitmap.height - ch) / 2);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; // transparent PNGs get a white backdrop
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, sy, cw, ch, 0, 0, width, height);
  bitmap.close();

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("تعذّر تجهيز الصورة"))), "image/jpeg", quality),
  );
}

/** Like `toJpeg`, but never cuts the picture: one with another shape is shown
 *  whole in the middle, over a blurred copy of itself. */
export async function toWholeJpeg(file: Blob, width: number, height: number, quality = 0.9): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("تعذّر قراءة الصورة. جرّب صورة أخرى");
  });
  // Within 2% of the shape: the crop is a few pixels, not worth a frame.
  if (Math.abs(bitmap.width / bitmap.height / (width / height) - 1) < 0.02) {
    bitmap.close();
    return toJpeg(file, width, height, quality);
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; // transparent PNGs get a white backdrop
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  const place = (scale: number) => {
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    ctx.drawImage(bitmap, (width - w) / 2, (height - h) / 2, w, h);
  };
  // Scaled past the edges, where the blur would fade to white.
  ctx.filter = "blur(32px)";
  place(Math.max(width / bitmap.width, height / bitmap.height) * 1.15);
  ctx.filter = "none";
  ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
  ctx.fillRect(0, 0, width, height);
  place(Math.min(width / bitmap.width, height / bitmap.height));
  bitmap.close();

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("تعذّر تجهيز الصورة"))), "image/jpeg", quality),
  );
}
