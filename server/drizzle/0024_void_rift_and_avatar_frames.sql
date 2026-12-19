-- Void Tidal Rift & Avatar Halo Frames tables
CREATE TABLE IF NOT EXISTS "player_rift_state" (
  "player_id" uuid PRIMARY KEY NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "active_depth" integer DEFAULT 0 NOT NULL,
  "stardust" bigint DEFAULT 0 NOT NULL,
  "mythic_pity" integer DEFAULT 0 NOT NULL,
  "exotic_pity" integer DEFAULT 0 NOT NULL,
  "arcane_pity" integer DEFAULT 0 NOT NULL,
  "equipped_avatar_frame" varchar(32),
  "unlocked_avatar_frames" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "sovereign_frame_ends_at" timestamp,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "player_rift_fish" (
  "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "fish_id" varchar(32) NOT NULL,
  "quantity" bigint DEFAULT 0 NOT NULL,
  "total_caught" bigint DEFAULT 0 NOT NULL,
  "best_weight_grams" integer DEFAULT 0 NOT NULL,
  "best_tier" varchar(24) DEFAULT 'normal' NOT NULL,
  "is_locked" boolean DEFAULT false NOT NULL,
  "first_caught_at" timestamp DEFAULT now() NOT NULL,
  "last_caught_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "player_rift_fish_player_id_fish_id_pk" PRIMARY KEY ("player_id", "fish_id")
);

CREATE INDEX IF NOT EXISTS "player_rift_fish_player_idx"
  ON "player_rift_fish" ("player_id");

CREATE TABLE IF NOT EXISTS "player_rift_weekly" (
  "week_key" varchar(16) NOT NULL,
  "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "score" bigint DEFAULT 0 NOT NULL,
  "casts" integer DEFAULT 0 NOT NULL,
  "claimed_milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "shop_purchases" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "reward_settled" boolean DEFAULT false NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "player_rift_weekly_week_key_player_id_pk" PRIMARY KEY ("week_key", "player_id")
);

CREATE INDEX IF NOT EXISTS "player_rift_weekly_rank_idx"
  ON "player_rift_weekly" ("week_key", "score" DESC);
