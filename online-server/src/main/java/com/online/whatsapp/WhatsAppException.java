package com.online.whatsapp;

/** The WhatsApp service could not do what was asked. */
public class WhatsAppException extends RuntimeException {

    /** NOT_CONNECTED covers the service being down: nothing was sent. FAILED:
     *  WhatsApp gave no usable answer. REFUSED: WhatsApp turned the message down. */
    public enum Reason { NOT_CONNECTED, NOT_ON_WHATSAPP, REFUSED, FAILED }

    private final Reason reason;

    public WhatsAppException(Reason reason) {
        super(reason.name());
        this.reason = reason;
    }

    public Reason reason() {
        return reason;
    }
}
