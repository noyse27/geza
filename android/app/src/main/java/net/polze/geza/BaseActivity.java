package net.polze.geza;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/** Header, optional fixed area and a scrolling content column; handles expired sign-ins. */
abstract class BaseActivity extends Activity {
    Session session;
    LinearLayout root;
    LinearLayout header;
    ScrollView scroll;
    LinearLayout content;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        session = new Session(this);
    }

    void buildScreen(String title, boolean back) {
        root = Ui.column(this);
        root.setBackgroundColor(Ui.BG);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            applyInsets(view, insets);
            return insets;
        });
        header = Ui.row(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        Ui.pad(header, 16, 8);
        header.setMinimumHeight(Ui.dp(this, 56));
        if (back) {
            TextView arrow = Ui.text(this, "←", 24, Ui.TEXT);
            arrow.setPadding(0, 0, Ui.dp(this, 16), 0);
            arrow.setContentDescription("Zurück");
            arrow.setOnClickListener(v -> finish());
            header.addView(arrow);
        }
        TextView heading = Ui.text(this, title, 21, Ui.TEXT);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        heading.setSingleLine(true);
        heading.setEllipsize(TextUtils.TruncateAt.END);
        header.addView(heading, Ui.weighted());
        root.addView(header);
        content = Ui.column(this);
        content.setPadding(Ui.dp(this, 16), 0, Ui.dp(this, 16), Ui.dp(this, 24));
        scroll = new ScrollView(this);
        scroll.addView(content);
        root.addView(scroll, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);
    }

    @SuppressWarnings("deprecation")
    private static void applyInsets(View view, WindowInsets insets) {
        if (Build.VERSION.SDK_INT >= 30) {
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime()
                    | WindowInsets.Type.displayCutout());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
        } else {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
        }
    }

    TextView notice(String message, int color) {
        TextView view = Ui.add(content, message, 14, color, 16);
        view.setGravity(Gravity.CENTER_HORIZONTAL);
        return view;
    }

    /** Failure message with a button that runs the request again. */
    void retry(Api.Failure failure, Runnable again) {
        TextView button = Ui.button(this, failure.getMessage() + "\nErneut versuchen", false);
        button.setOnClickListener(v -> {
            content.removeView(button);
            again.run();
        });
        content.addView(button, Ui.full(this, 16));
    }

    /** True when the screen is gone, so a late answer has nothing to update. */
    boolean gone() {
        return isDestroyed() || isFinishing();
    }

    /** True when the failure was an expired or revoked token and the sign-in screen has taken over. */
    boolean expired(Api.Failure failure) {
        if (failure.status != 401) return false;
        session.signOut();
        Toast.makeText(this, failure.getMessage(), Toast.LENGTH_LONG).show();
        showLogin();
        return true;
    }

    void showLogin() {
        startActivity(new Intent(this, LoginActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        finish();
    }
}
