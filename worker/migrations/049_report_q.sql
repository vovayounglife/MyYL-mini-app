-- «Поставити питання» до запису у звіті: вища роль питає автора (наприклад, чи точно 24 год КР)
CREATE TABLE IF NOT EXISTS report_q (id TEXT PRIMARY KEY, report_id TEXT, from_id TEXT, from_name TEXT, to_id TEXT, text TEXT, at TEXT, answer TEXT, answered_at TEXT);
CREATE INDEX IF NOT EXISTS report_q_to ON report_q (to_id);
CREATE INDEX IF NOT EXISTS report_q_rep ON report_q (report_id);
