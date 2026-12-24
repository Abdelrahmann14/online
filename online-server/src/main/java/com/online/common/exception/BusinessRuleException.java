package com.online.common.exception;

import org.springframework.http.HttpStatus;

/** A request that is well-formed but violates a business rule (409/422). */
public class BusinessRuleException extends ApplicationException {
    public BusinessRuleException(String message) {
        super(HttpStatus.CONFLICT, message);
    }

    public BusinessRuleException(HttpStatus status, String message) {
        super(status, message);
    }

    /** A plain validation error in what was sent (422), as opposed to a real
     *  conflict with the current state of the data (409). */
    public static BusinessRuleException invalid(String message) {
        return new BusinessRuleException(HttpStatus.UNPROCESSABLE_ENTITY, message);
    }
}
