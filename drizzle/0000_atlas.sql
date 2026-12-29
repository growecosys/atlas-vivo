CREATE TABLE accounts (
  wallet TEXT PRIMARY KEY, email TEXT, email_verified INTEGER NOT NULL DEFAULT 0,
  is_admin INTEGER NOT NULL DEFAULT 0, is_reviewer INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX one_admin ON accounts(is_admin) WHERE is_admin=1;
--> statement-breakpoint
CREATE UNIQUE INDEX verified_email ON accounts(email) WHERE email_verified=1;
--> statement-breakpoint
CREATE TABLE challenges (id TEXT PRIMARY KEY, wallet TEXT NOT NULL, message TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, wallet TEXT NOT NULL REFERENCES accounts(wallet), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE email_codes (wallet TEXT PRIMARY KEY REFERENCES accounts(wallet), email TEXT NOT NULL, digest TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE observations (
  id TEXT PRIMARY KEY, wallet TEXT NOT NULL REFERENCES accounts(wallet), data TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','changes')),
  revision INTEGER NOT NULL DEFAULT 0, feedback TEXT, reviewed_by TEXT, reviewed_at TEXT,
  created TEXT NOT NULL, updated TEXT NOT NULL, eas_uid TEXT UNIQUE, public_cell INTEGER
);
--> statement-breakpoint
CREATE INDEX observations_state ON observations(state,created);
--> statement-breakpoint
CREATE INDEX observations_wallet ON observations(wallet,created);
--> statement-breakpoint
CREATE TABLE badges (
  wallet TEXT PRIMARY KEY REFERENCES accounts(wallet), consent_id TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','issued','withdrawn')),
  eas_uid TEXT UNIQUE, issuer TEXT, updated TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
