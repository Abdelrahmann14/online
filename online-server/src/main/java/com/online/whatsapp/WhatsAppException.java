package com.online.whatsapp;

/** The WhatsApp service could not do what was asked. */
public class WhatsAppException extends RuntimeException {

    /**
     * NOT_CONNECTED covers the bridge being down: nothing was sent. RESTING:
     * WhatsApp asked the number to stop for some hours. BUSY: this hour's checks
     * are used up, or too many are waiting. REFUSED: WhatsApp turned the message
     * down. FAILED: WhatsApp gave no usable answer.
     */
    public enum Reason {
        NOT_CONNECTED, RESTING, BUSY, NOT_ON_WHATSAPP, REFUSED, FAILED;

        /** Will be fine later with nothing changed: the message can simply wait. */
        public boolean passes() {
            return this == NOT_CONNECTED || this == RESTING || this == BUSY;
        }
    }

    private final Reason reason;

    public WhatsAppException(Reason reason) {
        super(reason.name());
        this.reason = reason;
    }

    public Reason reason() {
        return reason;
    }
}
