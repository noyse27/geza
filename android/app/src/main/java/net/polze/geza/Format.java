package net.polze.geza;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Locale;

final class Format {
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy", Locale.GERMANY);
    private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("dd.MM.yyyy, HH:mm", Locale.GERMANY);

    private Format() {
    }

    static String day(String iso) {
        return format(iso, DAY);
    }

    static String minute(String iso) {
        return format(iso, MINUTE);
    }

    private static String format(String iso, DateTimeFormatter formatter) {
        Instant instant = instant(iso);
        return instant == null ? "Zeitpunkt unbekannt" : formatter.format(instant.atZone(ZoneId.systemDefault()));
    }

    static Instant instant(String iso) {
        if (iso == null || iso.isEmpty()) return null;
        try {
            return OffsetDateTime.parse(iso).toInstant();
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    static boolean isNewer(String iso, String than) {
        Instant at = instant(iso);
        Instant limit = instant(than);
        return at != null && (limit == null || at.isAfter(limit));
    }

    static String stars(int rating) {
        int filled = Math.max(0, Math.min(10, rating));
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < 10; i++) text.append(i < filled ? '★' : '☆');
        return text.append("  ").append(filled).append("/10").toString();
    }

    static String kind(String kind) {
        switch (kind) {
            case "movie":
                return "Film";
            case "show":
                return "Serie";
            case "season":
                return "Staffel";
            case "episode":
                return "Episode";
            default:
                return kind;
        }
    }

    static String episodeCode(int season, int episode) {
        return String.format(Locale.ROOT, "S%02dE%02d", season, episode);
    }

    static String reaction(String reaction) {
        switch (reaction) {
            case "like":
                return "👍";
            case "dislike":
                return "👎";
            case "love":
                return "❤️";
            case "laugh":
                return "😄";
            case "applause":
                return "👏";
            case "confused":
                return "😕";
            default:
                return reaction;
        }
    }
}
