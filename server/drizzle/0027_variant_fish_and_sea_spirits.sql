-- Phantom Tide Ecological Variants & Sea Spirit Companions (幻潮与海灵)
CREATE TABLE IF NOT EXISTS "player_variant_state" (
  "player_id" uuid PRIMARY KEY NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "dry_casts" integer DEFAULT 0 NOT NULL,
  "phantom_gleam" bigint DEFAULT 0 NOT NULL,
  "elixir_charges" integer DEFAULT 0 NOT NULL,
  "elixir_variant_type" varchar(24),
  "total_discovered_combos" integer DEFAULT 0 NOT NULL,
  "total_discovered_species" integer DEFAULT 0 NOT NULL,
  "claimed_milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "player_variant_fish" (
  "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "fish_id" varchar(64) NOT NULL REFERENCES "fish"("id") ON DELETE cascade,
  "variant_type" varchar(24) NOT NULL,
  "quantity" bigint DEFAULT 0 NOT NULL,
  "total_caught" bigint DEFAULT 0 NOT NULL,
  "best_weight_grams" integer DEFAULT 0 NOT NULL,
  "best_trophy_tier" varchar(24) DEFAULT 'normal' NOT NULL,
  "is_locked" boolean DEFAULT false NOT NULL,
  "first_caught_at" timestamp DEFAULT now() NOT NULL,
  "last_caught_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "player_variant_fish_pk" PRIMARY KEY ("player_id", "fish_id", "variant_type")
);

CREATE INDEX IF NOT EXISTS "player_variant_fish_player_idx"
  ON "player_variant_fish" ("player_id");

CREATE INDEX IF NOT EXISTS "player_variant_fish_recent_idx"
  ON "player_variant_fish" ("last_caught_at" DESC);

CREATE TABLE IF NOT EXISTS "player_spirit_state" (
  "player_id" uuid PRIMARY KEY NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "egg_dry_casts" integer DEFAULT 0 NOT NULL,
  "shiny_egg_pity" integer DEFAULT 0 NOT NULL,
  "starter_egg_claimed" boolean DEFAULT false NOT NULL,
  "normal_eggs" integer DEFAULT 0 NOT NULL,
  "rare_eggs" integer DEFAULT 0 NOT NULL,
  "spirit_dew" bigint DEFAULT 0 NOT NULL,
  "spirit_marks" bigint DEFAULT 0 NOT NULL,
  "active_spirit_id" uuid,
  "daily_dispatch_date" varchar(10),
  "daily_dispatch_claims" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "player_sea_spirits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "species_id" varchar(32) NOT NULL,
  "nickname" varchar(24),
  "is_shiny" boolean DEFAULT false NOT NULL,
  "level" integer DEFAULT 1 NOT NULL,
  "exp" bigint DEFAULT 0 NOT NULL,
  "stars" integer DEFAULT 0 NOT NULL,
  "star_shards" integer DEFAULT 0 NOT NULL,
  "traits" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "status" varchar(16) DEFAULT 'idle' NOT NULL,
  "acquired_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "player_sea_spirits_player_species_idx"
  ON "player_sea_spirits" ("player_id", "species_id");

CREATE INDEX IF NOT EXISTS "player_sea_spirits_player_idx"
  ON "player_sea_spirits" ("player_id");

CREATE TABLE IF NOT EXISTS "player_spirit_dispatches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "spirit_id" uuid NOT NULL REFERENCES "player_sea_spirits"("id") ON DELETE cascade,
  "slot_index" integer NOT NULL,
  "biome_id" varchar(16) NOT NULL REFERENCES "biomes"("id"),
  "duration_hours" integer NOT NULL,
  "status" varchar(16) DEFAULT 'active' NOT NULL,
  "started_at" timestamp DEFAULT now() NOT NULL,
  "ends_at" timestamp NOT NULL,
  "reward_result" jsonb,
  "claimed_at" timestamp
);

CREATE UNIQUE INDEX IF NOT EXISTS "player_spirit_dispatches_active_slot_idx"
  ON "player_spirit_dispatches" ("player_id", "slot_index")
  WHERE "status" = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS "player_spirit_dispatches_active_spirit_idx"
  ON "player_spirit_dispatches" ("spirit_id")
  WHERE "status" = 'active';

CREATE INDEX IF NOT EXISTS "player_spirit_dispatches_player_idx"
  ON "player_spirit_dispatches" ("player_id", "status");
