package net.polze.geza;

import android.content.Context;
import android.graphics.Typeface;
import android.text.TextUtils;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Iterator;

/** Catalogue card: key data, rating, bucket list state, latest viewings and reviews. */
final class CardView extends LinearLayout {
    View highlighted;
    final TextView browser;

    CardView(Context context, String server, JSONObject item, String highlightReview) {
        super(context);
        setOrientation(VERTICAL);
        setBackground(Ui.box(context, Ui.SURFACE, Ui.LINE, 12));
        Ui.pad(this, 14, 14);
        addHead(server, item);
        addStatus(item);
        addPeople("Regie", item.optJSONArray("directors"));
        addPeople("Mit", item.optJSONArray("actors"));
        String summary = Ui.string(item, "summary");
        if (!summary.isEmpty()) collapsible(Ui.add(this, summary, 13, Ui.MUTED, 8), 3);
        addWatches(item.optJSONArray("watches"));
        addSeasonRatings(item.optJSONArray("season_ratings"));
        addReviews(item.optJSONArray("reviews"), highlightReview);
        browser = Ui.text(context, "In Geza öffnen ↗", 13, Ui.ACCENT);
        browser.setPadding(0, Ui.dp(context, 14), 0, 0);
        addView(browser);
    }

    private void addHead(String server, JSONObject item) {
        Context context = getContext();
        LinearLayout head = Ui.row(context);
        head.addView(Ui.poster(context, server, item, 92));
        LinearLayout info = Ui.column(context);
        info.setPadding(Ui.dp(context, 12), 0, 0, 0);
        String meta = Format.kind(item.optString("kind"));
        if (!item.isNull("year")) meta += " · " + item.optInt("year");
        if (item.optInt("runtime") > 0) meta += " · " + item.optInt("runtime") + " Min.";
        Ui.add(info, meta, 12, Ui.MUTED, 0);
        Ui.add(info, Ui.title(item), 19, Ui.TEXT, 2).setTypeface(Typeface.DEFAULT_BOLD);
        String original = Ui.string(item, "original_title");
        if (!original.isEmpty() && !original.equals(item.optString("title"))) Ui.add(info, original, 13, Ui.MUTED, 2);
        String genres = join(item.optJSONArray("genres"));
        if (!genres.isEmpty()) Ui.add(info, genres, 12, Ui.MUTED, 4);
        if (item.isNull("rating")) Ui.add(info, "Noch nicht bewertet", 13, Ui.MUTED, 8);
        else Ui.add(info, Format.stars(item.optInt("rating")), 15, Ui.ACCENT, 8);
        head.addView(info, Ui.weighted());
        addView(head);
    }

    private void addStatus(JSONObject item) {
        int count = item.optInt("watch_count");
        boolean wish = item.optBoolean("bucketlist");
        if (wish) addChip("🔖 Auf der Bucketliste", Ui.ACCENT, Ui.DARK);
        if (count > 0) addChip("✓ " + count + "× angeschaut", Ui.SURFACE_2, Ui.TEXT);
        if (item.optBoolean("rumpel")) addChip("Rumpelkammer", Ui.SURFACE_2, Ui.TEXT);
        if (!wish && count == 0) addChip("Nicht angeschaut", Ui.SURFACE_2, Ui.MUTED);
    }

