-- про події нагадуємо лише за 1 день
UPDATE settings SET value = '1' WHERE key = 'EVENT_REMIND_DAYS' AND value = '3,1';
