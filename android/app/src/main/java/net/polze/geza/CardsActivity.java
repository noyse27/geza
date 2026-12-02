package net.polze.geza;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

/** One card per title, stacked: a single title, everything of a person, or all hits of a search. */
public class CardsActivity extends BaseActivity {
    static final String ID = "id";
    static final String PERSON = "person";
    static final String QUERY = "q";
    static final String REVIEW = "review";

    private int page;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String person = getIntent().getStringExtra(PERSON);
        String query = getIntent().getStringExtra(QUERY);
        buildScreen(person != null ? person : query != null ? "„" + query + "“" : "Details", true);
        load();
    }

    private void load() {
        TextView loading = notice("Lädt …", Ui.MUTED);
        String name = getIntent().hasExtra(ID) ? ID : getIntent().hasExtra(PERSON) ? PERSON : QUERY;
        Api.get(session, "/api/app/cards", (result, failure) -> {
            if (gone()) return;
            content.removeView(loading);
            if (failure != null) {
                if (!expired(failure)) retry(failure, this::load);
                return;
            }
            show(result);
        }, name, getIntent().getStringExtra(name), "page", String.valueOf(page));
    }

    private void show(JSONObject result) {
        JSONArray items = result.optJSONArray("items");
        if (items == null || items.length() == 0) {
            if (page == 0) notice("Nichts gefunden.", Ui.MUTED);
            return;
        }
        String highlight = getIntent().getStringExtra(REVIEW);
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            CardView card = new CardView(this, session.server(), item, highlight);
            content.addView(card, Ui.full(this, 12));
            card.browser.setOnClickListener(v -> openInBrowser(item.optString("id")));
            if (card.highlighted != null) scrollTo(card.highlighted);
        }
        if (result.optBoolean("hasMore")) {
            TextView more = Ui.button(this, "Mehr laden", false);
            more.setOnClickListener(v -> {
                content.removeView(more);
                page++;
                load();
            });
            content.addView(more, Ui.full(this, 12));
        }
    }

    private void openInBrowser(String id) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(session.server() + "/title/" + id)));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Kein Browser gefunden.", Toast.LENGTH_SHORT).show();
        }
    }

    private void scrollTo(View target) {
        content.post(() -> {
            int top = 0;
            for (View view = target; view != content; view = (View) view.getParent()) top += view.getTop();
            scroll.scrollTo(0, Math.max(0, top - Ui.dp(this, 12)));
        });
    }
}