    private void addChip(String label, int fill, int color) {
        LayoutParams params = new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT);
        params.topMargin = Ui.dp(getContext(), 8);
        addView(Ui.chip(getContext(), label, fill, color), params);
    }

    private void addPeople(String label, JSONArray names) {
        String joined = join(names);
        if (!joined.isEmpty()) Ui.add(this, label + ": " + joined, 13, Ui.TEXT, 8);
    }

    private void addWatches(JSONArray watches) {
        if (watches == null || watches.length() == 0) return;
        Ui.heading(this, "Zuletzt angeschaut", 16);
        for (int i = 0; i < watches.length(); i++) {
            JSONObject watch = watches.optJSONObject(i);
            String line = Format.day(Ui.string(watch, "watched_at"));
            if (watch.optString("kind").equals("episode") && !watch.isNull("episode"))
                line += " · " + Format.episodeCode(watch.optInt("season"), watch.optInt("episode")) + " "
                        + Ui.string(watch, "title");
            Ui.add(this, line, 14, Ui.TEXT, 4);
        }
    }

    private void addSeasonRatings(JSONArray seasons) {
        if (seasons == null || seasons.length() == 0) return;
        Ui.heading(this, "Staffelbewertungen", 16);
        for (int i = 0; i < seasons.length(); i++) {
            JSONObject season = seasons.optJSONObject(i);
            Ui.add(this, "Staffel " + season.optInt("season") + " · ★ " + season.optInt("rating") + "/10",
                    14, Ui.TEXT, 4);
        }
    }

    private void addReviews(JSONArray reviews, String highlightReview) {
        if (reviews == null || reviews.length() == 0) {
            Ui.add(this, "Kein Review vorhanden.", 13, Ui.MUTED, 16);
            return;
        }
        Ui.heading(this, reviews.length() == 1 ? "Review" : "Reviews", 16);
        for (int i = 0; i < reviews.length(); i++) addReview(reviews.optJSONObject(i), highlightReview);
    }

    private void addReview(JSONObject review, String highlightReview) {
        Context context = getContext();
        boolean marked = review.optString("id").equals(highlightReview);
        LinearLayout box = Ui.column(context);
        box.setBackground(Ui.box(context, Ui.SURFACE_2, marked ? Ui.ACCENT : 0, 8));
        Ui.pad(box, 12, 10);
        String label = Format.day(review.optString("created_at"));
        if (review.optString("kind").equals("season")) label = "Staffel " + review.optInt("season") + " · " + label;
        if (review.optString("kind").equals("episode") && !review.isNull("episode"))
            label = Format.episodeCode(review.optInt("season"), review.optInt("episode")) + " · " + label;
        if (!review.optBoolean("is_public")) label += " · privat";
        Ui.add(box, label, 12, Ui.MUTED, 0);
        addBody(box, review, marked);
        addReactions(box, review.optJSONObject("reactions"));
        addComments(box, review.optJSONArray("comments"));
        addView(box, Ui.full(context, 8));
        if (marked) highlighted = box;
    }

    private static void addBody(LinearLayout box, JSONObject review, boolean marked) {
        String body = review.optString("body");
        TextView text = Ui.add(box, body, 14, Ui.TEXT, 6);
        if (review.optBoolean("spoiler")) {
            text.setText("Spoiler – zum Anzeigen tippen");
            text.setTextColor(Ui.ACCENT);
            text.setOnClickListener(v -> {
                text.setText(body);
                text.setTextColor(Ui.TEXT);
            });
        } else if (!marked) {
            collapsible(text, 8);
        }
    }

    private static void addReactions(LinearLayout box, JSONObject reactions) {
        if (reactions == null || reactions.length() == 0) return;
        StringBuilder line = new StringBuilder();
        for (Iterator<String> keys = reactions.keys(); keys.hasNext(); ) {
            String key = keys.next();
            line.append(Format.reaction(key)).append(' ').append(reactions.optInt(key)).append("   ");
        }
        Ui.add(box, line.toString().trim(), 14, Ui.TEXT, 8);
    }

    private static void addComments(LinearLayout box, JSONArray comments) {
        for (int i = 0; comments != null && i < comments.length(); i++) {
            JSONObject comment = comments.optJSONObject(i);
            String who = comment.optString("name") + " · " + Format.minute(comment.optString("at"));
            if (comment.optString("status").equals("pending")) who += " · wartet auf Freigabe";
            Ui.add(box, who, 12, Ui.ACCENT, 10);
            Ui.add(box, comment.optString("body"), 14, Ui.TEXT, 2);
        }
    }

    private static void collapsible(TextView view, int lines) {
        view.setMaxLines(lines);
        view.setEllipsize(TextUtils.TruncateAt.END);
        view.setOnClickListener(v -> view.setMaxLines(view.getMaxLines() == lines ? Integer.MAX_VALUE : lines));
    }

    private static String join(JSONArray values) {
        StringBuilder text = new StringBuilder();
        for (int i = 0; values != null && i < values.length(); i++) {
            if (text.length() > 0) text.append(", ");
            text.append(values.optString(i));
        }
        return text.toString();
    }
}
