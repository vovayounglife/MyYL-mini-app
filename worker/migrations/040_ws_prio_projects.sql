-- робочий простір: пріоритет задачі; у проектів — кілька відповідальних і команда проекту
ALTER TABLE ws_cards ADD COLUMN prio TEXT;
ALTER TABLE ws_items ADD COLUMN owners TEXT;
ALTER TABLE ws_items ADD COLUMN people TEXT;
