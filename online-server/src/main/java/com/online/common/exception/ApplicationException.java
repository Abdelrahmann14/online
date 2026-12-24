package com.online.common.exception;

import org.springframework.http.HttpStatus;

/** Base for domain errors that map to a specific HTTP status with an Arabic message. */
public abstract class ApplicationException extends RuntimeException {
    private final HttpStatus status;

    protected ApplicationException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}
