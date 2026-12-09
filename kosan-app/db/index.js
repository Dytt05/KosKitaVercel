const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const d = new Database(file);
  d.pragma('foreign_keys = ON');
  d.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  // Migrasi untuk database lama (sebelum kolom status ada)
  if (!d.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'status'))
    d.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'Aktif' CHECK (status IN ('Aktif','Menunggu','Nonaktif'))");
  return d;
}
module.exports = { open };
