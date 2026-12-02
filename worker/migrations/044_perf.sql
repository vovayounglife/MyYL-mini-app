-- менше читань рядків: індекси під часті запити і знімок довідників одним рядком
CREATE INDEX IF NOT EXISTS reports_club ON reports (type, team_id, date);
CREATE INDEX IF NOT EXISTS reports_author ON reports (author_id, type);
CREATE INDEX IF NOT EXISTS known_author ON known (author_id, active);
CREATE INDEX IF NOT EXISTS known_added ON known (added);
CREATE TABLE IF NOT EXISTS cache (k TEXT PRIMARY KEY, ver INTEGER, data TEXT);
