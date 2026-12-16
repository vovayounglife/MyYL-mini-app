-- ерія може бути запропонована при реєстрації (state = 'pending') і зʼявляється в структурі, коли заявку підтверджено
ALTER TABLE areas ADD COLUMN state TEXT NOT NULL DEFAULT 'active';
