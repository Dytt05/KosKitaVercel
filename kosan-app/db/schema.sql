-- Skema basis data KosKita (SQLite). Dasar untuk ERD.
CREATE TABLE IF NOT EXISTS rooms (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  room_number   TEXT    NOT NULL UNIQUE,
  monthly_price INTEGER NOT NULL CHECK (monthly_price >= 0),
  status        TEXT    NOT NULL DEFAULT 'Kosong' CHECK (status IN ('Kosong','Terisi'))
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone         TEXT NOT NULL DEFAULT '',
  role          TEXT NOT NULL CHECK (role IN ('Admin','Penghuni')),
  room_id       INTEGER REFERENCES rooms(id) ON DELETE RESTRICT,
  status        TEXT NOT NULL DEFAULT 'Aktif' CHECK (status IN ('Aktif','Menunggu','Nonaktif'))
);
-- Satu kamar hanya untuk satu penghuni (NULL boleh banyak, mis. Admin).
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_room ON users(room_id);

CREATE TABLE IF NOT EXISTS complaints (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  photo_path  TEXT,
  status      TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Proses','Selesai')),
  admin_note  TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (date('now')),
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS bills (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bill_month TEXT NOT NULL CHECK (bill_month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  total      INTEGER NOT NULL CHECK (total >= 0),
  due_date   TEXT NOT NULL,
  paid_date  TEXT,
  status     TEXT NOT NULL DEFAULT 'Belum Lunas' CHECK (status IN ('Lunas','Belum Lunas')),
  UNIQUE (user_id, bill_month)
);
