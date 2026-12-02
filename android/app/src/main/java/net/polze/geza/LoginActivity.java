package net.polze.geza;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.widget.EditText;
import android.widget.TextView;

import org.json.JSONException;
import org.json.JSONObject;

public class LoginActivity extends BaseActivity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        buildScreen("Geza", false);
        Ui.add(content, "Mit deiner Geza-Instanz verbinden. Die App liest nur und ändert nichts.", 14, Ui.MUTED, 8);
        EditText server = field("Server-Adresse", InputType.TYPE_TEXT_VARIATION_URI);
        server.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        server.setHint("https://geza.example.org");
        server.setText(session.server());
        EditText username = field("Benutzername", InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        username.setAutofillHints(View.AUTOFILL_HINT_USERNAME);
        EditText password = field("Passwort", InputType.TYPE_TEXT_VARIATION_PASSWORD);
        password.setAutofillHints(View.AUTOFILL_HINT_PASSWORD);
        TextView error = Ui.add(content, "", 14, Ui.DANGER, 12);
        TextView submit = Ui.button(this, "Anmelden", true);
        content.addView(submit, Ui.full(this, 8));
        submit.setOnClickListener(v -> {
            String base;
            try {
                base = ServerUrl.normalize(server.getText().toString());
            } catch (IllegalArgumentException e) {
                error.setText(e.getMessage());
                return;
            }
            JSONObject body = new JSONObject();
            try {
                body.put("username", username.getText().toString().trim());
                body.put("password", password.getText().toString());
                body.put("device", Build.MANUFACTURER + " " + Build.MODEL);
            } catch (JSONException e) {
                throw new IllegalStateException(e);
            }
            submit.setEnabled(false);
            error.setText("");
            Api.post(base + "/api/app/login", "", body, (result, failure) -> {
                if (gone()) return;
                submit.setEnabled(true);
                if (failure != null) {
                    error.setText(failure.getMessage());
                    return;
                }
                session.signIn(base, result.optString("token"));
                startActivity(new Intent(this, MainActivity.class));
                finish();
            });
        });
    }

    private EditText field(String label, int variation) {
        Ui.heading(content, label, 20);
        EditText field = new EditText(this);
        field.setInputType(InputType.TYPE_CLASS_TEXT | variation);
        field.setContentDescription(label);
        field.setTextColor(Ui.TEXT);
        field.setHintTextColor(Ui.MUTED);
        field.setBackground(Ui.box(this, Ui.SURFACE, Ui.LINE, 8));
        Ui.pad(field, 14, 12);
        content.addView(field, Ui.full(this, 6));
        return field;
    }
}
