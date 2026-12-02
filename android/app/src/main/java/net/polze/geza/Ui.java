package net.polze.geza;

import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.Locale;

/** Small view helpers, colours matching the web app. */
final class Ui {
    static final int BG = 0xFF151714;
    static final int SURFACE = 0xFF1C1F1A;
    static final int SURFACE_2 = 0xFF23271F;
    static final int LINE = 0xFF33382D;
    static final int TEXT = 0xFFEFEFE6;
    static final int MUTED = 0xFFA0A794;
    static final int ACCENT = 0xFFD1E89B;
    static final int DARK = 0xFF202716;
    static final int DANGER = 0xFFF0A59A;

    private Ui() {
    }

    static int dp(Context context, float value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }

    static LinearLayout column(Context context) {
        LinearLayout layout = new LinearLayout(context);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    static LinearLayout row(Context context) {
        LinearLayout layout = new LinearLayout(context);
        layout.setOrientation(LinearLayout.HORIZONTAL);
        return layout;
    }

    static LinearLayout.LayoutParams full(Context context, int topMargin) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(context, topMargin);
        return params;
    }

    static LinearLayout.LayoutParams weighted() {
        return new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
    }

    static TextView text(Context context, CharSequence value, float size, int color) {
        TextView view = new TextView(context);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setLineSpacing(0, 1.15f);
        return view;
    }

    static TextView add(LinearLayout parent, CharSequence value, float size, int color, int topMargin) {
        TextView view = text(parent.getContext(), value, size, color);
        parent.addView(view, full(parent.getContext(), topMargin));
        return view;
    }

    static void heading(LinearLayout parent, String value, int topMargin) {
        TextView view = add(parent, value.toUpperCase(Locale.GERMANY), 11, ACCENT, topMargin);
        view.setTypeface(Typeface.DEFAULT_BOLD);
        view.setLetterSpacing(0.08f);
    }

    static GradientDrawable box(Context context, int fill, int stroke, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fill);
        drawable.setCornerRadius(dp(context, radius));
        if (stroke != 0) drawable.setStroke(dp(context, 1), stroke);
        return drawable;
    }

    static void pad(View view, int horizontal, int vertical) {
        int h = dp(view.getContext(), horizontal);
        int v = dp(view.getContext(), vertical);
        view.setPadding(h, v, h, v);
    }

    static TextView chip(Context context, String label, int fill, int color) {
        TextView view = text(context, label, 12, color);
        view.setBackground(box(context, fill, 0, 20));
        pad(view, 10, 3);
        return view;
    }

    static TextView button(Context context, String label, boolean primary) {
        TextView view = text(context, label, 15, primary ? DARK : TEXT);
        view.setGravity(Gravity.CENTER);
        view.setTypeface(Typeface.DEFAULT_BOLD);
        view.setBackground(box(context, primary ? ACCENT : SURFACE_2, primary ? 0 : LINE, 8));
        view.setClickable(true);
        view.setFocusable(true);
        pad(view, 16, 12);
        return view;
    }

    static ImageView poster(Context context, String server, JSONObject item, int width) {
        ImageView view = new ImageView(context);
        view.setScaleType(ImageView.ScaleType.CENTER_CROP);
        view.setBackground(box(context, SURFACE_2, LINE, 4));
        view.setClipToOutline(true);
        view.setLayoutParams(new LinearLayout.LayoutParams(dp(context, width), dp(context, width * 1.5f)));
        view.setContentDescription("Poster: " + item.optString("title"));
        Posters.load(view, server, string(item, "poster"));
        return view;
    }

    /** optString turns JSON null into "null"; this does not. */
    static String string(JSONObject object, String name) {
        return object.isNull(name) ? "" : object.optString(name);
    }

    /** Seasons and episodes carry the series name in front. */
    static String title(JSONObject item) {
        String parent = string(item, "parent_title");
        String own = string(item, "title");
        if (parent.isEmpty()) return own;
        if (item.optString("kind").equals("episode") && !item.isNull("episode"))
            return parent + " – " + Format.episodeCode(item.optInt("season"), item.optInt("episode")) + " " + own;
        return parent + " – " + own;
    }
}
