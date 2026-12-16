CREATE TABLE IF NOT EXISTS "weekly_tournament_player_scores" (
  "cycle_sequence" integer NOT NULL,
  "group_public_id" integer NOT NULL,
  "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "score" bigint DEFAULT 0 NOT NULL,
  "fish_hit_count" integer DEFAULT 0 NOT NULL,
  "legendary_hit_count" integer DEFAULT 0 NOT NULL,
  "mythic_hit_count" integer DEFAULT 0 NOT NULL,
  "exotic_hit_count" integer DEFAULT 0 NOT NULL,
  "arcane_hit_count" integer DEFAULT 0 NOT NULL,
  "reached_score_at" timestamp DEFAULT now() NOT NULL,
  PRIMARY KEY ("cycle_sequence", "group_public_id", "player_id")
);

CREATE INDEX IF NOT EXISTS "weekly_tournament_player_scores_player_idx"
  ON "weekly_tournament_player_scores" ("player_id");

ALTER TABLE "player_stats"
  ADD COLUMN IF NOT EXISTS "arcane_dry_casts_current" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "arcane_max_dry_casts" integer DEFAULT 0 NOT NULL;

CREATE INDEX IF NOT EXISTS "weekly_tournament_groups_cycle_player_idx"
  ON "weekly_tournament_groups" ("cycle_sequence", "player_id");
CREATE INDEX IF NOT EXISTS "weekly_tournament_groups_cycle_group_idx"
  ON "weekly_tournament_groups" ("cycle_sequence", "group_public_id");
CREATE INDEX IF NOT EXISTS "party_boat_members_player_idx"
  ON "party_boat_members" ("player_id");
CREATE INDEX IF NOT EXISTS "guild_members_player_idx"
  ON "guild_members" ("player_id");
CREATE INDEX IF NOT EXISTS "guild_totems_guild_idx"
  ON "guild_totems" ("guild_id");
CREATE INDEX IF NOT EXISTS "guild_boosts_guild_idx"
  ON "guild_boosts" ("guild_id");
CREATE INDEX IF NOT EXISTS "player_buffs_player_ends_idx"
  ON "player_buffs" ("player_id", "ends_at");
CREATE INDEX IF NOT EXISTS "global_notifications_ends_idx"
  ON "global_notifications" ("ends_at");
CREATE INDEX IF NOT EXISTS "sessions_expires_idx"
  ON "sessions" ("expires_at");
CREATE INDEX IF NOT EXISTS "fishing_runs_player_last_sync_idx"
  ON "fishing_runs" ("player_id", "last_sync_at" DESC);
CREATE INDEX IF NOT EXISTS "gear_items_owner_idx"
  ON "gear_items" ("owner_id");
CREATE INDEX IF NOT EXISTS "tournament_registrations_tid_pid_idx"
  ON "tournament_registrations" ("tournament_id", "player_id");
CREATE INDEX IF NOT EXISTS "tournament_registrations_tid_gid_idx"
  ON "tournament_registrations" ("tournament_id", "guild_id");
CREATE INDEX IF NOT EXISTS "player_login_logs_player_created_idx"
  ON "player_login_logs" ("player_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "market_orders_owner_status_idx"
  ON "market_orders" ("owner_id", "status");
CREATE INDEX IF NOT EXISTS "barter_offers_owner_status_idx"
  ON "barter_offers" ("owner_id", "status");
