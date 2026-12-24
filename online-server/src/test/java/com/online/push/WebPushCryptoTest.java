package com.online.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.Signature;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.util.Arrays;

import org.junit.jupiter.api.Test;

class WebPushCryptoTest {

    // RFC 8291, section 5 and Appendix A.
    private static final String PLAINTEXT = "When I grow up, I want to be a watermelon";
    private static final String AS_PUBLIC =
            "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
    private static final String AS_PRIVATE = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
    private static final String UA_PUBLIC =
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    private static final String SALT = "DGv6ra1nlYgDCS1FRnbzlw";
    private static final String AUTH = "BTBZMqHH6r4Tts7J_aSIgg";
    private static final String BODY =
            "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml"
            + "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT"
            + "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN";

    @Test
    void encryptsTheRfcExampleByteForByte() throws Exception {
        KeyPair as = new KeyPair(WebPushCrypto.publicKey(WebPushCrypto.unb64(AS_PUBLIC)),
                WebPushCrypto.privateKey(WebPushCrypto.unb64(AS_PRIVATE)));

        byte[] body = WebPushCrypto.encrypt(PLAINTEXT.getBytes(StandardCharsets.US_ASCII),
                WebPushCrypto.unb64(UA_PUBLIC), WebPushCrypto.unb64(AUTH), as, WebPushCrypto.unb64(SALT));

        assertThat(WebPushCrypto.b64(body)).isEqualTo(BODY);
    }

    @Test
    void aRealSendUsesAFreshKeyAndSaltEachTime() throws Exception {
        byte[] msg = "رسالة".getBytes(StandardCharsets.UTF_8);
        byte[] a = WebPushCrypto.encrypt(msg, WebPushCrypto.unb64(UA_PUBLIC), WebPushCrypto.unb64(AUTH));
        byte[] b = WebPushCrypto.encrypt(msg, WebPushCrypto.unb64(UA_PUBLIC), WebPushCrypto.unb64(AUTH));

        // header (86) + message + delimiter (1) + GCM tag (16)
        assertThat(a).hasSize(86 + msg.length + 1 + 16);
        assertThat(Arrays.copyOf(a, 16)).isNotEqualTo(Arrays.copyOf(b, 16));
    }

    @Test
    void refusesAPointOffTheCurve() {
        byte[] bad = WebPushCrypto.unb64(UA_PUBLIC);
        bad[64] ^= 1;
        assertThatThrownBy(() -> WebPushCrypto.publicKey(bad)).isInstanceOf(GeneralSecurityException.class);
        assertThatThrownBy(() -> WebPushCrypto.publicKey(new byte[33]))
                .isInstanceOf(GeneralSecurityException.class);
    }

    @Test
    void keyRoundTripAndPairCheck() throws Exception {
        ECPublicKey pub = WebPushCrypto.publicKey(WebPushCrypto.unb64(AS_PUBLIC));
        ECPrivateKey priv = WebPushCrypto.privateKey(WebPushCrypto.unb64(AS_PRIVATE));

        assertThat(WebPushCrypto.b64(WebPushCrypto.uncompressed(pub))).isEqualTo(AS_PUBLIC);
        assertThat(WebPushCrypto.matches(priv, pub)).isTrue();
        assertThat(WebPushCrypto.matches(priv, WebPushCrypto.publicKey(WebPushCrypto.unb64(UA_PUBLIC))))
                .isFalse();
    }

    @Test
    void vapidTokenIsAnEs256JwtTheServerKeyVerifies() throws Exception {
        ECPrivateKey priv = WebPushCrypto.privateKey(WebPushCrypto.unb64(AS_PRIVATE));
        String jwt = WebPushCrypto.vapidJwt("https://fcm.googleapis.com", "mailto:ops@example.com",
                1_800_000_000L, priv);

        String[] parts = jwt.split("\\.");
        assertThat(parts).hasSize(3);
        assertThat(new String(WebPushCrypto.unb64(parts[0]), StandardCharsets.UTF_8))
                .isEqualTo("{\"typ\":\"JWT\",\"alg\":\"ES256\"}");
        assertThat(new String(WebPushCrypto.unb64(parts[1]), StandardCharsets.UTF_8)).isEqualTo(
                "{\"aud\":\"https://fcm.googleapis.com\",\"exp\":1800000000,\"sub\":\"mailto:ops@example.com\"}");

        byte[] sig = WebPushCrypto.unb64(parts[2]);
        assertThat(sig).hasSize(64);
        Signature v = Signature.getInstance("SHA256withECDSAinP1363Format");
        v.initVerify(WebPushCrypto.publicKey(WebPushCrypto.unb64(AS_PUBLIC)));
        v.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
        assertThat(v.verify(sig)).isTrue();
    }
}
