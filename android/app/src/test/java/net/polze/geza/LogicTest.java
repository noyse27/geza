package net.polze.geza;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class LogicTest {
    @Test
    public void addressesAreNormalized() {
        assertEquals("https://geza.example.org:777", ServerUrl.normalize(" geza.example.org:777/ "));
        assertEquals("http://192.168.1.20:3080", ServerUrl.normalize("http://192.168.1.20:3080"));
        assertEquals("http://10.0.2.2:3085", ServerUrl.normalize("http://10.0.2.2:3085/"));
    }

    @Test
    public void plainHttpStaysInsidePrivateNetworks() {
        assertThrows(IllegalArgumentException.class, () -> ServerUrl.normalize("http://geza.example.org"));
        assertThrows(IllegalArgumentException.class, () -> ServerUrl.normalize("http://10.example.org"));
        assertThrows(IllegalArgumentException.class, () -> ServerUrl.normalize("ftp://geza.local"));
        assertThrows(IllegalArgumentException.class, () -> ServerUrl.normalize("https://user@geza.example.org"));
        assertThrows(IllegalArgumentException.class, () -> ServerUrl.normalize(""));
    }

    @Test
    public void newerInteractionsAreRecognised() {
        assertTrue(Format.isNewer("2026-12-02T10:00:00.000Z", ""));
        assertTrue(Format.isNewer("2026-12-02T10:00:00.001Z", "2026-12-02T10:00:00Z"));
        assertFalse(Format.isNewer("2026-12-02T10:00:00.000Z", "2026-12-02T10:00:00.000Z"));
        assertFalse(Format.isNewer("", ""));
    }

    @Test
    public void starsShowTheRating() {
        assertEquals("★★★★★★★☆☆☆  7/10", Format.stars(7));
    }
}
