-- Read-only access tokens for the Android companion app. Kept apart from web sessions
-- so a token can never be used for anything that changes data.
CREATE TABLE app_tokens (
  token_hash text PRIMARY KEY,
  device text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);
