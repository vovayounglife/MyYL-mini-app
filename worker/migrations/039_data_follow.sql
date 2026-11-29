-- особиста статистика (МГ, КР, знані) іде за людиною: звідки прибрали, поки людина без команди
ALTER TABLE reports ADD COLUMN prev_team TEXT;
ALTER TABLE known ADD COLUMN prev_team TEXT;
