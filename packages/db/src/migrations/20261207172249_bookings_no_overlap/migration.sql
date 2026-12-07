-- No double booking: one space can't have two live bookings whose periods
-- overlap. Live = held, confirmed or checked_in; a cancelled, completed or
-- no-show booking frees its time. A second booking that overlaps fails with
-- SQLSTATE 23P01, which the API answers with 409.
--
-- Drizzle can't express EXCLUDE, so this file is hand-written and the schema
-- snapshot doesn't know about it. Never use db:push: it would drop it.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap"
	EXCLUDE USING gist ("space_id" WITH =, "period" WITH &&)
	WHERE ("status" IN ('held', 'confirmed', 'checked_in'));
