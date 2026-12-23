-- Arcane Aquarium (奥术水族馆) tables: personal exhibition hall, multi-tank showcase, and social visits

CREATE TABLE IF NOT EXISTS "player_aquarium_state" (
  "player_id" uuid PRIMARY KEY NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "hall_name" varchar(32) DEFAULT '星澜奥术海馆' NOT NULL,
  "hall_motto" varchar(80) DEFAULT '汇万海珍鳞，藏星汐巨影。' NOT NULL,
  "is_public" boolean DEFAULT true NOT NULL,
  "unlocked_tanks" integer DEFAULT 1 NOT NULL,
  "unlocked_themes" jsonb DEFAULT '["coral_sunlight"]'::jsonb NOT NULL,
  "pearl_essence" bigint DEFAULT 0 NOT NULL,
  "total_ecology_score" integer DEFAULT 0 NOT NULL,
  "cached_bonuses" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "total_likes" integer DEFAULT 0 NOT NULL,
  "last_harvest_at" timestamp DEFAULT now() NOT NULL,
  "daily_visit_date" varchar(10),
  "daily_visit_likes" integer DEFAULT 0 NOT NULL,
  "claimed_milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "shop_purchases" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "player_aquarium_state_public_score_idx"
  ON "player_aquarium_state" ("is_public", "total_ecology_score" DESC);

CREATE TABLE IF NOT EXISTS "player_aquarium_tanks" (
  "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "tank_index" integer NOT NULL,
  "name" varchar(24) DEFAULT '主展缸' NOT NULL,
  "theme_id" varchar(32) DEFAULT 'coral_sunlight' NOT NULL,
  "capacity" integer DEFAULT 6 NOT NULL,
  "guardian_spirit_id" uuid,
  "entries" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "player_aquarium_tanks_pk" PRIMARY KEY ("player_id", "tank_index")
);

CREATE INDEX IF NOT EXISTS "player_aquarium_tanks_player_idx"
  ON "player_aquarium_tanks" ("player_id");

CREATE TABLE IF NOT EXISTS "player_aquarium_likes" (
  "visitor_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "host_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "like_date" varchar(10) NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "player_aquarium_likes_pk" PRIMARY KEY ("visitor_id", "host_id", "like_date")
);

CREATE INDEX IF NOT EXISTS "player_aquarium_likes_host_idx"
  ON "player_aquarium_likes" ("host_id", "like_date");
