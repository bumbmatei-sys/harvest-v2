-- U01-11: the replay of the restore record runs only on a database an operator has marked as a restored copy, with the moment it was restored
-- to. The mark is cleared by a replay that finishes with nothing left to do, so a live database never carries it. Owner only, as 0306.
ALTER TABLE public.restore_epoch ADD COLUMN restored_to timestamptz;
