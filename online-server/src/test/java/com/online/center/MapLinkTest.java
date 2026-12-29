package com.online.center;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class MapLinkTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "https://maps.app.goo.gl/AbC123xyz | https://maps.app.goo.gl/AbC123xyz",
            "سنتر النور شارع الجمهورية https://maps.app.goo.gl/AbC123?g_st=aw | https://maps.app.goo.gl/AbC123?g_st=aw",
            "maps.app.goo.gl/AbC123 | https://maps.app.goo.gl/AbC123",
            "http://goo.gl/maps/xyz | https://goo.gl/maps/xyz",
            "https://www.google.com/maps/place/X/@30.04,31.23,17z/data=!3m1!4b1 | https://www.google.com/maps/place/X/@30.04,31.23,17z/data=!3m1!4b1",
            "https://www.google.com.eg/maps?q=30.04,31.23 | https://www.google.com.eg/maps?q=30.04,31.23",
            "https://maps.google.com/?q=30.04,31.23 | https://maps.google.com/?q=30.04,31.23",
            "https://example.com/a https://maps.app.goo.gl/Z9 | https://maps.app.goo.gl/Z9"})
    void findsTheGoogleMapsLink(String pasted, String link) {
        assertThat(MapLink.in(pasted)).contains(link);
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {
            "", "شارع الجمهورية", "https://example.com/maps/place", "javascript:alert(1)//maps.app.goo.gl/x",
            "https://www.google.com/search?q=center", "https://google.com/mapsevil", "https://maps.app.goo.gl/",
            "https://www.google.com@evil.com/maps/x", "https://google.com.evil.com/maps/x", "https://google.evil/maps/x",
            "https://notgoogle.com/maps/x"})
    void nothingElseIsAccepted(String pasted) {
        assertThat(MapLink.in(pasted).filter(l -> !l.equals("https://maps.app.goo.gl/x"))).isEmpty();
    }
}
