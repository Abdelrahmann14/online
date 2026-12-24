package com.online.common.exception;

import org.springframework.http.HttpStatus;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Rule failures that belong to input fields (e.g. "email already used").
 * The handler adds {@code errors: {field: message}} so a form can show each
 * message under the right input, same shape as bean-validation failures.
 */
public class FieldValidationException extends ApplicationException {

    private final Map<String, String> errors;

    public FieldValidationException(HttpStatus status, String field, String message) {
        super(status, message);
        this.errors = Map.of(field, message);
    }

    /** Several fields at once; {@code detail} is the first message. */
    public FieldValidationException(HttpStatus status, Map<String, String> errors) {
        super(status, errors.values().stream().findFirst().orElse("بيانات غير صالحة"));
        this.errors = new LinkedHashMap<>(errors);
    }

    public Map<String, String> getErrors() {
        return errors;
    }
}
