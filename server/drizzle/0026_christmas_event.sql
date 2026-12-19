-- Christmas Winter Tide Festival (星雪极光夜 · 圣诞冬潮祭)
CREATE TABLE IF NOT EXISTS "christmas_tree_state" (
  "event_key" varchar(32) PRIMARY KEY NOT NULL,
  "total_bells" bigint DEFAULT 0 NOT NULL,
  "current_stage" integer DEFAULT 0 NOT NULL,
  "stage_unlocked_at" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "blessing_stage" integer DEFAULT 0 NOT NULL,
  "blessing_ends_at" timestamp,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "player_christmas_state" (
  "event_key" varchar(32) NOT NULL,
  "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "bells" bigint DEFAULT 0 NOT NULL,
  "snow_points" bigint DEFAULT 0 NOT NULL,
  "bells_donated" bigint DEFAULT 0 NOT NULL,
  "stockings" integer DEFAULT 0 NOT NULL,
  "daily_drop_date" varchar(10),
  "daily_bells_dropped" integer DEFAULT 0 NOT NULL,
  "daily_stockings_dropped" integer DEFAULT 0 NOT NULL,
  "fish_pity_casts" integer DEFAULT 0 NOT NULL,
  "fish_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "fish_discovered" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "claimed_tree_stages" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "claimed_calendar_days" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "claimed_calendar_milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "claimed_collection_milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "shop_purchases" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "player_christmas_state_pk" PRIMARY KEY ("event_key", "player_id")
);

CREATE INDEX IF NOT EXISTS "player_christmas_state_player_idx"
  ON "player_christmas_state" ("player_id");
