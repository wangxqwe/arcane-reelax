CREATE TABLE IF NOT EXISTS "player_custom_avatars" (
  "id" varchar(64) PRIMARY KEY NOT NULL,
  "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
  "mime_type" varchar(32) DEFAULT 'image/webp' NOT NULL,
  "width" integer DEFAULT 256 NOT NULL,
  "height" integer DEFAULT 256 NOT NULL,
  "size_bytes" integer DEFAULT 0 NOT NULL,
  "data_base64" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "player_custom_avatars_player_idx"
  ON "player_custom_avatars" ("player_id");
