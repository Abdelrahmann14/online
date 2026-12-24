package com.online.common.config;

import com.fasterxml.jackson.core.StreamReadConstraints;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;

/**
 * Applies app.limits.max-request-bytes to every JSON body, two ways:
 *   - a servlet filter answers 413 for a declared Content-Length over it
 *     (cheap, before Spring Security or any handler runs);
 *   - Jackson refuses a document longer than it while parsing, which also
 *     covers chunked bodies with no Content-Length (GlobalExceptionHandler
 *     turns that into the same 413).
 * Multipart uploads are not touched; spring.servlet.multipart bounds them.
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
}
