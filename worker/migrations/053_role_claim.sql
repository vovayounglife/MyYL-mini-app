-- заявка від людини, яка обрала себе у складі: id ролі запису «без MyYL», який зникне після підтвердження
ALTER TABLE roles ADD COLUMN claim TEXT;
