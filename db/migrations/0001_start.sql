CREATE TABLE users (id SERIAL PRIMARY KEY, email TEXT NOT NULL, phone TEXT, backup_email TEXT);
CREATE TABLE orders (id SERIAL PRIMARY KEY, user_id INT REFERENCES users(id));
CREATE TABLE login_history (user_id INT REFERENCES users(id), at TIMESTAMPTZ NOT NULL);
