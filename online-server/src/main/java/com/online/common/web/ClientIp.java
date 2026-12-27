package com.online.common.web;

import jakarta.servlet.http.HttpServletRequest;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.HexFormat;

/**
 * Who is calling, for limits counted per address.
 * <p>
 * The address is the TCP peer as the server resolved it. X-Forwarded-For is
 * the caller's to write, so it is never read here; behind a proxy or tunnel
 * server.forward-headers-strategy puts the visitor's own address there.
 * <p>
 * An IPv6 line owns a whole /64 (2^64 addresses) and may use a new one for
 * every request, so a limit per address would never be reached: the /64 counts
 * as one caller.
 */
public final class ClientIp {
    private ClientIp() {}

    public static String of(HttpServletRequest request) {
        return key(request.getRemoteAddr());
    }

    static String key(String address) {
        if (address == null) return "";
        // Only literal IPv6: anything else must not reach getByName, which would look a name up.
        if (address.indexOf(':') < 0 || !address.matches("[0-9a-fA-F:.]+")) return address;
        try {
            byte[] b = InetAddress.getByName(address).getAddress();
            if (b.length != 16) return InetAddress.getByAddress(b).getHostAddress(); // ::ffff:1.2.3.4
            return HexFormat.of().formatHex(Arrays.copyOf(b, 8)) + "/64";
        } catch (UnknownHostException e) {
            return address;
        }
    }
}
