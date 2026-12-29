CREATE TABLE email_delivery (
  id TEXT PRIMARY KEY,
  wallet TEXT NOT NULL,
  recipient_hash TEXT NOT NULL,
  requested_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX email_delivery_time ON email_delivery(requested_at);
--> statement-breakpoint
CREATE INDEX email_delivery_wallet ON email_delivery(wallet,requested_at);
--> statement-breakpoint
CREATE INDEX email_delivery_recipient ON email_delivery(recipient_hash,requested_at);
