package net.polze.geza;

import android.content.Intent;
import android.os.Bundle;
import android.text.TextUtils;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

/** Latest comments and reactions from visitors; a tap opens the card at that review. */
public class InteractionsActivity extends BaseActivity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        buildScreen("Reaktionen", true);
        load();
    }

    private void load() {
        TextView loading = notice("Lädt …", Ui.MUTED);
        Api.get(session, "/api/app/interactions", (result, failure) -> {
            if (gone()) return;
            content.removeView(loading);
            if (failure != null) {
                if (!expired(failure)) retry(failure, this::load);
                return;
            }
            JSONArray items = result.optJSONArray("items");
            if (items == null || items.length() == 0) {
                notice("Noch keine Kommentare oder Reaktionen.", Ui.MUTED);
                return;
            }
            String seen = session.seenAt();
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                addItem(item, Format.isNewer(item.optString("at"), seen));
            }
            // The list is sorted newest first.
            session.seenAt(items.optJSONObject(0).optString("at"));
        });
    }

    private void addItem(JSONObject item, boolean unseen) {
        LinearLayout row = Ui.row(this);
        row.setBackground(Ui.box(this, Ui.SURFACE, unseen ? Ui.ACCENT : Ui.LINE, 10));
        Ui.pad(row, 10, 10);
        row.addView(Ui.poster(this, session.server(), item, 48));
        LinearLayout info = Ui.column(this);
        info.setPadding(Ui.dp(this, 12), 0, 0, 0);
        boolean comment = item.optString("type").equals("comment");
        String what = comment
                ? "💬 " + item.optString("name") + " hat kommentiert"
                : Format.reaction(item.optString("reaction")) + " Neue Reaktion";
        Ui.add(info, what, 15, Ui.TEXT, 0);
        Ui.add(info, Ui.title(item), 13, Ui.ACCENT, 2);
        if (comment) {
            TextView body = Ui.add(info, item.optString("body"), 13, Ui.TEXT, 4);
            body.setMaxLines(3);
            body.setEllipsize(TextUtils.TruncateAt.END);
        }
        String when = Format.minute(item.optString("at"));
        if (item.optString("status").equals("pending")) when += " · wartet auf Freigabe";
        Ui.add(info, when, 12, Ui.MUTED, 4);
        row.addView(info, Ui.weighted());
        row.setOnClickListener(v -> startActivity(new Intent(this, CardsActivity.class)
                .putExtra(CardsActivity.ID, item.optString("media_id"))
                .putExtra(CardsActivity.REVIEW, item.optString("review_id"))));
        content.addView(row, Ui.full(this, 8));
    }
}
