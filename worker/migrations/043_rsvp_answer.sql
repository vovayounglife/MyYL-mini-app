-- відповідь на подію: yes (йду) / maybe (можливо) / no (не йду); порожнє = yes
ALTER TABLE rsvp ADD COLUMN ans TEXT;
-- що змінилось у події (дата/час/місце) — показуємо тим, хто записався
ALTER TABLE events ADD COLUMN chg TEXT;
