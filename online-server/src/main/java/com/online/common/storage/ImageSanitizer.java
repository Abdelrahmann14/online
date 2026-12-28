package com.online.common.storage;

import com.online.common.exception.BusinessRuleException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Graphics2D;
import java.awt.Rectangle;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Iterator;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * Turns an uploaded picture into clean JPEG pixels. The upload is decoded as an
 * image (JPEG/PNG only, checked by content, not by name or header), cropped to
 * the target aspect, scaled and re-encoded. Nothing of the original file
 * survives - no metadata, no appended payload, no "image" that is really code.
 *
 * <p>Memory: the reader skips pixels while decoding (source subsampling), so a
 * picture is held at no more than about twice the output size however large
 * the file declares itself, and only {@link #MAX_CONCURRENT} are worked on at
 * once; a burst of uploads waits its turn instead of filling the heap.
 */
@Component
public class ImageSanitizer {

    public static final long MAX_UPLOAD_BYTES = 5L * 1024 * 1024;
    private static final Set<String> ACCEPTED = Set.of("jpeg", "png");
    private static final int MAX_SOURCE_PIXELS = 40_000_000; // decompression-bomb guard
    /** Pictures decoded at the same time. */
    private static final int MAX_CONCURRENT = 2;
    /**
     * How long an upload waits for a turn before it is refused. Short: callers
     * sanitize inside their transaction, so a waiting upload holds a pooled
     * DB connection. A turn takes well under a second.
     */
    private static final long WAIT_SECONDS = 10;

    private final Semaphore turns = new Semaphore(MAX_CONCURRENT, true);

    /** Sets up the read once the header has given the picture's size. */
    @FunctionalInterface
    private interface ReadPlan {
        void prepare(int width, int height, ImageReadParam param);
    }

    /** Center-crops to {@code width x height} and returns JPEG bytes. */
    public byte[] toJpeg(MultipartFile file, int width, int height) {
        requireUpload(file);
        double target = (double) width / height;
        return oneAtATime(() -> {
            BufferedImage src = decode(file, (w, h, param) -> {
                // Center crop to the target aspect ratio, read straight from the file.
                int cw = w;
                int ch = h;
                if ((double) cw / ch > target) cw = (int) Math.round(ch * target);
                else ch = (int) Math.round(cw / target);
                param.setSourceRegion(new Rectangle((w - cw) / 2, (h - ch) / 2, cw, ch));
                subsample(param, Math.min((double) cw / width, (double) ch / height));
            });

            BufferedImage out = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = out.createGraphics();
            try {
                g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
                g.setColor(java.awt.Color.WHITE); // transparent PNGs get a white backdrop
                g.fillRect(0, 0, width, height);
                g.drawImage(src, 0, 0, width, height, null);
            } finally {
                g.dispose();
            }
            return encode(out);
        });
    }

    /**
     * Keeps the whole picture (no crop - e.g. an exam diagram), only scaling it
     * down so its longer side is at most {@code maxSide}. Returns JPEG bytes.
     */
    public byte[] toJpegWithin(MultipartFile file, int maxSide) {
        requireUpload(file);
        return oneAtATime(() -> {
            int[] size = new int[2];
            BufferedImage src = decode(file, (w, h, param) -> {
                size[0] = w;
                size[1] = h;
                subsample(param, (double) Math.max(w, h) / maxSide);
            });
            // Output size from the picture's real size, not the subsampled one.
            double scale = Math.min(1.0, (double) maxSide / Math.max(size[0], size[1]));
            int width = Math.max(1, (int) Math.round(size[0] * scale));
            int height = Math.max(1, (int) Math.round(size[1] * scale));

            BufferedImage out = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = out.createGraphics();
            try {
                g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
                g.setColor(java.awt.Color.WHITE); // transparent PNGs get a white backdrop
                g.fillRect(0, 0, width, height);
                g.drawImage(src, 0, 0, width, height, null);
            } finally {
                g.dispose();
            }
            return encode(out);
        });
    }

    private static void requireUpload(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw bad("اختر صورة أولاً");
        }
        if (file.getSize() > MAX_UPLOAD_BYTES) {
            throw bad("حجم الصورة أكبر من 5 ميجابايت");
        }
    }

    /**
     * Reads every {@code s}-th pixel, {@code s} chosen so the decoded picture
     * is between once and about twice the output size ({@code ratio} = source
     * pixels per output pixel). Smaller pictures are read whole.
     */
    static int subsampling(double ratio) {
        return Math.max(1, (int) Math.ceil(ratio / 2));
    }

    private static void subsample(ImageReadParam param, double ratio) {
        int s = subsampling(ratio);
        if (s > 1) param.setSourceSubsampling(s, s, 0, 0);
    }

    /** Runs one decode-and-encode once a turn is free; refused if none frees up in time. */
    private <T> T oneAtATime(Supplier<T> job) {
        boolean acquired;
        try {
            acquired = turns.tryAcquire(WAIT_SECONDS, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            acquired = false;
        }
        if (!acquired) {
            throw new BusinessRuleException(HttpStatus.SERVICE_UNAVAILABLE,
                    "تعذّر رفع الصورة الآن. حاول مرة أخرى بعد قليل");
        }
        try {
            return job.get();
        } finally {
            turns.release();
        }
    }

    /**
     * Reads the dimensions from the header first and refuses oversized images
     * BEFORE any pixel is decoded (a tiny file can declare a huge canvas).
     */
    private static BufferedImage decode(MultipartFile file, ReadPlan plan) {
        BufferedImage src = null;
        boolean tooLarge = false;
        try (InputStream in = file.getInputStream();
             ImageInputStream iis = ImageIO.createImageInputStream(in)) {
            Iterator<ImageReader> readers = iis == null ? null : ImageIO.getImageReaders(iis);
            if (readers != null && readers.hasNext()) {
                ImageReader reader = readers.next();
                try {
                    // Java also reads GIF, BMP and TIFF: what is not accepted is not decoded either.
                    if (!ACCEPTED.contains(reader.getFormatName().toLowerCase(Locale.ROOT))) {
                        throw new IOException("not a JPEG or PNG");
                    }
                    reader.setInput(iis, true, true);
                    int w = reader.getWidth(0);
                    int h = reader.getHeight(0);
                    long pixels = (long) w * h;
                    if (pixels <= 0 || pixels > MAX_SOURCE_PIXELS) {
                        tooLarge = pixels > MAX_SOURCE_PIXELS;
                    } else {
                        ImageReadParam param = reader.getDefaultReadParam();
                        plan.prepare(w, h, param);
                        src = reader.read(0, param);
                    }
                } finally {
                    reader.dispose();
                }
            }
        } catch (IOException | RuntimeException | OutOfMemoryError e) {
            src = null;
        }
        if (tooLarge) {
            throw bad("أبعاد الصورة كبيرة جداً");
        }
        if (src == null) {
            throw bad("الملف ليس صورة صالحة. استخدم صورة JPG أو PNG");
        }
        return src;
    }

    private static byte[] encode(BufferedImage img) {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ImageOutputStream ios = ImageIO.createImageOutputStream(bytes)) {
            writer.setOutput(ios);
            ImageWriteParam p = writer.getDefaultWriteParam();
            p.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            p.setCompressionQuality(0.85f);
            writer.write(null, new IIOImage(img, null, null), p);
        } catch (IOException e) {
            throw new IllegalStateException("JPEG encode failed", e);
        } finally {
            writer.dispose();
        }
        return bytes.toByteArray();
    }

    private static BusinessRuleException bad(String msg) {
        return new BusinessRuleException(HttpStatus.UNPROCESSABLE_ENTITY, msg);
    }
}
