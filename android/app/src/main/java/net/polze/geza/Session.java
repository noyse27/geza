package net.polze.geza;

import android.content.Context;
import android.content.SharedPreferences;

/** Server address, read-only access token and the newest interaction already looked at. */
final class Session {
    private final SharedPreferences prefs;

    Session(Context context) {
        prefs = context.getSharedPreferences("geza", Context.MODE_PRIVATE);
    }

    String server() {
        return prefs.getString("server", "");
    }

    String token() {
        return prefs.getString("token", "");
    }

    String seenAt() {
        return prefs.getString("seenAt", "");
    }

    void seenAt(String value) {
        prefs.edit().putString("seenAt", value).apply();
    }

    void signIn(String server, String token) {
        SharedPreferences.Editor editor = prefs.edit();
        if (!server.equals(server())) editor.remove("seenAt");
        editor.putString("server", server).putString("token", token).apply();
    }

    void signOut() {
        prefs.edit().remove("token").apply();
    }
}
