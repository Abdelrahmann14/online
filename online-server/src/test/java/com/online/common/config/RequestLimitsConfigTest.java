package com.online.common.config;

import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.data.web.PageableHandlerMethodArgumentResolver;
import org.springframework.data.web.SortHandlerMethodArgumentResolver;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.ServletWebRequest;

import static org.assertj.core.api.Assertions.assertThat;

class RequestLimitsConfigTest {

    void list(@PageableDefault(size = 10, sort = "createdAt", direction = Sort.Direction.DESC) Pageable page) {
    }

    @Test
    void theOrderOfAListIsNotTheCallersToChoose() throws Exception {
        SortHandlerMethodArgumentResolver sort = new SortHandlerMethodArgumentResolver();
        new RequestLimitsConfig().orderIsTheServers().customize(sort);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setParameter("sort", "passwordHash,asc");
        request.setParameter("page", "2");

        Pageable page = new PageableHandlerMethodArgumentResolver(sort).resolveArgument(
                new MethodParameter(getClass().getDeclaredMethod("list", Pageable.class), 0), null,
                new ServletWebRequest(request), null);

        assertThat(page.getPageNumber()).isEqualTo(2);
        assertThat(page.getSort()).isEqualTo(Sort.by(Sort.Direction.DESC, "createdAt"));
    }
}
