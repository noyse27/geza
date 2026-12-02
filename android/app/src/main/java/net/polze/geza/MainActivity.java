package net.polze.geza;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

/** Search field with live results and the bell for visitor interactions. */
public class MainActivity extends BaseActivity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable pending = this::runSearch;
    private int generation;
    private EditText search;
    private TextView badge;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (session.token().isEmpty()) {
            showLogin();
            return;
        }
        buildScreen("Geza", false);
        addBell();
        addMenu();
        addSearchField();
        showHint();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (badge != null) refreshBell();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(pending);
        super.onDestroy();
    }

    private void addSearchField() {
        search = new EditText(this);
        // An id lets Android restore the text, which restarts the search after a rotation.
        search.setId(android.R.id.edit);
        search.setHint("Film, Serie oder Person suchen");
        search.setSingleLine(true);
        search.setInputType(InputType.TYPE_CLASS_TEXT);
        search.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
        search.setTextColor(Ui.TEXT);
        search.setHintTextColor(Ui.MUTED);
        search.setBackground(Ui.box(this, Ui.SURFACE, Ui.LINE, 10));
        Ui.pad(search, 14, 12);
        LinearLayout.LayoutParams params = Ui.full(this, 0);
        params.setMargins(Ui.dp(this, 16), 0, Ui.dp(this, 16), Ui.dp(this, 8));
        root.addView(search, 1, params);
        search.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
            }

            @Override
            public void afterTextChanged(Editable s) {
                schedule(300);
            }
        });
        search.setOnEditorActionListener((view, action, event) -> {
            schedule(0);
            getSystemService(InputMethodManager.class).hideSoftInputFromWindow(view.getWindowToken(), 0);
            return true;
        });
    }

    private void addBell() {
        FrameLayout bell = new FrameLayout(this);
        bell.setContentDescription("Reaktionen und Kommentare");
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.ic_bell);
        bell.addView(icon, new FrameLayout.LayoutParams(Ui.dp(this, 26), Ui.dp(this, 26), Gravity.CENTER));
        badge = Ui.chip(this, "", Ui.ACCENT, Ui.DARK);
        badge.setTextSize(10);
        Ui.pad(badge, 5, 0);
        badge.setVisibility(View.GONE);
        bell.addView(badge, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.END));
        bell.setOnClickListener(v -> startActivity(new Intent(this, InteractionsActivity.class)));
        header.addView(bell, new LinearLayout.LayoutParams(Ui.dp(this, 48), Ui.dp(this, 48)));
    }

    private void addMenu() {
        TextView menu = Ui.text(this, "⋮", 24, Ui.TEXT);
        menu.setGravity(Gravity.CENTER);
        menu.setContentDescription("Menü");
        menu.setOnClickListener(v -> {
            PopupMenu popup = new PopupMenu(this, menu);
            popup.getMenu().add("Abmelden");
            popup.setOnMenuItemClickListener(item -> {
                Api.post(session.server() + "/api/app/logout", session.token(), null, (result, failure) -> {
                });
                session.signOut();
                showLogin();
                return true;
            });
            popup.show();
        });
        header.addView(menu, new LinearLayout.LayoutParams(Ui.dp(this, 40), Ui.dp(this, 48)));
    }

    private void refreshBell() {
        Api.get(session, "/api/app/interactions", (result, failure) -> {
            if (gone()) return;
            if (failure != null) {
                expired(failure);
                return;
            }
            JSONArray items = result.optJSONArray("items");
            int unseen = 0;
            for (int i = 0; items != null && i < items.length(); i++)
                if (Format.isNewer(items.optJSONObject(i).optString("at"), session.seenAt())) unseen++;
            badge.setText(String.valueOf(unseen));
            badge.setVisibility(unseen > 0 ? View.VISIBLE : View.GONE);
        });
    }

    private void schedule(long delay) {
        handler.removeCallbacks(pending);
        handler.postDelayed(pending, delay);
    }

    private void showHint() {
        content.removeAllViews();
        notice("Mindestens zwei Zeichen eingeben.", Ui.MUTED);
    }

    private void runSearch() {
        String query = search.getText().toString().trim();
        int current = ++generation;
        if (query.length() < 2) {
            showHint();
            return;
        }
        Api.get(session, "/api/app/search", (result, failure) -> {
            // Answers to outdated input are dropped.
            if (current != generation || gone()) return;
            if (failure != null) {
                if (expired(failure)) return;
                content.removeAllViews();
                retry(failure, this::runSearch);
                return;
            }
            render(query, result);
        }, "q", query);
    }

    private void render(String query, JSONObject result) {
        content.removeAllViews();
        scroll.scrollTo(0, 0);
        JSONArray persons = result.optJSONArray("persons");
        JSONArray titles = result.optJSONArray("titles");
        if (persons == null || titles == null || persons.length() + titles.length() == 0) {
            notice("Nichts gefunden.", Ui.MUTED);
            return;
        }
        if (persons.length() > 0) {
            Ui.heading(content, "Personen", 8);
            for (int i = 0; i < persons.length(); i++) addPerson(persons.optJSONObject(i));
        }
        if (titles.length() > 0) {
            Ui.heading(content, "Titel", 16);
            if (titles.length() > 1) {
                TextView all = Ui.button(this, "Alle Treffer als Karten", false);
                all.setOnClickListener(v -> startActivity(new Intent(this, CardsActivity.class)
                        .putExtra(CardsActivity.QUERY, query)));
                content.addView(all, Ui.full(this, 8));
            }
            for (int i = 0; i < titles.length(); i++) addTitle(titles.optJSONObject(i));
            if (result.optBoolean("hasMore")) notice("Weitere Treffer: Suche genauer eingeben.", Ui.MUTED);
        }
    }

    private void addPerson(JSONObject person) {
        LinearLayout box = Ui.column(this);
        box.setBackground(Ui.box(this, Ui.SURFACE, Ui.LINE, 10));
        Ui.pad(box, 14, 10);
        String name = person.optString("name");
        Ui.add(box, name, 16, Ui.TEXT, 0);
        String role = !person.optBoolean("actor") ? "Regie"
                : person.optBoolean("director") ? "Besetzung und Regie" : "Besetzung";
        Ui.add(box, role + " · " + person.optInt("count") + " Titel", 13, Ui.MUTED, 2);
        box.setOnClickListener(v -> startActivity(new Intent(this, CardsActivity.class)
                .putExtra(CardsActivity.PERSON, name)));
        content.addView(box, Ui.full(this, 8));
    }

    private void addTitle(JSONObject item) {
        LinearLayout row = Ui.row(this);
        row.setBackground(Ui.box(this, Ui.SURFACE, Ui.LINE, 10));
        Ui.pad(row, 10, 10);
        row.addView(Ui.poster(this, session.server(), item, 48));
        LinearLayout info = Ui.column(this);
        info.setPadding(Ui.dp(this, 12), 0, 0, 0);
        Ui.add(info, Ui.title(item), 16, Ui.TEXT, 0);
        String meta = Format.kind(item.optString("kind"));
        if (!item.isNull("year")) meta += " · " + item.optInt("year");
        if (!item.isNull("rating")) meta += " · ★ " + item.optInt("rating") + "/10";
        Ui.add(info, meta, 13, Ui.MUTED, 2);
        String state = item.optBoolean("bucketlist") ? "Bucketliste"
                : item.optBoolean("watched") ? "Gesehen"
                : item.optBoolean("rumpel") ? "Rumpelkammer" : "";
        if (!state.isEmpty()) Ui.add(info, state, 13, Ui.ACCENT, 2);
        row.addView(info, Ui.weighted());
        row.setOnClickListener(v -> startActivity(new Intent(this, CardsActivity.class)
                .putExtra(CardsActivity.ID, item.optString("id"))));
        content.addView(row, Ui.full(this, 8));
    }
}
