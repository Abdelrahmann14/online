package com.online.common.web;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ClientIpTest {

    @Test
    void anIpv4AddressIsItselfHoweverItIsWritten() {
        assertThat(ClientIp.key("41.33.1.2")).isEqualTo("41.33.1.2");
        assertThat(ClientIp.key("::ffff:41.33.1.2")).isEqualTo("41.33.1.2");
    }

    @Test
    void ipv6CountsByItsSlash64() {
        assertThat(ClientIp.key("2A01:4F8:1:2::1")).isEqualTo(ClientIp.key("2a01:4f8:1:2:9:9:9:9"));
        assertThat(ClientIp.key("2a01:4f8:1:2::1")).isNotEqualTo(ClientIp.key("2a01:4f8:1:3::1"));
    }

    @Test
    void anythingElseIsKeptAsItCame() {
        assertThat(ClientIp.key("not:an:address")).isEqualTo("not:an:address");
        assertThat(ClientIp.key("::::")).isEqualTo("::::");
        assertThat(ClientIp.key(null)).isEmpty();
    }
}
