-- Original serving and nutrition snapshot for log entries (R5).
--
-- Editing servings scales from the values the entry was created with, so
-- changing 1 -> 1.5 -> 1 returns the original totals exactly.
--
-- Adds nullable columns and a trigger. No rows are modified; an older row takes
-- its snapshot from its current values the first time it is updated.
ALTER TABLE daily_log
  ADD COLUMN base_servings NUMERIC,
  ADD COLUMN base_calories NUMERIC,
  ADD COLUMN base_protein NUMERIC,
  ADD COLUMN base_carbs NUMERIC,
  ADD COLUMN base_fat NUMERIC;

CREATE FUNCTION keep_log_original_nutrition()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- A restored entry brings its own snapshot; a new one starts from its values
    NEW.base_servings := coalesce(NEW.base_servings, NEW.servings);
    NEW.base_calories := coalesce(NEW.base_calories, NEW.calories);
    NEW.base_protein := coalesce(NEW.base_protein, NEW.protein);
    NEW.base_carbs := coalesce(NEW.base_carbs, NEW.carbs);
    NEW.base_fat := coalesce(NEW.base_fat, NEW.fat);
  ELSE
    -- The snapshot never changes after the entry exists
    NEW.base_servings := coalesce(OLD.base_servings, OLD.servings);
    NEW.base_calories := coalesce(OLD.base_calories, OLD.calories);
    NEW.base_protein := coalesce(OLD.base_protein, OLD.protein);
    NEW.base_carbs := coalesce(OLD.base_carbs, OLD.carbs);
    NEW.base_fat := coalesce(OLD.base_fat, OLD.fat);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER daily_log_keep_original_nutrition
  BEFORE INSERT OR UPDATE ON daily_log
  FOR EACH ROW EXECUTE FUNCTION keep_log_original_nutrition();
