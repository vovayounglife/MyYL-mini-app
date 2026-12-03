-- картка команди: рік заснування, етап (активна / розвивається / на паузі), коли й де клуб, нотатка
ALTER TABLE teams ADD COLUMN founded TEXT;
ALTER TABLE teams ADD COLUMN phase TEXT;
ALTER TABLE teams ADD COLUMN info TEXT;
