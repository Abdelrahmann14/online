package com.online.push;

import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECFieldFp;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;
import java.util.Base64;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * The two pieces of Web Push that need cryptography, written against the JDK
 * alone so the feature adds no library.
 *
 * <ul>
 *   <li>{@link #encrypt}: RFC 8291 message encryption ("aes128gcm", RFC 8188).
 *       The push service carries the message but cannot read it; only the
 *       browser holding the subscription's private key can.</li>
 *   <li>{@link #vapidJwt}: the RFC 8292 token that tells the push service the
 *       message comes from the server the browser subscribed to.</li>
 * </ul>
 *
 * <p>Keys travel the way browsers and every Web Push library print them:
 * base64url, a public key as the 65-byte uncompressed P-256 point and a
 * private key as its 32-byte scalar. {@code WebPushCryptoTest} pins the
 * encryption to the worked example in RFC 8291 Appendix A.
 */
public final class WebPushCrypto {

    /** One record: every message fits in it, so the record size is fixed. */
    private static final int RECORD_SIZE = 4096;

    private static final byte[] KEY_INFO = "WebPush: info\0".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] CEK_INFO = "Content-Encoding: aes128gcm\0".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] NONCE_INFO = "Content-Encoding: nonce\0".getBytes(StandardCharsets.US_ASCII);

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final ECParameterSpec P256 = p256();

    private WebPushCrypto() {
    }

    /** Encrypts with a fresh server key pair and salt, as every real send must. */
    public static byte[] encrypt(byte[] plaintext, byte[] uaPublic, byte[] authSecret)
            throws GeneralSecurityException {
        KeyPairGenerator gen = KeyPairGenerator.getInstance("EC");
        gen.initialize(P256, RANDOM);
        byte[] salt = new byte[16];
        RANDOM.nextBytes(salt);
        return encrypt(plaintext, uaPublic, authSecret, gen.generateKeyPair(), salt);
    }

    /**
     * The whole RFC 8291 computation with the random inputs given, which is
     * what lets the test replay the RFC's example byte for byte.
     *
     * @return the request body: the 86-byte header followed by the ciphertext
     */
    static byte[] encrypt(byte[] plaintext, byte[] uaPublic, byte[] authSecret, KeyPair asKeys,
            byte[] salt) throws GeneralSecurityException {
        ECPublicKey uaKey = publicKey(uaPublic);
        byte[] asPublic = uncompressed((ECPublicKey) asKeys.getPublic());

        KeyAgreement ecdh = KeyAgreement.getInstance("ECDH");
        ecdh.init(asKeys.getPrivate());
        ecdh.doPhase(uaKey, true);
        byte[] ecdhSecret = ecdh.generateSecret();

        // Combine the ECDH secret with the browser's auth secret.
        byte[] prkKey = hmac(authSecret, ecdhSecret);
        byte[] ikm = hmac(prkKey, concat(KEY_INFO, uaPublic, asPublic, new byte[] {1}));

        // Then derive the content key and nonce from it and the salt.
        byte[] prk = hmac(salt, ikm);
        byte[] cek = Arrays.copyOf(hmac(prk, concat(CEK_INFO, new byte[] {1})), 16);
        byte[] nonce = Arrays.copyOf(hmac(prk, concat(NONCE_INFO, new byte[] {1})), 12);

        // A single record, so its delimiter is 0x02 ("last record") and there
        // is no padding.
        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
        byte[] ciphertext = aes.doFinal(concat(plaintext, new byte[] {2}));

        ByteBuffer header = ByteBuffer.allocate(16 + 4 + 1 + asPublic.length);
        header.put(salt).putInt(RECORD_SIZE).put((byte) asPublic.length).put(asPublic);
        return concat(header.array(), ciphertext);
    }

    /**
     * The VAPID token for one push service.
     *
     * @param audience the push service's origin, e.g. {@code https://fcm.googleapis.com}
     * @param subject  a contact for the push service, {@code mailto:} or {@code https:}
     */
    public static String vapidJwt(String audience, String subject, long expiresAtEpochSecond,
            ECPrivateKey key) throws GeneralSecurityException {
        String header = b64("{\"typ\":\"JWT\",\"alg\":\"ES256\"}".getBytes(StandardCharsets.UTF_8));
        String claims = b64(("{\"aud\":\"" + json(audience) + "\",\"exp\":" + expiresAtEpochSecond
                + ",\"sub\":\"" + json(subject) + "\"}").getBytes(StandardCharsets.UTF_8));
        String signingInput = header + "." + claims;
        // P1363 is the raw r||s that JWS ES256 wants, not the DER envelope.
        Signature es256 = Signature.getInstance("SHA256withECDSAinP1363Format");
        es256.initSign(key);
        es256.update(signingInput.getBytes(StandardCharsets.US_ASCII));
        return signingInput + "." + b64(es256.sign());
    }

    /**
     * Whether a key pair belongs together: signs with one and checks with the
     * other. Run once at start-up, so a half-pasted key turns push off loudly
     * instead of every push service rejecting every message quietly.
     */
    public static boolean matches(ECPrivateKey priv, ECPublicKey pub) {
        try {
            byte[] probe = "online-vapid-check".getBytes(StandardCharsets.US_ASCII);
            Signature s = Signature.getInstance("SHA256withECDSA");
            s.initSign(priv);
            s.update(probe);
            byte[] sig = s.sign();
            s.initVerify(pub);
            s.update(probe);
            return s.verify(sig);
        } catch (GeneralSecurityException e) {
            return false;
        }
    }

    /**
     * A P-256 public key from its 65-byte uncompressed form.
     *
     * <p>The point is checked against the curve equation first: RFC 8291
     * section 7 requires it, because ECDH against a point off the curve can
     * leak the private key it is combined with.
     */
    public static ECPublicKey publicKey(byte[] uncompressed) throws GeneralSecurityException {
        if (uncompressed == null || uncompressed.length != 65 || uncompressed[0] != 4) {
            throw new GeneralSecurityException("not an uncompressed P-256 point");
        }
        BigInteger x = new BigInteger(1, Arrays.copyOfRange(uncompressed, 1, 33));
        BigInteger y = new BigInteger(1, Arrays.copyOfRange(uncompressed, 33, 65));
        BigInteger p = ((ECFieldFp) P256.getCurve().getField()).getP();
        BigInteger lhs = y.modPow(BigInteger.TWO, p);
        BigInteger rhs = x.pow(3).add(P256.getCurve().getA().multiply(x)).add(P256.getCurve().getB()).mod(p);
        if (x.compareTo(p) >= 0 || y.compareTo(p) >= 0 || !lhs.equals(rhs)) {
            throw new GeneralSecurityException("point is not on P-256");
        }
        return (ECPublicKey) KeyFactory.getInstance("EC")
                .generatePublic(new ECPublicKeySpec(new ECPoint(x, y), P256));
    }

    /** A P-256 private key from its 32-byte scalar. */
    public static ECPrivateKey privateKey(byte[] scalar) throws GeneralSecurityException {
        if (scalar == null || scalar.length != 32) {
            throw new GeneralSecurityException("not a 32-byte P-256 scalar");
        }
        return (ECPrivateKey) KeyFactory.getInstance("EC")
                .generatePrivate(new ECPrivateKeySpec(new BigInteger(1, scalar), P256));
    }

    /** The 65-byte uncompressed form: 0x04, then X and Y, each 32 bytes. */
    public static byte[] uncompressed(ECPublicKey key) {
        byte[] out = new byte[65];
        out[0] = 4;
        fixed32(key.getW().getAffineX(), out, 1);
        fixed32(key.getW().getAffineY(), out, 33);
        return out;
    }

    public static byte[] unb64(String s) {
        return Base64.getUrlDecoder().decode(s.trim().replace('+', '-').replace('/', '_').replace("=", ""));
    }

    public static String b64(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    // BigInteger drops leading zeros and may add a sign byte; a coordinate is
    // always exactly 32 bytes on the wire.
    private static void fixed32(BigInteger v, byte[] out, int at) {
        byte[] raw = v.toByteArray();
        int from = Math.max(0, raw.length - 32);
        int len = raw.length - from;
        System.arraycopy(raw, from, out, at + 32 - len, len);
    }

    private static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return mac.doFinal(data);
    }

    private static byte[] concat(byte[]... parts) {
        int n = 0;
        for (byte[] p : parts) {
            n += p.length;
        }
        ByteBuffer b = ByteBuffer.allocate(n);
        for (byte[] p : parts) {
            b.put(p);
        }
        return b.array();
    }

    private static String json(String s) {
        return s.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    private static ECParameterSpec p256() {
        try {
            AlgorithmParameters params = AlgorithmParameters.getInstance("EC");
            params.init(new ECGenParameterSpec("secp256r1"));
            return params.getParameterSpec(ECParameterSpec.class);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("P-256 is not available in this JDK", e);
        }
    }
}
