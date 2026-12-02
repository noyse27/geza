package net.polze.geza;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.regex.Pattern;

/** Turns whatever was typed into a base address. Plain http is only accepted inside private networks. */
final class ServerUrl {
    private static final Pattern PRIVATE_IPV4 = Pattern.compile(
            "(10|127)(\\.\\d{1,3}){3}"
                    + "|192\\.168(\\.\\d{1,3}){2}"
                    + "|172\\.(1[6-9]|2\\d|3[01])(\\.\\d{1,3}){2}"
                    + "|100\\.(6[4-9]|[7-9]\\d|1[01]\\d|12[0-7])(\\.\\d{1,3}){2}");

    private ServerUrl() {
    }

    static String normalize(String input) {
        String text = input.trim();
        if (!text.contains("://")) text = "https://" + text;
        URI uri;
        try {
            uri = new URI(text);
        } catch (URISyntaxException e) {
            throw new IllegalArgumentException("Die Server-Adresse ist ungültig.");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost();
        if (host == null || !(scheme.equals("https") || scheme.equals("http")) || uri.getUserInfo() != null)
            throw new IllegalArgumentException("Die Server-Adresse ist ungültig.");
        if (scheme.equals("http") && !isPrivate(host))
            throw new IllegalArgumentException("Außerhalb des Heimnetzes bitte https:// verwenden.");
        String path = uri.getRawPath() == null ? "" : uri.getRawPath().replaceAll("/+$", "");
        return scheme + "://" + uri.getRawAuthority() + path;
    }

    private static boolean isPrivate(String host) {
        String name = host.toLowerCase(Locale.ROOT);
        return name.equals("localhost") || name.endsWith(".local") || name.endsWith(".lan")
                || name.endsWith(".fritz.box") || PRIVATE_IPV4.matcher(name).matches();
    }
}
