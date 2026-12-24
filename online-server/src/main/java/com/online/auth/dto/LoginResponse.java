package com.online.auth.dto;

public record LoginResponse(String token, AuthUser user) {}
