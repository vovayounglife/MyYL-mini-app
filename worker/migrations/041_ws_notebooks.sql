-- робочий простір: блокноти (набір сторінок) і сторінки-посилання на зовнішні файли
ALTER TABLE ws_pages ADD COLUMN kind TEXT;
ALTER TABLE ws_pages ADD COLUMN url TEXT;
