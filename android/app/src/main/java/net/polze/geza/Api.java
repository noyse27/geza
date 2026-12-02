package net.polze.geza;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class Api {
    static final class Failure extends Exception {
        final int status;

        Failure(int status, String message) {
            super(message);
            this.status = status;
        }
    }

    interface Callback {
        void done(JSONObject body, Failure failure);
    }

    private static final ExecutorService WORKERS = Executors.newFixedThreadPool(3);
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private Api() {
    }

    /** GET for a path with alternating query names and values. */
    static void get(Session session, String path, Callback callback, String... query) {
        Uri.Builder uri = Uri.parse(session.server() + path).buildUpon();
        for (int i = 0; i + 1 < query.length; i += 2) uri.appendQueryParameter(query[i], query[i + 1]);
        send(uri.build().toString(), session.token(), null, callback);
    }

    static void post(String url, String token, JSONObject body, Callback callback) {
        send(url, token, body == null ? new JSONObject() : body, callback);
    }

    private static void send(String url, String token, JSONObject body, Callback callback) {
        WORKERS.execute(() -> {
            try {
                JSONObject result = request(url, token, body);
                MAIN.post(() -> callback.done(result, null));
            } catch (Failure failure) {
                MAIN.post(() -> callback.done(null, failure));
            }
        });
    }

    private static JSONObject request(String url, String token, JSONObject body) throws Failure {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(20000);
            // A redirect must never carry the password or token to another address.
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Accept", "application/json");
            if (!token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
            if (body != null) {
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            if (status >= 300 && status < 400)
                throw new Failure(status, "Der Server leitet um. Bitte die endgültige Adresse eintragen.");
            if (status == 404)
                throw new Failure(status, "Diese Geza-Instanz kennt die App-Schnittstelle noch nicht. Bitte Geza aktualisieren.");
            InputStream stream = status < 400 ? connection.getInputStream() : connection.getErrorStream();
            String text = stream == null ? "" : read(stream);
            if (status >= 400) {
                String message = "";
                try {
                    message = new JSONObject(text).optString("error");
                } catch (JSONException ignored) {
                    // Proxies answer with HTML; the status code below is enough.
                }
                throw new Failure(status, message.isEmpty() ? "Serverfehler (" + status + ")" : message);
            }
            return new JSONObject(text);
        } catch (IOException e) {
            throw new Failure(0, "Geza ist nicht erreichbar. Adresse und Verbindung prüfen.");
        } catch (JSONException e) {
            throw new Failure(0, "Unter dieser Adresse antwortet kein Geza.");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String read(InputStream stream) throws IOException {
        try (InputStream in = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            for (int count; (count = in.read(buffer)) != -1; ) out.write(buffer, 0, count);
            return out.toString("UTF-8");
        }
    }
}
