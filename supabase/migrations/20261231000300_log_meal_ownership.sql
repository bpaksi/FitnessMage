-- A log entry may only point at the caller's own saved meal. The API already
-- checks this; without the policy a direct write could reference another
-- user's meal and stop its owner from deleting it.
CREATE POLICY "Log entries reference own meals" ON daily_log
  AS RESTRICTIVE FOR INSERT WITH CHECK (
    meal_id IS NULL OR EXISTS (SELECT 1 FROM meals WHERE meals.id = daily_log.meal_id
      AND meals.user_id = auth.uid())
  );
CREATE POLICY "Log entries stay on own meals" ON daily_log
  AS RESTRICTIVE FOR UPDATE USING (true) WITH CHECK (
    meal_id IS NULL OR EXISTS (SELECT 1 FROM meals WHERE meals.id = daily_log.meal_id
      AND meals.user_id = auth.uid())
  );
