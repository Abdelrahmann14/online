package com.online.common.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.online.auth.security.JwtAuthEntryPoint;
import com.online.auth.security.JwtAuthenticationFilter;
import com.online.auth.security.JwtService;
import com.online.auth.security.PermissionService;
import com.online.auth.security.TokenRevocation;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** What the URL rules answer before any controller runs. */
@SpringJUnitWebConfig(SecurityRulesTest.App.class)
class SecurityRulesTest {

    private static final JwtService JWT = new JwtService(new JwtProperties("s".repeat(48), 720));
    private static final PermissionService PERMISSIONS = mock(PermissionService.class);

    @Configuration
    @EnableWebMvc
    @EnableWebSecurity
    @Import(SecurityConfig.class)
    static class App {
        @Bean
        JwtAuthEntryPoint entryPoint() {
            return new JwtAuthEntryPoint(new ObjectMapper());
        }

        @Bean
        JwtAuthenticationFilter jwtFilter() {
            return new JwtAuthenticationFilter(JWT, PERMISSIONS, mock(TokenRevocation.class), new ObjectMapper());
        }

        @Bean
        CorsProperties cors() {
            return new CorsProperties(List.of("https://site.example"));
        }

        @Bean
        Endpoints endpoints() {
            return new Endpoints();
        }
    }

    @RestController
    static class Endpoints {
        @GetMapping({"/api/anything", "/api/public/x", "/actuator/metrics"})
        String ok() {
            return "ok";
        }
    }

    @Autowired
    private WebApplicationContext context;
    private MockMvc mvc;
    private String student;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        UUID id = UUID.randomUUID();
        student = "Bearer " + JWT.issue(id, "STUDENT", Instant.now());
        when(PERMISSIONS.authoritiesFor(eq(id), any())).thenReturn(List.of(new SimpleGrantedAuthority("ROLE_STUDENT")));
    }

    @Test
    void withoutASessionOnlyPublicAddressesAnswer() throws Exception {
        mvc.perform(get("/api/public/x")).andExpect(status().isOk());
        mvc.perform(get("/api/anything")).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("يجب تسجيل الدخول للوصول إلى هذه الصفحة"));
    }

    /** 401 means "the session died" to the web app, which then signs the person out. */
    @Test
    void aSignedInAccountIsToldItMayNotNotThatItsSessionDied() throws Exception {
        mvc.perform(get("/api/anything").header("Authorization", student)).andExpect(status().isOk());
        mvc.perform(get("/actuator/metrics").header("Authorization", student)).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value("ليس لديك صلاحية لهذا الإجراء"));
    }

    @Test
    void onlyTheListedSiteMayCallFromABrowserAndItsPreflightIsKept() throws Exception {
        mvc.perform(options("/api/anything").header(HttpHeaders.ORIGIN, "https://site.example")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "PUT")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_MAX_AGE, "3600"))
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS));
        mvc.perform(options("/api/anything").header(HttpHeaders.ORIGIN, "https://elsewhere.example")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET"))
                .andExpect(status().isForbidden());
    }
}
