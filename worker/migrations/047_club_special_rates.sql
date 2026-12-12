-- тематичні клуби (Пасха, Різдво, День Подяки) і оцінки клубу й ігор після проведення
ALTER TABLE club_plans ADD COLUMN special TEXT;
CREATE TABLE IF NOT EXISTS club_rates (plan_id TEXT NOT NULL, team_id TEXT, tg_id TEXT NOT NULL, name TEXT, club INTEGER, games TEXT, note TEXT, at TEXT, PRIMARY KEY (plan_id, tg_id));
CREATE INDEX IF NOT EXISTS club_rates_team ON club_rates (team_id);
