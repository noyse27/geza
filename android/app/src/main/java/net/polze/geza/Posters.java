package net.polze.geza;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.widget.ImageView;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Minimal poster loader with an in-memory cache. Posters are public, so no token is sent. */
final class Posters {
    private static final ExecutorService WORKERS = Executors.newFixedThreadPool(4);
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final LruCache<String, Bitmap> CACHE = new LruCache<String, Bitmap>(24 * 1024) {
        @Override
        protected int sizeOf(String key, Bitmap value) {
            return value.getByteCount() / 1024;
        }
    };

    private Posters() {
    }

    static void load(ImageView view, String server, String poster) {
        if (poster.isEmpty()) return;
        String url = poster.startsWith("/") ? server + poster : poster;
        Bitmap cached = CACHE.get(url);
        if (cached != null) {
            view.setImageBitmap(cached);
            return;
        }
        WORKERS.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(15000);
                try (InputStream in = connection.getInputStream()) {
                    BitmapFactory.Options options = new BitmapFactory.Options();
                    options.inPreferredConfig = Bitmap.Config.RGB_565;
                    Bitmap bitmap = BitmapFactory.decodeStream(in, null, options);
                    if (bitmap == null) return;
                    CACHE.put(url, bitmap);
                    MAIN.post(() -> view.setImageBitmap(bitmap));
                }
            } catch (Exception ignored) {
                // The placeholder stays.
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }
}
