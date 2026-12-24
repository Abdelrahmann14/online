package com.online.common.exception;

import org.springframework.http.HttpStatus;

public class TooManyAttemptsException extends ApplicationException {
    public TooManyAttemptsException(String message) {
        super(HttpStatus.TOO_MANY_REQUESTS, message);
    }
}
