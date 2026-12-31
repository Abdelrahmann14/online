package com.online.auth;

import org.springframework.security.authentication.BadCredentialsException;

/**
 * A wrong password for an account that could not sign in anyway: its signup
 * request waits for staff, or was sent back. Still a failed sign-in and counted
 * as one, but its owner is told about the request instead of being left to think
 * only the password stands in the way (owner, 2026-12-31). The signup form
 * already says as much about an email with a request.
 */
public class RequestSignInException extends BadCredentialsException {
    public RequestSignInException(String message) {
        super(message);
    }
}
