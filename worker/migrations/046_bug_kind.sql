-- «Повідомити про помилку чи запропонувати ідею»: тип звернення (bug / comment / idea)
ALTER TABLE bugs ADD COLUMN kind TEXT;
