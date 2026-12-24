package com.online.common.util;

/** Egyptian mobile numbers: one normaliser + one pattern for every input. */
public final class PhoneNumbers {
    private PhoneNumbers() {}

    /** 010 / 011 / 012 / 015 + 8 digits. */
    public static final String MOBILE = "^01[0125][0-9]{8}$";

    /** Arabic-Indic / Persian digits to ASCII, strip separators, +20/0020 to 0. */
    public static String normalize(String s) {
        if (s == null) return null;
        StringBuilder b = new StringBuilder(s.length());
        for (char c : s.toCharArray()) {
            if (c >= '٠' && c <= '٩') b.append((char) ('0' + (c - '٠')));
            else if (c >= '۰' && c <= '۹') b.append((char) ('0' + (c - '۰')));
            else if ((c >= '0' && c <= '9') || c == '+') b.append(c);
        }
        String d = b.toString();
        if (d.startsWith("+20")) d = "0" + d.substring(3);
        else if (d.startsWith("0020")) d = "0" + d.substring(4);
        else if (d.startsWith("20") && d.length() == 12) d = "0" + d.substring(2);
        return d.isEmpty() ? null : d;
    }

    public static boolean isMobile(String s) {
        return s != null && s.matches(MOBILE);
    }

    /** Arabic-Indic / Persian digits to ASCII, everything else untouched. */
    public static String asciiDigits(String s) {
        if (s == null) return null;
        StringBuilder b = new StringBuilder(s.length());
        for (char c : s.toCharArray()) {
            if (c >= '٠' && c <= '٩') b.append((char) ('0' + (c - '٠')));
            else if (c >= '۰' && c <= '۹') b.append((char) ('0' + (c - '۰')));
            else b.append(c);
        }
        return b.toString();
    }
}
