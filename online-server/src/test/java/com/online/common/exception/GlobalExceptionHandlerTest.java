package com.online.common.exception;

import org.apache.catalina.connector.ClientAbortException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartException;

import java.io.IOException;
import java.sql.SQLTransientConnectionException;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** What went wrong decides the status: the caller's mistake, the database away, or a real bug. */
class GlobalExceptionHandlerTest {

    @RestController
    static class Broken {
        @GetMapping("/no-transaction")
        void noTransaction() {
            throw new CannotCreateTransactionException("Could not open JPA EntityManager for transaction",
                    new SQLTransientConnectionException("HikariPool-1 - Connection is not available, request timed out"));
        }

        @GetMapping("/no-connection")
        void noConnection() {
            throw new CannotGetJdbcConnectionException("Failed to obtain JDBC Connection");
        }

        @GetMapping("/deadlock")
        void deadlock() {
            throw new CannotAcquireLockException("deadlock detected");
        }

        @GetMapping("/gone")
        void gone() throws IOException {
            throw new ClientAbortException(new IOException("Broken pipe"));
        }

        @GetMapping("/upload")
        void upload() {
            throw new MultipartException("Failed to parse multipart servlet request");
        }

        @GetMapping("/bug")
        void bug() {
            throw new IllegalStateException("select password_hash from app_user");
        }

        @GetMapping("/header")
        void header(@RequestHeader("X-Needed") String needed) {
        }

        @PostMapping(value = "/json", consumes = MediaType.APPLICATION_JSON_VALUE)
        void json(@RequestBody Map<String, Object> body) {
        }
    }

    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new Broken())
            .setControllerAdvice(new GlobalExceptionHandler()).build();

    @Test
    void theDatabaseBeingAwayIs503WhateverWrapsIt() throws Exception {
        for (String path : new String[]{"/no-transaction", "/no-connection"}) {
            mvc.perform(get(path)).andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.detail").value(GlobalExceptionHandler.UNAVAILABLE));
        }
    }

    @Test
    void twoRequestsWaitingOnEachOtherIsAConflictToTryAgain() throws Exception {
        mvc.perform(get("/deadlock")).andExpect(status().isConflict());
    }

    @Test
    void aMalformedRequestIsTheCallersMistake() throws Exception {
        mvc.perform(post("/json").contentType(MediaType.TEXT_PLAIN).content("x"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.detail").value("صيغة الطلب غير صالحة"));
        mvc.perform(get("/header")).andExpect(status().isBadRequest());
        mvc.perform(get("/upload")).andExpect(status().isBadRequest());
    }

    @Test
    void aClosedPageGetsNoAnswerAndIsNoError() throws Exception {
        mvc.perform(get("/gone")).andExpect(status().isOk()).andExpect(content().string(""));
    }

    @Test
    void aBugSaysNothingAboutItself() throws Exception {
        mvc.perform(get("/bug")).andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.reference").exists())
                .andExpect(content().string(not(containsString("password_hash"))));
    }
}
