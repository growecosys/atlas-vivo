ALTER TABLE accounts ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE accounts SET is_test=1
WHERE email='delivered@resend.dev' AND email_verified=0 AND wallet IN (
  '0xecededefda33bf8a122564bc06ce44374b39a4fc',
  '0x430eb03eb35386b0fed6235fa6cd172d6fe5978d'
);
