package com.online.whatsapp;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The WhatsApp bridge on this machine (online-whatsapp), which holds the linked number.
 * A blank key = no WhatsApp: numbers can't be checked and messages wait.
 *
 * @param siteName how messages sign off, so a student knows who is writing
 * @param siteUrl  sign-in link put in the approval message; blank = no link
 */
@ConfigurationProperties(prefix = "app.whatsapp")
public record WhatsAppProperties(String url, String key, String siteName, String siteUrl) {
    public WhatsAppProperties {
        if (url == null || url.isBlank()) url = "http://127.0.0.1:8011";
        if (key == null) key = "";
        if (siteName == null || siteName.isBlank()) siteName = "المنصة";
        if (siteUrl == null) siteUrl = "";
    }
}
