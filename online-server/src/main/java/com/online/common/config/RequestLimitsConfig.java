package com.online.common.config;

import com.fasterxml.jackson.core.StreamReadConstraints;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.boot.web.embedded.tomcat.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.data.web.config.SortHandlerMethodArgumentResolverCustomizer;

import java.util.UUID;

/**
 * Applies app.limits.max-request-bytes to every JSON body, two ways:
 *   - a servlet filter answers 413 for a declared Content-Length over it
 *     (cheap, before Spring Security or any handler runs);
 *   - Jackson refuses a document longer than it while parsing, which also
 *     covers chunked bodies with no Content-Length (GlobalExceptionHandler
 *     turns that into the same 413).
 * Multipart uploads are not touched; spring.servlet.multipart bounds their size,
 * and fewParts how many pieces one may come in.
 */
@Configuration
public class RequestLimitsConfig {

    @Bean
    Jackson2ObjectMapperBuilderCustomizer jsonReadLimits(LimitsProperties limits) {
        StreamReadConstraints constraints = StreamReadConstraints.builder()
                .maxDocumentLength(limits.maxRequestBytes())
                // One string can't be longer than the whole document anyway;
                // Jackson's own default (20M chars) is far above it.
                .maxStringLength((int) Math.min(limits.maxRequestBytes(), Integer.MAX_VALUE))
                .build();
        return builder -> builder.postConfigurer(mapper -> mapper.getFactory().setStreamReadConstraints(constraints));
    }

    @Bean
    FilterRegistrationBean<RequestSizeLimitFilter> requestSizeLimitFilter(LimitsProperties limits, ObjectMapper mapper) {
        FilterRegistrationBean<RequestSizeLimitFilter> reg =
                new FilterRegistrationBean<>(new RequestSizeLimitFilter(limits.maxRequestBytes(), mapper));
        reg.addUrlPatterns("/*");
        reg.setOrder(Ordered.HIGHEST_PRECEDENCE + 10);
        return reg;
    }

    /** Parameters and upload parts of one request. The largest form here has
     *  four; the server's own limit is thousands, each part with its headers
     *  in memory, and uploads are taken apart before anyone's rights are checked. */
    static final int MAX_PARTS = 100;

    @Bean
    WebServerFactoryCustomizer<TomcatServletWebServerFactory> fewParts() {
        return factory -> factory.addConnectorCustomizers(connector -> connector.setMaxParameterCount(MAX_PARTS));
    }

    /**
     * No list takes its order from the address: each has its own
     * (@PageableDefault) and the web app never sends one. Read from "sort", a
     * made-up column was a server error, and the text was taken apart for any
     * signed-in account before its permission was checked. The parameter can't
     * be switched off, only renamed, so it gets a name nobody can send.
     */
    @Bean
    SortHandlerMethodArgumentResolverCustomizer orderIsTheServers() {
        String nobodyKnows = "sort-" + UUID.randomUUID();
        return resolver -> resolver.setSortParameter(nobodyKnows);
    }
}
