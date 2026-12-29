ALTER TABLE users
  DROP COLUMN phone,
  DROP COLUMN backup_email;

DELETE FROM login_history;
ALTER TABLE orders ADD COLUMN region TEXT NOT NULL;
