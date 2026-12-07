-- btree_gist lets a GiST index compare plain values (space_id = space_id)
-- next to ranges (period && period). The bookings no-overlap rule needs both.
-- It is a trusted extension, so the database owner can create it.
CREATE EXTENSION IF NOT EXISTS btree_gist;
