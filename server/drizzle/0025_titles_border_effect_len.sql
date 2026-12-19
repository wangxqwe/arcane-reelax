-- Expand titles.border_effect from varchar(16) to varchar(32) so tournament-stellar (18) and tournament-sovereign (20) fit.
ALTER TABLE "titles" ALTER COLUMN "border_effect" TYPE varchar(32);
