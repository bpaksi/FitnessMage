-- Save a meal and its ingredient list in one transaction (R6).
--
-- Adds one function. No tables, policies or rows are changed.
--
-- SECURITY INVOKER: the caller's row-level security still applies, so a meal can
-- only be written by its owner and only with foods the owner can see. A function
-- body runs in a single transaction, so any error below undoes the whole save.
--
-- p_is_new with a caller-chosen p_meal_id makes a repeated create harmless: the
-- retry of a save whose response was lost replaces that meal instead of adding
-- a second one.
CREATE FUNCTION save_meal(
  p_name TEXT,
  p_total_servings NUMERIC,
  p_foods JSONB,
  p_meal_id UUID DEFAULT NULL,
  p_is_new BOOLEAN DEFAULT TRUE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_meal_id UUID;
BEGIN
  IF coalesce(btrim(p_name), '') = '' THEN
    RAISE EXCEPTION 'meal name is required' USING ERRCODE = 'check_violation';
  END IF;
  -- Infinity and NaN both sort above every finite number
  IF p_total_servings IS NULL OR p_total_servings <= 0 OR p_total_servings >= 'Infinity' THEN
    RAISE EXCEPTION 'total servings must be positive' USING ERRCODE = 'check_violation';
  END IF;
  IF p_foods IS NULL OR jsonb_typeof(p_foods) <> 'array' THEN
    RAISE EXCEPTION 'foods must be a list' USING ERRCODE = 'check_violation';
  END IF;

  IF p_is_new THEN
    INSERT INTO public.meals AS m (id, user_id, name, total_servings)
    VALUES (coalesce(p_meal_id, gen_random_uuid()), auth.uid(), btrim(p_name), p_total_servings)
    ON CONFLICT (id) DO UPDATE
      SET name = EXCLUDED.name, total_servings = EXCLUDED.total_servings, updated_at = now()
      WHERE m.user_id = auth.uid()
    RETURNING m.id INTO v_meal_id;
  ELSE
    -- Also locks the meal, so concurrent saves apply one after the other
    UPDATE public.meals
    SET name = btrim(p_name), total_servings = p_total_servings, updated_at = now()
    WHERE id = p_meal_id AND user_id = auth.uid()
    RETURNING id INTO v_meal_id;
  END IF;

  IF v_meal_id IS NULL THEN
    RAISE EXCEPTION 'meal not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_foods) AS f(food_id UUID, servings NUMERIC)
    WHERE f.servings IS NULL OR f.servings <= 0 OR f.servings >= 'Infinity'
  ) THEN
    RAISE EXCEPTION 'servings must be positive' USING ERRCODE = 'check_violation';
  END IF;
  -- foods is read through the caller's RLS, so another user's food is missing too
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_foods) AS f(food_id UUID, servings NUMERIC)
    WHERE NOT EXISTS (SELECT 1 FROM public.foods WHERE foods.id = f.food_id)
  ) THEN
    RAISE EXCEPTION 'ingredient not found' USING ERRCODE = 'foreign_key_violation';
  END IF;

  DELETE FROM public.meal_foods WHERE meal_id = v_meal_id;
  INSERT INTO public.meal_foods (meal_id, food_id, servings)
  SELECT v_meal_id, f.food_id, f.servings
  FROM jsonb_to_recordset(p_foods) AS f(food_id UUID, servings NUMERIC);

  RETURN v_meal_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION save_meal(TEXT, NUMERIC, JSONB, UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION save_meal(TEXT, NUMERIC, JSONB, UUID, BOOLEAN) TO authenticated, service_role;
