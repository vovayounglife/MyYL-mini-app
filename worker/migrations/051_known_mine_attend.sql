-- «Мій список» знаних: підлітки з чужих/командних списків, яких я теж веду, зі своїм етапом
CREATE TABLE IF NOT EXISTS known_mine (known_id TEXT NOT NULL, tg_id TEXT NOT NULL, stage TEXT, added TEXT, PRIMARY KEY (known_id, tg_id));
CREATE INDEX IF NOT EXISTS known_mine_tg ON known_mine (tg_id);
-- присутність на клубі більше не ставиться автору звіту автоматично: тижню 14.12 зберегли відмітку тим, хто вже вніс клуб (один раз)
INSERT OR IGNORE INTO checkins (tg_id, week, club, mg, kr, updated)
  SELECT DISTINCT author_id, week, 1, 0, 0, '2026-12-14T17:00:00.000Z' FROM reports
  WHERE type = 'club' AND COALESCE(mode, '') <> 'не було' AND week = '2026-12-14' AND COALESCE(author_id, '') <> '' AND author_id <> '1173511760'
    AND NOT EXISTS (SELECT 1 FROM meta WHERE k = 'm051');
INSERT OR IGNORE INTO meta (k, v) VALUES ('m051', 1);
