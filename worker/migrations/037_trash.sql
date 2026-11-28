-- архів усього, що видаляють у застосунку: категорія, що саме, хто й коли
CREATE TABLE IF NOT EXISTS trash (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, cat TEXT, title TEXT, info TEXT, data TEXT, team_id TEXT, unit TEXT,
  by_id TEXT, by_name TEXT, at TEXT
);
CREATE INDEX IF NOT EXISTS trash_cat ON trash (cat, seq);
