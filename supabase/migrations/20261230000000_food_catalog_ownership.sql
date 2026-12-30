-- Food catalog ownership (R7).
--
-- Personal foods (user_id = auth.uid()) are private and owner-managed.
-- Shared catalog rows (user_id IS NULL) are read-only to app users; only the
-- service role (which bypasses RLS) writes them, from server-authored data.
--
-- Changes policies and indexes and adds a function and a trigger. No rows are
-- modified.

-- ── foods policies ───────────────────────────────────────────
-- The SELECT policy from the initial schema is already correct and is kept.
DROP POLICY IF EXISTS "Foods are insertable by service role" ON foods;
DROP POLICY IF EXISTS "Foods are updatable by owner or service role" ON foods;

CREATE POLICY "Users can create own foods" ON foods
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update own foods" ON foods
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own foods" ON foods
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- ── food_serving_units policies (follow the parent food) ─────
DROP POLICY IF EXISTS "Food serving units are viewable by everyone" ON food_serving_units;
DROP POLICY IF EXISTS "Food serving units are insertable" ON food_serving_units;
DROP POLICY IF EXISTS "Food serving units are updatable" ON food_serving_units;

CREATE POLICY "Serving units are visible with their food" ON food_serving_units
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM foods WHERE foods.id = food_serving_units.food_id
      AND (foods.user_id IS NULL OR foods.user_id = auth.uid()))
  );

CREATE POLICY "Users can manage serving units of own foods" ON food_serving_units
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM foods WHERE foods.id = food_serving_units.food_id AND foods.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM foods WHERE foods.id = food_serving_units.food_id AND foods.user_id = auth.uid())
  );

-- ── references to foods must be to foods you can see ─────────
-- Otherwise one user could pin another's private food (and block its deletion).
-- RESTRICTIVE: applies on top of the existing own-row policies, to new writes.
CREATE POLICY "Meal foods reference visible foods" ON meal_foods
  AS RESTRICTIVE FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM foods WHERE foods.id = meal_foods.food_id
      AND (foods.user_id IS NULL OR foods.user_id = auth.uid()))
  );
CREATE POLICY "Meal foods stay on visible foods" ON meal_foods
  AS RESTRICTIVE FOR UPDATE USING (true) WITH CHECK (
    EXISTS (SELECT 1 FROM foods WHERE foods.id = meal_foods.food_id
      AND (foods.user_id IS NULL OR foods.user_id = auth.uid()))
  );
CREATE POLICY "Log entries reference visible foods" ON daily_log
  AS RESTRICTIVE FOR INSERT WITH CHECK (
    food_id IS NULL OR EXISTS (SELECT 1 FROM foods WHERE foods.id = daily_log.food_id
      AND (foods.user_id IS NULL OR foods.user_id = auth.uid()))
  );
CREATE POLICY "Log entries stay on visible foods" ON daily_log
  AS RESTRICTIVE FOR UPDATE USING (true) WITH CHECK (
    food_id IS NULL OR EXISTS (SELECT 1 FROM foods WHERE foods.id = daily_log.food_id
      AND (foods.user_id IS NULL OR foods.user_id = auth.uid()))
  );
CREATE POLICY "Favorites reference visible foods" ON food_favorites
  AS RESTRICTIVE FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM foods WHERE foods.id = food_favorites.food_id
      AND (foods.user_id IS NULL OR foods.user_id = auth.uid()))
  );
CREATE POLICY "Favorites stay on visible foods" ON food_favorites
  AS RESTRICTIVE FOR UPDATE USING (true) WITH CHECK (
    EXISTS (SELECT 1 FROM foods WHERE foods.id = food_favorites.food_id
      AND (foods.user_id IS NULL OR foods.user_id = auth.uid()))
  );

-- ── a food in your saved meal cannot be deleted ──────────────
-- Reports read a logged meal's current foods, so cascading would rewrite
-- history. A trigger rather than a stricter foreign key, so that deleting an
-- account is never blocked, including by another account's older reference.
CREATE FUNCTION keep_saved_meal_ingredients()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.meal_foods mf
    JOIN public.meals m ON m.id = mf.meal_id
    WHERE mf.food_id = OLD.id AND m.user_id = OLD.user_id
  )
  -- Already gone when this delete is part of deleting the account
  AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id)
  THEN
    RAISE EXCEPTION 'food is used in a saved meal' USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER foods_keep_saved_meal_ingredients
  BEFORE DELETE ON foods
  FOR EACH ROW WHEN (OLD.user_id IS NOT NULL)
  EXECUTE FUNCTION keep_saved_meal_ingredients();

-- ── barcode uniqueness is per owner ──────────────────────────
-- A global UNIQUE let one user's private food claim a barcode for everyone.
CREATE UNIQUE INDEX foods_shared_barcode_key ON foods (barcode) WHERE user_id IS NULL;
CREATE UNIQUE INDEX foods_owner_barcode_key ON foods (user_id, barcode) WHERE user_id IS NOT NULL;
ALTER TABLE foods DROP CONSTRAINT IF EXISTS foods_barcode_key;

-- ── literal substring search ─────────────────────────────────
-- The term is a bound argument, so punctuation and wildcard characters have no
-- special meaning. SECURITY INVOKER keeps the caller's RLS in force.
CREATE FUNCTION search_foods(search_term TEXT)
RETURNS SETOF foods
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT *
  FROM public.foods
  WHERE strpos(lower(name), lower(search_term)) > 0
     OR strpos(lower(coalesce(brand, '')), lower(search_term)) > 0
  ORDER BY name
  LIMIT 20
$$;
