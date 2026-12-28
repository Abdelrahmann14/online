package com.online.common.storage;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ImageSanitizerTest {

    private final ImageSanitizer sanitizer = new ImageSanitizer();

    @Test
    void subsamplingKeepsTheDecodedPictureBetweenOnceAndTwiceTheOutput() {
        assertThat(ImageSanitizer.subsampling(0.5)).isEqualTo(1);
        assertThat(ImageSanitizer.subsampling(2.0)).isEqualTo(1);
        assertThat(ImageSanitizer.subsampling(2.5)).isEqualTo(2);
        assertThat(ImageSanitizer.subsampling(4.0)).isEqualTo(2);
        assertThat(ImageSanitizer.subsampling(25.0)).isEqualTo(13);
        for (double ratio = 1; ratio < 60; ratio += 0.37) {
            assertThat(ratio / ImageSanitizer.subsampling(ratio)).isBetween(1.0, 2.0);
        }
    }

    @Test
    void aLargePictureComesOutAtTheRequestedSizeWithItsCentreKept() throws Exception {
        // Left half blue, right half red; the square crop is taken from the centre.
        MockMultipartFile file = png(3300, 2000);

        BufferedImage within = read(sanitizer.toJpegWithin(file, 800));
        assertThat(within.getWidth()).isEqualTo(800);
        assertThat(within.getHeight()).isEqualTo(485);

        BufferedImage square = read(sanitizer.toJpeg(file, 256, 256));
        assertThat(square.getWidth()).isEqualTo(256);
        assertThat(square.getHeight()).isEqualTo(256);
        assertThat(new Color(square.getRGB(40, 128)).getBlue()).isGreaterThan(200);
        assertThat(new Color(square.getRGB(216, 128)).getRed()).isGreaterThan(200);
    }

    /** Java reads these as well: they are refused, not decoded. */
    @Test
    void onlyJpegAndPngAreAccepted() throws Exception {
        for (String format : java.util.List.of("gif", "bmp", "tiff")) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            assertThat(ImageIO.write(new BufferedImage(40, 40, BufferedImage.TYPE_INT_RGB), format, bytes)).isTrue();
            MockMultipartFile file = new MockMultipartFile("file", "a.jpg", "image/jpeg", bytes.toByteArray());
            assertThatThrownBy(() -> sanitizer.toJpeg(file, 20, 20)).as(format).hasMessageContaining("JPG أو PNG");
        }
        ByteArrayOutputStream jpeg = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(40, 40, BufferedImage.TYPE_INT_RGB), "jpg", jpeg);
        assertThat(sanitizer.toJpeg(new MockMultipartFile("file", "a", null, jpeg.toByteArray()), 20, 20)).isNotEmpty();
    }

    private static MockMultipartFile png(int width, int height) throws Exception {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.BLUE);
        g.fillRect(0, 0, width / 2, height);
        g.setColor(Color.RED);
        g.fillRect(width / 2, 0, width - width / 2, height);
        g.dispose();
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(img, "png", bytes);
        return new MockMultipartFile("file", "big.png", "image/png", bytes.toByteArray());
    }

    private static BufferedImage read(byte[] jpeg) throws Exception {
        return ImageIO.read(new ByteArrayInputStream(jpeg));
    }
}
