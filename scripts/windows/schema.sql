--
-- PostgreSQL database dump
--


-- Dumped from database version 16.16 (Debian 16.16-1.pgdg12+1)
-- Dumped by pg_dump version 16.16 (Debian 16.16-1.pgdg12+1)


--
-- Name: drizzle; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA drizzle;




--
-- Name: __drizzle_migrations; Type: TABLE; Schema: drizzle; Owner: -
--

CREATE TABLE drizzle.__drizzle_migrations (
    id integer NOT NULL,
    hash text NOT NULL,
    created_at bigint
);


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE; Schema: drizzle; Owner: -
--

CREATE SEQUENCE drizzle.__drizzle_migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: drizzle; Owner: -
--

ALTER SEQUENCE drizzle.__drizzle_migrations_id_seq OWNED BY drizzle.__drizzle_migrations.id;


--
-- Name: accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email character varying(254) NOT NULL,
    password_hash character varying(255) NOT NULL,
    accepted_user_agreement_version character varying(20) DEFAULT '2026-08-13'::character varying NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: achievement_definitions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.achievement_definitions (
    id character varying(64) NOT NULL,
    category character varying(32) NOT NULL,
    name character varying(64) NOT NULL,
    description character varying(255) NOT NULL,
    threshold bigint NOT NULL,
    reward_relics integer DEFAULT 0 NOT NULL,
    title_id character varying(64),
    series_id character varying(64),
    series_step integer,
    series_total_steps integer,
    version integer DEFAULT 1 NOT NULL,
    order_index integer DEFAULT 0 NOT NULL,
    series_name character varying(64)
);


--
-- Name: admin_audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor character varying(64) DEFAULT 'admin'::character varying NOT NULL,
    action character varying(64) NOT NULL,
    target_type character varying(32) NOT NULL,
    target_id character varying(128),
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: announcements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.announcements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title character varying(80) NOT NULL,
    body text NOT NULL,
    level character varying(16) DEFAULT 'info'::character varying NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    expires_at timestamp without time zone
);


--
-- Name: arcane_sacrifice_contributions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.arcane_sacrifice_contributions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    round_id uuid NOT NULL,
    player_id uuid NOT NULL,
    resource_type character varying(16) NOT NULL,
    amount bigint NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    idempotency_key character varying(128),
    input_quantity bigint DEFAULT 0 NOT NULL
);


--
-- Name: arcane_sacrifice_rounds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.arcane_sacrifice_rounds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    day_date character varying(10) NOT NULL,
    round_number integer NOT NULL,
    cycle_ordinal integer NOT NULL,
    resource_type character varying(16) NOT NULL,
    target bigint NOT NULL,
    progress bigint DEFAULT 0 NOT NULL,
    status character varying(16) DEFAULT 'open'::character varying NOT NULL,
    opens_at timestamp without time zone NOT NULL,
    completed_at timestamp without time zone,
    effect_ends_at timestamp without time zone
);


--
-- Name: avatars; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.avatars (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    image_path character varying(255) DEFAULT ''::character varying NOT NULL,
    source character varying(16) DEFAULT 'base'::character varying NOT NULL,
    price_gold bigint,
    price_relics bigint,
    price_fragments bigint,
    is_active boolean DEFAULT true NOT NULL,
    order_index integer DEFAULT 0 NOT NULL
);


--
-- Name: baits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.baits (
    id character varying(32) NOT NULL,
    tier character varying(16) NOT NULL,
    name character varying(32) NOT NULL,
    unit_price integer DEFAULT 0 NOT NULL,
    luck integer DEFAULT 0 NOT NULL,
    min_rarity_index integer DEFAULT 0 NOT NULL,
    max_rarity_index integer DEFAULT 1 NOT NULL,
    fish_rarity_multipliers jsonb DEFAULT '{}'::jsonb,
    allows_relic boolean DEFAULT false NOT NULL,
    allows_gear boolean DEFAULT false NOT NULL,
    allows_chest boolean DEFAULT false NOT NULL,
    is_unlimited boolean DEFAULT false NOT NULL,
    order_index integer DEFAULT 0 NOT NULL
);


--
-- Name: banned_players; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.banned_players (
    player_id uuid NOT NULL,
    reason character varying(200) DEFAULT ''::character varying NOT NULL,
    expires_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: barter_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.barter_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    barter_offer_id uuid NOT NULL,
    kind character varying(16) NOT NULL,
    fish_id character varying(64) NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    remaining_quantity integer DEFAULT 1 NOT NULL
);


--
-- Name: barter_offers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.barter_offers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    status character varying(16) DEFAULT 'active'::character varying NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    accepted_at timestamp without time zone,
    cancelled_at timestamp without time zone,
    rarity character varying(16) DEFAULT 'mythic'::character varying NOT NULL,
    completion_reason character varying(32),
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: barter_trades; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.barter_trades (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    offer_id uuid NOT NULL,
    giver_id uuid NOT NULL,
    receiver_id uuid NOT NULL,
    give_fish_id character varying(64) NOT NULL,
    want_fish_id character varying(64) NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: biomes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.biomes (
    id character varying(16) NOT NULL,
    name character varying(32) NOT NULL,
    theme text NOT NULL,
    required_level integer DEFAULT 0 NOT NULL,
    unlock_cost bigint DEFAULT 0 NOT NULL,
    value_multiplier real DEFAULT 1 NOT NULL,
    direct_gold_min integer DEFAULT 50 NOT NULL,
    direct_gold_max integer DEFAULT 100 NOT NULL,
    order_index integer DEFAULT 0 NOT NULL,
    required_reincarnation_round integer DEFAULT 0 NOT NULL
);


--
-- Name: boat_definitions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.boat_definitions (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    description character varying(255) NOT NULL,
    capacity integer NOT NULL,
    hourly_rent_gold bigint NOT NULL,
    daily_rent_gold bigint NOT NULL,
    permanent_price_gold bigint NOT NULL,
    maintenance_fourteen_day_gold bigint NOT NULL,
    crew_experience_bonus_basis_points integer DEFAULT 0 NOT NULL,
    order_index integer DEFAULT 0 NOT NULL,
    image_path character varying(255) DEFAULT ''::character varying NOT NULL
);


--
-- Name: cdk_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cdk_codes (
    code character varying(32) NOT NULL,
    kind character varying(32) NOT NULL,
    payload jsonb NOT NULL,
    max_redemptions integer DEFAULT 1 NOT NULL,
    redemptions integer DEFAULT 0 NOT NULL,
    expires_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: cdk_redemptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cdk_redemptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(32) NOT NULL,
    player_id uuid NOT NULL,
    redeemed_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: chests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chests (
    id character varying(64) NOT NULL,
    name character varying(32) NOT NULL,
    price bigint NOT NULL,
    payment_options jsonb NOT NULL,
    rarity_chances jsonb NOT NULL,
    order_index integer DEFAULT 0 NOT NULL
);


--
-- Name: content_meta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.content_meta (
    id character varying(32) NOT NULL,
    content_version character varying(16) NOT NULL,
    stat_reset_cost_gold bigint DEFAULT 10000 NOT NULL
);


--
-- Name: convenience_entitlements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.convenience_entitlements (
    player_id uuid NOT NULL,
    product_id character varying(64) NOT NULL,
    is_active boolean DEFAULT false NOT NULL,
    ends_at timestamp without time zone
);


--
-- Name: convenience_purchases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.convenience_purchases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_id uuid NOT NULL,
    product_id character varying(64) NOT NULL,
    duration_seconds integer NOT NULL,
    price_gold bigint NOT NULL,
    starts_at timestamp without time zone DEFAULT now() NOT NULL,
    ends_at timestamp without time zone NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: daily_check_ins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.daily_check_ins (
    player_id uuid NOT NULL,
    date character varying(10) NOT NULL,
    cycle_index integer DEFAULT 1 NOT NULL,
    reward_day integer DEFAULT 1 NOT NULL,
    claimed_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: daily_harvest; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.daily_harvest (
    player_id uuid NOT NULL,
    date character varying(10) NOT NULL,
    casts integer DEFAULT 0 NOT NULL,
    fish_by_rarity jsonb DEFAULT '{}'::jsonb NOT NULL,
    gear integer DEFAULT 0 NOT NULL,
    chests integer DEFAULT 0 NOT NULL,
    relics integer DEFAULT 0 NOT NULL,
    gold_income bigint DEFAULT 0 NOT NULL,
    bait_cost bigint DEFAULT 0 NOT NULL,
    net_gold bigint DEFAULT 0 NOT NULL
);


--
-- Name: exchange_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.exchange_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_id uuid NOT NULL,
    kind character varying(32) NOT NULL,
    amount integer DEFAULT 0 NOT NULL,
    gold_cost bigint DEFAULT 0 NOT NULL,
    date character varying(10) NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: fish; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fish (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    biome_id character varying(16) NOT NULL,
    rarity character varying(16) NOT NULL,
    sell_price integer DEFAULT 0 NOT NULL,
    image_path character varying(255) DEFAULT ''::character varying NOT NULL
);


--
-- Name: fishing_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fishing_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_id uuid NOT NULL,
    status character varying(16) DEFAULT 'running'::character varying NOT NULL,
    mode character varying(16) DEFAULT 'online'::character varying NOT NULL,
    biome_id character varying(16) NOT NULL,
    total_casts integer NOT NULL,
    remaining_casts integer NOT NULL,
    cycle_duration_ms integer DEFAULT 6000 NOT NULL,
    started_at timestamp without time zone DEFAULT now() NOT NULL,
    next_cast_at timestamp without time zone,
    last_sync_at timestamp without time zone DEFAULT now() NOT NULL,
    offline_since timestamp without time zone,
    snapshot jsonb NOT NULL,
    results jsonb DEFAULT '[]'::jsonb NOT NULL,
    batch_gold bigint DEFAULT 0 NOT NULL,
    batch_experience bigint DEFAULT 0 NOT NULL,
    batch_fish_quantity bigint DEFAULT 0 NOT NULL,
    batch_relics integer DEFAULT 0 NOT NULL,
    batch_chests integer DEFAULT 0 NOT NULL,
    batch_gear_count integer DEFAULT 0 NOT NULL,
    guild_tax_gold bigint DEFAULT 0 NOT NULL,
    party_bonus_experience bigint DEFAULT 0 NOT NULL,
    ended_at timestamp without time zone,
    end_reason character varying(32),
    snapshot_key character varying(64) DEFAULT ''::character varying NOT NULL
);


--
-- Name: gear_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gear_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    template_id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    slot character varying(16) NOT NULL,
    rarity character varying(16) NOT NULL,
    quality integer DEFAULT 0 NOT NULL,
    quality_stars integer DEFAULT 0 NOT NULL,
    base_stats jsonb DEFAULT '{}'::jsonb NOT NULL,
    upgrade_level integer DEFAULT 0 NOT NULL,
    is_equipped boolean DEFAULT false NOT NULL,
    is_market_listed boolean DEFAULT false NOT NULL,
    is_locked boolean DEFAULT false NOT NULL,
    source_biome_id character varying(16),
    content_version character varying(16) DEFAULT '2026.22'::character varying NOT NULL,
    generation_version character varying(16) DEFAULT 'gear-v2'::character varying NOT NULL,
    acquired_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    equipped_slot character varying(16),
    limit_break_percent integer DEFAULT 0 NOT NULL,
    special_affixes jsonb DEFAULT '[]'::jsonb NOT NULL,
    cultivation_revision integer DEFAULT 0 NOT NULL
);


--
-- Name: gear_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gear_templates (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    slot character varying(16) NOT NULL,
    min_quality integer DEFAULT 0 NOT NULL,
    max_quality integer DEFAULT 100 NOT NULL,
    base_stat_range jsonb DEFAULT '{}'::jsonb NOT NULL,
    source_biome_id character varying(16),
    min_rarity_index integer DEFAULT 0 NOT NULL,
    max_rarity_index integer DEFAULT 6 NOT NULL,
    upgrade_gold_base bigint DEFAULT 1000 NOT NULL,
    upgrade_gold_growth real DEFAULT 1.6 NOT NULL,
    upgrade_relic_base integer DEFAULT 10 NOT NULL,
    upgrade_relic_growth real DEFAULT 1.4 NOT NULL,
    salvage_relic_min integer DEFAULT 0 NOT NULL,
    salvage_relic_max integer DEFAULT 0 NOT NULL,
    can_reroll boolean DEFAULT true NOT NULL
);


--
-- Name: global_buffs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.global_buffs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    buff_type character varying(16) NOT NULL,
    bonus_basis_points integer NOT NULL,
    purchaser_id uuid,
    starts_at timestamp without time zone DEFAULT now() NOT NULL,
    ends_at timestamp without time zone NOT NULL
);


--
-- Name: global_notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.global_notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind character varying(32) NOT NULL,
    player_id uuid NOT NULL,
    fish_id character varying(64),
    quantity integer DEFAULT 1 NOT NULL,
    starts_at timestamp without time zone DEFAULT now() NOT NULL,
    ends_at timestamp without time zone NOT NULL
);


--
-- Name: global_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.global_settings (
    key character varying(64) NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: guild_activities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guild_activities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    guild_id uuid NOT NULL,
    type character varying(48) NOT NULL,
    actor_player_id uuid,
    target_player_id uuid,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    occurred_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: guild_applications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guild_applications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    guild_id uuid NOT NULL,
    player_id uuid NOT NULL,
    message character varying(120) DEFAULT ''::character varying NOT NULL,
    status character varying(16) DEFAULT 'pending'::character varying NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    reviewed_at timestamp without time zone
);


--
-- Name: guild_boosts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guild_boosts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    guild_id uuid NOT NULL,
    type character varying(16) NOT NULL,
    is_active boolean DEFAULT false NOT NULL,
    starts_at timestamp without time zone,
    ends_at timestamp without time zone,
    purchased_units integer DEFAULT 0 NOT NULL
);


--
-- Name: guild_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guild_members (
    guild_id uuid NOT NULL,
    player_id uuid NOT NULL,
    role character varying(16) DEFAULT 'member'::character varying NOT NULL,
    joined_at timestamp without time zone DEFAULT now() NOT NULL,
    total_donated_gold bigint DEFAULT 0 NOT NULL,
    total_tax_contributed bigint DEFAULT 0 NOT NULL
);


--
-- Name: guild_name_style_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guild_name_style_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    guild_id uuid NOT NULL,
    mode character varying(16) NOT NULL,
    colors jsonb DEFAULT '[]'::jsonb,
    cost_gold bigint DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: guild_totems; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guild_totems (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    guild_id uuid NOT NULL,
    type character varying(16) NOT NULL,
    level integer DEFAULT 1 NOT NULL,
    upgrade_cost bigint DEFAULT 100000 NOT NULL,
    donated_gold bigint DEFAULT 0 NOT NULL,
    activated_until timestamp without time zone,
    activation_cost_gold bigint DEFAULT 100000 NOT NULL,
    boost_cost_gold bigint DEFAULT 500000 NOT NULL,
    boost_duration_minutes integer DEFAULT 30 NOT NULL,
    boost_max_units integer DEFAULT 48 NOT NULL,
    boosted_units integer DEFAULT 0 NOT NULL,
    boost_starts_at timestamp without time zone,
    boost_ends_at timestamp without time zone
);


--
-- Name: guild_trophies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guild_trophies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    guild_id uuid NOT NULL,
    tournament_id uuid,
    trophy_id character varying(64) NOT NULL,
    awarded_at timestamp without time zone DEFAULT now() NOT NULL,
    group_id character varying(32)
);


--
-- Name: guilds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guilds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(24) NOT NULL,
    tag character varying(8) NOT NULL,
    public_description character varying(120) DEFAULT '暂无公开介绍'::character varying NOT NULL,
    announcement character varying(120) DEFAULT ''::character varying NOT NULL,
    level integer DEFAULT 1 NOT NULL,
    experience bigint DEFAULT 0 NOT NULL,
    tax_rate_percent integer DEFAULT 0 NOT NULL,
    treasury_gold bigint DEFAULT 0 NOT NULL,
    leader_id uuid NOT NULL,
    name_style_mode character varying(16) DEFAULT 'default'::character varying NOT NULL,
    name_style_colors jsonb DEFAULT '[]'::jsonb,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    recruitment_mode character varying(16) DEFAULT 'open'::character varying NOT NULL,
    minimum_application_level integer DEFAULT 0 NOT NULL,
    name_style_angle integer DEFAULT 35 NOT NULL
);


--
-- Name: leaderboard_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leaderboard_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    category character varying(32) NOT NULL,
    date character varying(10) NOT NULL,
    generated_at timestamp without time zone DEFAULT now() NOT NULL,
    entries jsonb NOT NULL
);


--
-- Name: lighthouse_artifacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lighthouse_artifacts (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    description character varying(255) NOT NULL,
    stat_type character varying(16) NOT NULL,
    base_bonus integer DEFAULT 1 NOT NULL,
    max_level integer DEFAULT 20 NOT NULL,
    upgrade_relic_base integer DEFAULT 10 NOT NULL,
    upgrade_relic_growth real DEFAULT 1.5 NOT NULL,
    icon character varying(32) DEFAULT 'sparkles'::character varying NOT NULL,
    order_index integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: lighthouse_lottery_draws; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lighthouse_lottery_draws (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_id uuid NOT NULL,
    cost_relics integer DEFAULT 0 NOT NULL,
    reward_type character varying(32) NOT NULL,
    reward_id character varying(64),
    reward_amount integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: market_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.market_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    asset_type character varying(16) NOT NULL,
    side character varying(8) NOT NULL,
    status character varying(16) DEFAULT 'active'::character varying NOT NULL,
    limit_unit_price bigint NOT NULL,
    initial_quantity bigint NOT NULL,
    remaining_quantity bigint NOT NULL,
    gross_filled bigint DEFAULT 0 NOT NULL,
    fee_charged bigint DEFAULT 0 NOT NULL,
    fee_basis_points integer DEFAULT 500 NOT NULL,
    fish_id character varying(64),
    gear_id uuid,
    item_type character varying(32),
    escrow_gold bigint DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    filled_at timestamp without time zone,
    cancelled_at timestamp without time zone,
    asset_snapshot jsonb
);


--
-- Name: market_trades; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.market_trades (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    asset_type character varying(16) NOT NULL,
    fish_id character varying(64),
    unit_price bigint NOT NULL,
    quantity bigint NOT NULL,
    seller_id uuid NOT NULL,
    buyer_id uuid NOT NULL,
    seller_order_id uuid,
    buyer_order_id uuid,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    asset_snapshot jsonb
);


--
-- Name: mastery_targets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mastery_targets (
    id character varying(64) NOT NULL,
    biome_id character varying(16) NOT NULL,
    rarity character varying(16) NOT NULL,
    fish_id character varying(64) NOT NULL,
    level_index integer DEFAULT 0 NOT NULL,
    required_quantity bigint NOT NULL,
    xp_bonus_basis_points integer DEFAULT 250 NOT NULL,
    direct_gold_bonus_basis_points integer DEFAULT 250 NOT NULL,
    max_level integer DEFAULT 5 NOT NULL
);


--
-- Name: party_boat_crowdfunding; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.party_boat_crowdfunding (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    boat_id uuid NOT NULL,
    player_id uuid NOT NULL,
    gold bigint DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: party_boat_invitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.party_boat_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    boat_id uuid NOT NULL,
    player_id uuid NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: party_boat_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.party_boat_members (
    boat_id uuid NOT NULL,
    player_id uuid NOT NULL,
    role character varying(16) DEFAULT 'crew'::character varying NOT NULL,
    joined_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: party_boat_treasury_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.party_boat_treasury_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    boat_id uuid NOT NULL,
    actor_player_id uuid NOT NULL,
    entry_type character varying(32) NOT NULL,
    currency character varying(16) NOT NULL,
    amount bigint NOT NULL,
    balance_after bigint DEFAULT 0 NOT NULL,
    detail jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: party_boats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.party_boats (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    captain_id uuid NOT NULL,
    name character varying(24) DEFAULT '无名之船'::character varying NOT NULL,
    boat_definition_id character varying(64) NOT NULL,
    status character varying(16) DEFAULT 'active'::character varying NOT NULL,
    visibility character varying(16) DEFAULT 'public'::character varying NOT NULL,
    join_code character varying(8) NOT NULL,
    biome_id character varying(16) DEFAULT 'b_001'::character varying NOT NULL,
    helm_id uuid,
    treasury_gold bigint DEFAULT 0 NOT NULL,
    rental_ends_at timestamp without time zone,
    maintenance_due_at timestamp without time zone,
    upkeep_paid_at timestamp without time zone,
    is_permanent boolean DEFAULT false NOT NULL,
    crowdfunding_gold bigint DEFAULT 0 NOT NULL,
    crowdfunding_target bigint DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    treasury_relics bigint DEFAULT 0 NOT NULL,
    treasury_fragments bigint DEFAULT 0 NOT NULL,
    cross_biome_xp_ends_at timestamp without time zone
);


--
-- Name: player_achievements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_achievements (
    player_id uuid NOT NULL,
    achievement_id character varying(64) NOT NULL,
    progress bigint DEFAULT 0 NOT NULL,
    status character varying(16) DEFAULT 'in_progress'::character varying NOT NULL,
    claimed_at timestamp without time zone
);


--
-- Name: player_artifacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_artifacts (
    player_id uuid NOT NULL,
    artifact_id character varying(64) NOT NULL,
    level integer DEFAULT 1 NOT NULL,
    acquired_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: player_avatars; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_avatars (
    player_id uuid NOT NULL,
    avatar_id character varying(64) NOT NULL,
    unlocked_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: player_bait_casts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_bait_casts (
    player_id uuid NOT NULL,
    bait_id character varying(32) NOT NULL,
    casts bigint DEFAULT 0 NOT NULL
);


--
-- Name: player_baits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_baits (
    player_id uuid NOT NULL,
    bait_id character varying(32) NOT NULL,
    quantity integer DEFAULT 0 NOT NULL,
    auto_refill boolean DEFAULT false NOT NULL,
    auto_refill_quantity integer DEFAULT 100 NOT NULL
);


--
-- Name: player_biome_casts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_biome_casts (
    player_id uuid NOT NULL,
    biome_id character varying(16) NOT NULL,
    casts bigint DEFAULT 0 NOT NULL
);


--
-- Name: player_biomes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_biomes (
    player_id uuid NOT NULL,
    biome_id character varying(16) NOT NULL,
    is_unlocked boolean DEFAULT false NOT NULL,
    unlocked_at timestamp without time zone,
    mastery_xp bigint DEFAULT 0 NOT NULL,
    mastery_level integer DEFAULT 0 NOT NULL,
    xp_bonus_basis_points integer DEFAULT 0 NOT NULL,
    direct_gold_basis_points integer DEFAULT 0 NOT NULL
);


--
-- Name: player_buffs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_buffs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_id uuid NOT NULL,
    source character varying(32) DEFAULT 'player_shop'::character varying NOT NULL,
    buff_type character varying(16) NOT NULL,
    bonus_basis_points integer NOT NULL,
    starts_at timestamp without time zone DEFAULT now() NOT NULL,
    ends_at timestamp without time zone NOT NULL
);


--
-- Name: player_chests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_chests (
    player_id uuid NOT NULL,
    chest_id character varying(64) NOT NULL,
    quantity integer DEFAULT 0 NOT NULL,
    opened_count bigint DEFAULT 0 NOT NULL,
    arcane_chests_since_arcane_gear integer DEFAULT 0 NOT NULL,
    purchased_today integer DEFAULT 0 NOT NULL,
    last_purchase_date character varying(10)
);


--
-- Name: player_inventory_fish; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_inventory_fish (
    player_id uuid NOT NULL,
    fish_id character varying(64) NOT NULL,
    quantity bigint DEFAULT 0 NOT NULL,
    total_caught bigint DEFAULT 0 NOT NULL,
    first_caught_at timestamp without time zone,
    last_caught_at timestamp without time zone,
    is_locked boolean DEFAULT false NOT NULL
);


--
-- Name: player_inventory_fish_titan_values; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_inventory_fish_titan_values (
    player_id uuid NOT NULL,
    fish_id character varying(64) NOT NULL,
    titan_multiplier_units integer NOT NULL,
    quantity bigint DEFAULT 0 NOT NULL
);


--
-- Name: player_login_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_login_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_id uuid NOT NULL,
    ip character varying(64),
    user_agent character varying(255),
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: player_mastery_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_mastery_progress (
    player_id uuid NOT NULL,
    target_id character varying(64) NOT NULL,
    completed_level integer DEFAULT 0 NOT NULL,
    contributed_quantity bigint DEFAULT 0 NOT NULL
);


--
-- Name: player_notifications_read; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_notifications_read (
    player_id uuid NOT NULL,
    notification_id uuid NOT NULL,
    read_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: player_quests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_quests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_id uuid NOT NULL,
    period character varying(16) NOT NULL,
    period_key character varying(24) NOT NULL,
    slot integer NOT NULL,
    template_id character varying(64),
    category character varying(32) NOT NULL,
    objective_type character varying(64) NOT NULL,
    description character varying(255) NOT NULL,
    target bigint NOT NULL,
    progress bigint DEFAULT 0 NOT NULL,
    reward_relics integer DEFAULT 0 NOT NULL,
    reward_gold bigint DEFAULT 0 NOT NULL,
    status character varying(16) DEFAULT 'in_progress'::character varying NOT NULL,
    biome_id character varying(16),
    biome_name character varying(32),
    is_biome_unlocked boolean,
    weather_id character varying(32),
    weather_name character varying(32),
    bait_id character varying(32),
    bait_name character varying(32),
    rarity character varying(16),
    rarity_name character varying(16),
    settlement_mode character varying(16),
    completed_at timestamp without time zone,
    claimed_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: player_reincarnations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_reincarnations (
    player_id uuid NOT NULL,
    round integer DEFAULT 0 NOT NULL,
    strength_points integer DEFAULT 0 NOT NULL,
    intelligence_points integer DEFAULT 0 NOT NULL,
    luck_points integer DEFAULT 0 NOT NULL,
    endurance_points integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: player_rods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_rods (
    player_id uuid NOT NULL,
    rod_id character varying(64) NOT NULL,
    level integer DEFAULT 1 NOT NULL,
    is_owned boolean DEFAULT false NOT NULL,
    invested_gold bigint DEFAULT 0 NOT NULL,
    upgrade_count integer DEFAULT 0 NOT NULL
);


--
-- Name: player_stat_allocation_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_stat_allocation_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_id uuid NOT NULL,
    allocation jsonb NOT NULL,
    cost_gold bigint DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: player_stats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_stats (
    player_id uuid NOT NULL,
    online_casts bigint DEFAULT 0 NOT NULL,
    offline_casts bigint DEFAULT 0 NOT NULL,
    login_days integer DEFAULT 0 NOT NULL,
    last_login_date character varying(10),
    market_trades bigint DEFAULT 0 NOT NULL,
    personal_tournaments integer DEFAULT 0 NOT NULL,
    guild_tournaments integer DEFAULT 0 NOT NULL,
    mastery_levels_gained integer DEFAULT 0 NOT NULL,
    rod_levels_gained integer DEFAULT 0 NOT NULL,
    first_legendary_at timestamp without time zone,
    first_mythic_at timestamp without time zone,
    first_exotic_at timestamp without time zone,
    first_arcane_at timestamp without time zone,
    arcane_dry_casts_current integer DEFAULT 0 NOT NULL,
    arcane_max_dry_casts integer DEFAULT 0 NOT NULL
);


--
-- Name: player_talents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_talents (
    player_id uuid NOT NULL,
    talent_id character varying(64) NOT NULL,
    rank integer DEFAULT 0 NOT NULL
);


--
-- Name: player_tournament_medals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_tournament_medals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_id uuid NOT NULL,
    tournament_id uuid NOT NULL,
    medal_type character varying(32) NOT NULL,
    rank integer NOT NULL,
    awarded_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: player_trophies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_trophies (
    player_id uuid NOT NULL,
    trophy_id character varying(64) NOT NULL,
    earned_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: player_weather_casts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_weather_casts (
    player_id uuid NOT NULL,
    weather_id character varying(32) NOT NULL,
    casts bigint DEFAULT 0 NOT NULL
);


--
-- Name: player_weekly_medals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.player_weekly_medals (
    player_id uuid NOT NULL,
    medal_id character varying(64) NOT NULL,
    cycle_sequence integer NOT NULL,
    rank integer NOT NULL,
    earned_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: players; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.players (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    public_id integer NOT NULL,
    nickname character varying(24) NOT NULL,
    level integer DEFAULT 1 NOT NULL,
    experience bigint DEFAULT 0 NOT NULL,
    gold bigint DEFAULT 0 NOT NULL,
    relics bigint DEFAULT 0 NOT NULL,
    fragments bigint DEFAULT 0 NOT NULL,
    unspent_stat_points integer DEFAULT 0 NOT NULL,
    free_rod_reset_credits integer DEFAULT 1 NOT NULL,
    current_biome_id character varying(16) DEFAULT 'b_001'::character varying NOT NULL,
    equipped_rod_id character varying(64) DEFAULT 'novice_rod'::character varying NOT NULL,
    selected_bait_id character varying(32) DEFAULT 'bait_basic'::character varying NOT NULL,
    equipped_title_id character varying(64),
    avatar_id character varying(64) DEFAULT 'moonfall-scout'::character varying NOT NULL,
    name_style_mode character varying(16) DEFAULT 'default'::character varying NOT NULL,
    name_style_colors jsonb DEFAULT '[]'::jsonb,
    name_style_angle integer,
    equipped_fish_showcase_id character varying(64),
    showcase_fish_ids jsonb DEFAULT '[]'::jsonb,
    achievement_showcase_ids jsonb DEFAULT '[]'::jsonb,
    base_strength integer DEFAULT 0 NOT NULL,
    base_intelligence integer DEFAULT 0 NOT NULL,
    base_luck integer DEFAULT 0 NOT NULL,
    base_endurance integer DEFAULT 100 NOT NULL,
    gold_penalty_total bigint DEFAULT 0 NOT NULL,
    acknowledged_gold_penalty_total bigint DEFAULT 0 NOT NULL,
    market_access_status character varying(16) DEFAULT 'enabled'::character varying NOT NULL,
    total_casts bigint DEFAULT 0 NOT NULL,
    total_fish_caught bigint DEFAULT 0 NOT NULL,
    total_chests_opened bigint DEFAULT 0 NOT NULL,
    total_gear_upgrades bigint DEFAULT 0 NOT NULL,
    total_relic_drops integer DEFAULT 0 NOT NULL,
    total_relic_quantity bigint DEFAULT 0 NOT NULL,
    total_chests_dropped bigint DEFAULT 0 NOT NULL,
    total_gear_dropped bigint DEFAULT 0 NOT NULL,
    npc_fish_sold_quantity bigint DEFAULT 0 NOT NULL,
    npc_fish_sold_gold bigint DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: quest_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quest_templates (
    id character varying(64) NOT NULL,
    period character varying(16) NOT NULL,
    slot integer NOT NULL,
    category character varying(32) NOT NULL,
    objective_type character varying(64) NOT NULL,
    description_template character varying(255) NOT NULL,
    target bigint NOT NULL,
    reward_relics integer DEFAULT 0 NOT NULL,
    reward_gold bigint DEFAULT 0 NOT NULL,
    weight integer DEFAULT 10 NOT NULL,
    biome_id character varying(16),
    weather_id character varying(32),
    bait_tier character varying(16),
    rarity character varying(16),
    settlement_mode character varying(16),
    fish_id character varying(64)
);


--
-- Name: rods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rods (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    description character varying(255) NOT NULL,
    required_level integer NOT NULL,
    purchase_cost bigint NOT NULL,
    base_upgrade_cost bigint DEFAULT 0 NOT NULL,
    upgrade_cost_growth real DEFAULT 1 NOT NULL,
    max_level integer NOT NULL,
    stat_per_level jsonb DEFAULT '{}'::jsonb NOT NULL,
    special_effect jsonb DEFAULT 'null'::jsonb,
    order_index integer DEFAULT 0 NOT NULL
);


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    expires_at timestamp without time zone NOT NULL
);


--
-- Name: shop_buffs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shop_buffs (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    description character varying(128) NOT NULL,
    shop character varying(16) NOT NULL,
    currency character varying(16) NOT NULL,
    product_type character varying(16) NOT NULL,
    price bigint NOT NULL,
    buff_category character varying(16) NOT NULL,
    bonus_basis_points integer NOT NULL,
    duration_seconds integer NOT NULL,
    is_global boolean DEFAULT false NOT NULL,
    order_index integer DEFAULT 0 NOT NULL
);


--
-- Name: sponsorship_credits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sponsorship_credits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_id uuid NOT NULL,
    points integer DEFAULT 0 NOT NULL,
    source character varying(64) DEFAULT 'manual'::character varying NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: talents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.talents (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    description character varying(255) NOT NULL,
    effect_kind character varying(64) NOT NULL,
    effect_per_rank jsonb NOT NULL,
    max_rank integer DEFAULT 10 NOT NULL,
    prerequisite_talent_id character varying(64),
    prerequisite_rank integer,
    order_index integer DEFAULT 0 NOT NULL
);


--
-- Name: titles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.titles (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    description character varying(255) NOT NULL,
    image_path character varying(255) DEFAULT ''::character varying NOT NULL,
    text_color character varying(16),
    background_color character varying(16),
    border_color character varying(16),
    border_effect character varying(32),
    is_internal boolean DEFAULT false NOT NULL,
    order_index integer DEFAULT 0 NOT NULL
);


--
-- Name: tournament_catch_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tournament_catch_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tournament_id uuid NOT NULL,
    player_id uuid NOT NULL,
    guild_id uuid,
    fish_id character varying(64) NOT NULL,
    points integer NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    caught_at timestamp without time zone DEFAULT now() NOT NULL,
    group_id character varying(32)
);


--
-- Name: tournament_registrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tournament_registrations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tournament_id uuid NOT NULL,
    player_id uuid NOT NULL,
    guild_id uuid,
    group_id character varying(16),
    score bigint DEFAULT 0 NOT NULL,
    rank integer,
    registered_at timestamp without time zone DEFAULT now() NOT NULL,
    bonus_score integer DEFAULT 0 NOT NULL,
    gold_reward bigint DEFAULT 0 NOT NULL,
    relic_reward integer DEFAULT 0 NOT NULL,
    treasury_gold_reward bigint DEFAULT 0 NOT NULL,
    trophy_type character varying(32),
    reward_details jsonb
);


--
-- Name: tournament_trophies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tournament_trophies (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    all_stat_bonus integer DEFAULT 0 NOT NULL,
    image_path character varying(255) DEFAULT ''::character varying NOT NULL
);


--
-- Name: tournaments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tournaments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type character varying(16) NOT NULL,
    sequence integer NOT NULL,
    status character varying(16) DEFAULT 'scheduled'::character varying NOT NULL,
    biome_id character varying(16) NOT NULL,
    start_at timestamp without time zone NOT NULL,
    end_at timestamp without time zone NOT NULL,
    minimum_guilds integer DEFAULT 1 NOT NULL,
    registered_guild_count integer DEFAULT 0 NOT NULL,
    targets jsonb NOT NULL,
    group_configs jsonb
);


--
-- Name: trophy_fish_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trophy_fish_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind character varying(24) NOT NULL,
    player_id uuid NOT NULL,
    player_nickname character varying(64) NOT NULL,
    fish_id character varying(64) NOT NULL,
    fish_name character varying(64) NOT NULL,
    biome_id character varying(16) NOT NULL,
    biome_name character varying(64) NOT NULL,
    rarity character varying(16) NOT NULL,
    weight_grams integer NOT NULL,
    prev_weight_grams integer,
    tier character varying(24) NOT NULL,
    reward_summary text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: trophy_fish_player_bests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trophy_fish_player_bests (
    player_id uuid NOT NULL,
    fish_id character varying(64) NOT NULL,
    biome_id character varying(16) NOT NULL,
    weight_grams integer NOT NULL,
    tier character varying(24) NOT NULL,
    trophy_count integer DEFAULT 0 NOT NULL,
    caught_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: trophy_fish_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trophy_fish_records (
    fish_id character varying(64) NOT NULL,
    biome_id character varying(16) NOT NULL,
    rarity character varying(16) NOT NULL,
    weight_grams integer NOT NULL,
    tier character varying(24) NOT NULL,
    player_id uuid NOT NULL,
    player_nickname character varying(64) NOT NULL,
    caught_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: trophy_weekly_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trophy_weekly_entries (
    week_key character varying(16) NOT NULL,
    player_id uuid NOT NULL,
    player_nickname character varying(64) NOT NULL,
    fish_id character varying(64) NOT NULL,
    weight_grams integer NOT NULL,
    tier character varying(24) NOT NULL,
    caught_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: weather; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.weather (
    id character varying(32) NOT NULL,
    name character varying(32) NOT NULL,
    effect character varying(128) NOT NULL,
    refresh_weight integer DEFAULT 1 NOT NULL,
    xp_multiplier real DEFAULT 1 NOT NULL,
    quantity_bonus integer DEFAULT 0 NOT NULL,
    gear_category_multiplier real DEFAULT 1 NOT NULL,
    relic_category_multiplier real DEFAULT 1 NOT NULL,
    rarity_multipliers jsonb DEFAULT '{}'::jsonb,
    direct_gold_range_bonus jsonb DEFAULT 'null'::jsonb,
    excluded_biome_ids jsonb DEFAULT '[]'::jsonb,
    rarity_display_percentages jsonb DEFAULT '{}'::jsonb,
    order_index integer DEFAULT 0 NOT NULL
);


--
-- Name: weekly_tournament_catch_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.weekly_tournament_catch_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cycle_sequence integer NOT NULL,
    group_public_id integer NOT NULL,
    player_id uuid NOT NULL,
    fish_id character varying(64) NOT NULL,
    points integer NOT NULL,
    caught_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: weekly_tournament_groups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.weekly_tournament_groups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cycle_sequence integer NOT NULL,
    group_public_id integer NOT NULL,
    player_id uuid NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: weekly_tournament_medals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.weekly_tournament_medals (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    all_stat_bonus integer DEFAULT 0 NOT NULL,
    image_path character varying(255) DEFAULT ''::character varying NOT NULL,
    order_index integer DEFAULT 0 NOT NULL
);


--
-- Name: weekly_tournament_player_scores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.weekly_tournament_player_scores (
    cycle_sequence integer NOT NULL,
    group_public_id integer NOT NULL,
    player_id uuid NOT NULL,
    score bigint DEFAULT 0 NOT NULL,
    fish_hit_count integer DEFAULT 0 NOT NULL,
    legendary_hit_count integer DEFAULT 0 NOT NULL,
    mythic_hit_count integer DEFAULT 0 NOT NULL,
    exotic_hit_count integer DEFAULT 0 NOT NULL,
    arcane_hit_count integer DEFAULT 0 NOT NULL,
    reached_score_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: world_boss_damage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.world_boss_damage (
    boss_id character varying(64) NOT NULL,
    player_id uuid NOT NULL,
    damage bigint DEFAULT 0 NOT NULL,
    attacks integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: world_bosses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.world_bosses (
    id character varying(64) NOT NULL,
    name character varying(64) NOT NULL,
    description character varying(255) NOT NULL,
    biome_id character varying(16) NOT NULL,
    max_hp bigint NOT NULL,
    current_hp bigint NOT NULL,
    starts_at timestamp without time zone NOT NULL,
    ends_at timestamp without time zone NOT NULL,
    status character varying(16) DEFAULT 'scheduled'::character varying NOT NULL,
    reward_relics integer DEFAULT 0 NOT NULL,
    reward_fragments integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: __drizzle_migrations id; Type: DEFAULT; Schema: drizzle; Owner: -
--

ALTER TABLE ONLY drizzle.__drizzle_migrations ALTER COLUMN id SET DEFAULT nextval('drizzle.__drizzle_migrations_id_seq'::regclass);


--
-- Name: __drizzle_migrations __drizzle_migrations_pkey; Type: CONSTRAINT; Schema: drizzle; Owner: -
--

ALTER TABLE ONLY drizzle.__drizzle_migrations
    ADD CONSTRAINT __drizzle_migrations_pkey PRIMARY KEY (id);


--
-- Name: accounts accounts_email_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_email_unique UNIQUE (email);


--
-- Name: accounts accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);


--
-- Name: achievement_definitions achievement_definitions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.achievement_definitions
    ADD CONSTRAINT achievement_definitions_pkey PRIMARY KEY (id);


--
-- Name: admin_audit_logs admin_audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_audit_logs
    ADD CONSTRAINT admin_audit_logs_pkey PRIMARY KEY (id);


--
-- Name: announcements announcements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_pkey PRIMARY KEY (id);


--
-- Name: arcane_sacrifice_contributions arcane_sacrifice_contributions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.arcane_sacrifice_contributions
    ADD CONSTRAINT arcane_sacrifice_contributions_pkey PRIMARY KEY (id);


--
-- Name: arcane_sacrifice_rounds arcane_sacrifice_rounds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.arcane_sacrifice_rounds
    ADD CONSTRAINT arcane_sacrifice_rounds_pkey PRIMARY KEY (id);


--
-- Name: avatars avatars_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatars
    ADD CONSTRAINT avatars_pkey PRIMARY KEY (id);


--
-- Name: baits baits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.baits
    ADD CONSTRAINT baits_pkey PRIMARY KEY (id);


--
-- Name: banned_players banned_players_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.banned_players
    ADD CONSTRAINT banned_players_pkey PRIMARY KEY (player_id);


--
-- Name: barter_items barter_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barter_items
    ADD CONSTRAINT barter_items_pkey PRIMARY KEY (id);


--
-- Name: barter_offers barter_offers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barter_offers
    ADD CONSTRAINT barter_offers_pkey PRIMARY KEY (id);


--
-- Name: barter_trades barter_trades_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barter_trades
    ADD CONSTRAINT barter_trades_pkey PRIMARY KEY (id);


--
-- Name: biomes biomes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biomes
    ADD CONSTRAINT biomes_pkey PRIMARY KEY (id);


--
-- Name: boat_definitions boat_definitions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.boat_definitions
    ADD CONSTRAINT boat_definitions_pkey PRIMARY KEY (id);


--
-- Name: cdk_codes cdk_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cdk_codes
    ADD CONSTRAINT cdk_codes_pkey PRIMARY KEY (code);


--
-- Name: cdk_redemptions cdk_redemptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cdk_redemptions
    ADD CONSTRAINT cdk_redemptions_pkey PRIMARY KEY (id);


--
-- Name: chests chests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chests
    ADD CONSTRAINT chests_pkey PRIMARY KEY (id);


--
-- Name: content_meta content_meta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.content_meta
    ADD CONSTRAINT content_meta_pkey PRIMARY KEY (id);


--
-- Name: convenience_entitlements convenience_entitlements_player_id_product_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.convenience_entitlements
    ADD CONSTRAINT convenience_entitlements_player_id_product_id_pk PRIMARY KEY (player_id, product_id);


--
-- Name: convenience_purchases convenience_purchases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.convenience_purchases
    ADD CONSTRAINT convenience_purchases_pkey PRIMARY KEY (id);


--
-- Name: daily_check_ins daily_check_ins_player_id_date_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_check_ins
    ADD CONSTRAINT daily_check_ins_player_id_date_pk PRIMARY KEY (player_id, date);


--
-- Name: daily_harvest daily_harvest_player_id_date_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_harvest
    ADD CONSTRAINT daily_harvest_player_id_date_pk PRIMARY KEY (player_id, date);


--
-- Name: exchange_logs exchange_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_logs
    ADD CONSTRAINT exchange_logs_pkey PRIMARY KEY (id);


--
-- Name: fish fish_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fish
    ADD CONSTRAINT fish_pkey PRIMARY KEY (id);


--
-- Name: fishing_runs fishing_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fishing_runs
    ADD CONSTRAINT fishing_runs_pkey PRIMARY KEY (id);


--
-- Name: gear_items gear_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gear_items
    ADD CONSTRAINT gear_items_pkey PRIMARY KEY (id);


--
-- Name: gear_templates gear_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gear_templates
    ADD CONSTRAINT gear_templates_pkey PRIMARY KEY (id);


--
-- Name: global_buffs global_buffs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.global_buffs
    ADD CONSTRAINT global_buffs_pkey PRIMARY KEY (id);


--
-- Name: global_notifications global_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.global_notifications
    ADD CONSTRAINT global_notifications_pkey PRIMARY KEY (id);


--
-- Name: global_settings global_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.global_settings
    ADD CONSTRAINT global_settings_pkey PRIMARY KEY (key);


--
-- Name: guild_activities guild_activities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_activities
    ADD CONSTRAINT guild_activities_pkey PRIMARY KEY (id);


--
-- Name: guild_applications guild_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_applications
    ADD CONSTRAINT guild_applications_pkey PRIMARY KEY (id);


--
-- Name: guild_boosts guild_boosts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_boosts
    ADD CONSTRAINT guild_boosts_pkey PRIMARY KEY (id);


--
-- Name: guild_members guild_members_guild_id_player_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_members
    ADD CONSTRAINT guild_members_guild_id_player_id_pk PRIMARY KEY (guild_id, player_id);


--
-- Name: guild_name_style_logs guild_name_style_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_name_style_logs
    ADD CONSTRAINT guild_name_style_logs_pkey PRIMARY KEY (id);


--
-- Name: guild_totems guild_totems_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_totems
    ADD CONSTRAINT guild_totems_pkey PRIMARY KEY (id);


--
-- Name: guild_trophies guild_trophies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_trophies
    ADD CONSTRAINT guild_trophies_pkey PRIMARY KEY (id);


--
-- Name: guilds guilds_name_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guilds
    ADD CONSTRAINT guilds_name_unique UNIQUE (name);


--
-- Name: guilds guilds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guilds
    ADD CONSTRAINT guilds_pkey PRIMARY KEY (id);


--
-- Name: guilds guilds_tag_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guilds
    ADD CONSTRAINT guilds_tag_unique UNIQUE (tag);


--
-- Name: leaderboard_snapshots leaderboard_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leaderboard_snapshots
    ADD CONSTRAINT leaderboard_snapshots_pkey PRIMARY KEY (id);


--
-- Name: lighthouse_artifacts lighthouse_artifacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lighthouse_artifacts
    ADD CONSTRAINT lighthouse_artifacts_pkey PRIMARY KEY (id);


--
-- Name: lighthouse_lottery_draws lighthouse_lottery_draws_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lighthouse_lottery_draws
    ADD CONSTRAINT lighthouse_lottery_draws_pkey PRIMARY KEY (id);


--
-- Name: market_orders market_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_orders
    ADD CONSTRAINT market_orders_pkey PRIMARY KEY (id);


--
-- Name: market_trades market_trades_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_trades
    ADD CONSTRAINT market_trades_pkey PRIMARY KEY (id);


--
-- Name: mastery_targets mastery_targets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mastery_targets
    ADD CONSTRAINT mastery_targets_pkey PRIMARY KEY (id);


--
-- Name: party_boat_crowdfunding party_boat_crowdfunding_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_crowdfunding
    ADD CONSTRAINT party_boat_crowdfunding_pkey PRIMARY KEY (id);


--
-- Name: party_boat_invitations party_boat_invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_invitations
    ADD CONSTRAINT party_boat_invitations_pkey PRIMARY KEY (id);


--
-- Name: party_boat_members party_boat_members_boat_id_player_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_members
    ADD CONSTRAINT party_boat_members_boat_id_player_id_pk PRIMARY KEY (boat_id, player_id);


--
-- Name: party_boat_treasury_logs party_boat_treasury_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_treasury_logs
    ADD CONSTRAINT party_boat_treasury_logs_pkey PRIMARY KEY (id);


--
-- Name: party_boats party_boats_join_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boats
    ADD CONSTRAINT party_boats_join_code_unique UNIQUE (join_code);


--
-- Name: party_boats party_boats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boats
    ADD CONSTRAINT party_boats_pkey PRIMARY KEY (id);


--
-- Name: player_achievements player_achievements_player_id_achievement_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_achievements
    ADD CONSTRAINT player_achievements_player_id_achievement_id_pk PRIMARY KEY (player_id, achievement_id);


--
-- Name: player_artifacts player_artifacts_player_id_artifact_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_artifacts
    ADD CONSTRAINT player_artifacts_player_id_artifact_id_pk PRIMARY KEY (player_id, artifact_id);


--
-- Name: player_avatars player_avatars_player_id_avatar_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_avatars
    ADD CONSTRAINT player_avatars_player_id_avatar_id_pk PRIMARY KEY (player_id, avatar_id);


--
-- Name: player_bait_casts player_bait_casts_player_id_bait_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_bait_casts
    ADD CONSTRAINT player_bait_casts_player_id_bait_id_pk PRIMARY KEY (player_id, bait_id);


--
-- Name: player_baits player_baits_player_id_bait_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_baits
    ADD CONSTRAINT player_baits_player_id_bait_id_pk PRIMARY KEY (player_id, bait_id);


--
-- Name: player_biome_casts player_biome_casts_player_id_biome_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_biome_casts
    ADD CONSTRAINT player_biome_casts_player_id_biome_id_pk PRIMARY KEY (player_id, biome_id);


--
-- Name: player_biomes player_biomes_player_id_biome_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_biomes
    ADD CONSTRAINT player_biomes_player_id_biome_id_pk PRIMARY KEY (player_id, biome_id);


--
-- Name: player_buffs player_buffs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_buffs
    ADD CONSTRAINT player_buffs_pkey PRIMARY KEY (id);


--
-- Name: player_chests player_chests_player_id_chest_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_chests
    ADD CONSTRAINT player_chests_player_id_chest_id_pk PRIMARY KEY (player_id, chest_id);


--
-- Name: player_inventory_fish player_inventory_fish_player_id_fish_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_inventory_fish
    ADD CONSTRAINT player_inventory_fish_player_id_fish_id_pk PRIMARY KEY (player_id, fish_id);


--
-- Name: player_inventory_fish_titan_values player_inventory_fish_titan_values_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_inventory_fish_titan_values
    ADD CONSTRAINT player_inventory_fish_titan_values_pkey PRIMARY KEY (player_id, fish_id, titan_multiplier_units);


--
-- Name: player_login_logs player_login_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_login_logs
    ADD CONSTRAINT player_login_logs_pkey PRIMARY KEY (id);


--
-- Name: player_mastery_progress player_mastery_progress_player_id_target_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_mastery_progress
    ADD CONSTRAINT player_mastery_progress_player_id_target_id_pk PRIMARY KEY (player_id, target_id);


--
-- Name: player_notifications_read player_notifications_read_player_id_notification_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_notifications_read
    ADD CONSTRAINT player_notifications_read_player_id_notification_id_pk PRIMARY KEY (player_id, notification_id);


--
-- Name: player_quests player_quests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_quests
    ADD CONSTRAINT player_quests_pkey PRIMARY KEY (id);


--
-- Name: player_reincarnations player_reincarnations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_reincarnations
    ADD CONSTRAINT player_reincarnations_pkey PRIMARY KEY (player_id);


--
-- Name: player_rods player_rods_player_id_rod_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_rods
    ADD CONSTRAINT player_rods_player_id_rod_id_pk PRIMARY KEY (player_id, rod_id);


--
-- Name: player_stat_allocation_logs player_stat_allocation_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_stat_allocation_logs
    ADD CONSTRAINT player_stat_allocation_logs_pkey PRIMARY KEY (id);


--
-- Name: player_stats player_stats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_stats
    ADD CONSTRAINT player_stats_pkey PRIMARY KEY (player_id);


--
-- Name: player_talents player_talents_player_id_talent_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_talents
    ADD CONSTRAINT player_talents_player_id_talent_id_pk PRIMARY KEY (player_id, talent_id);


--
-- Name: player_tournament_medals player_tournament_medals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_tournament_medals
    ADD CONSTRAINT player_tournament_medals_pkey PRIMARY KEY (id);


--
-- Name: player_trophies player_trophies_player_id_trophy_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_trophies
    ADD CONSTRAINT player_trophies_player_id_trophy_id_pk PRIMARY KEY (player_id, trophy_id);


--
-- Name: player_weather_casts player_weather_casts_player_id_weather_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_weather_casts
    ADD CONSTRAINT player_weather_casts_player_id_weather_id_pk PRIMARY KEY (player_id, weather_id);


--
-- Name: player_weekly_medals player_weekly_medals_player_id_medal_id_cycle_sequence_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_weekly_medals
    ADD CONSTRAINT player_weekly_medals_player_id_medal_id_cycle_sequence_pk PRIMARY KEY (player_id, medal_id, cycle_sequence);


--
-- Name: players players_account_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.players
    ADD CONSTRAINT players_account_id_unique UNIQUE (account_id);


--
-- Name: players players_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.players
    ADD CONSTRAINT players_pkey PRIMARY KEY (id);


--
-- Name: players players_public_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.players
    ADD CONSTRAINT players_public_id_unique UNIQUE (public_id);


--
-- Name: quest_templates quest_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quest_templates
    ADD CONSTRAINT quest_templates_pkey PRIMARY KEY (id);


--
-- Name: rods rods_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rods
    ADD CONSTRAINT rods_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: shop_buffs shop_buffs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shop_buffs
    ADD CONSTRAINT shop_buffs_pkey PRIMARY KEY (id);


--
-- Name: sponsorship_credits sponsorship_credits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sponsorship_credits
    ADD CONSTRAINT sponsorship_credits_pkey PRIMARY KEY (id);


--
-- Name: talents talents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.talents
    ADD CONSTRAINT talents_pkey PRIMARY KEY (id);


--
-- Name: titles titles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.titles
    ADD CONSTRAINT titles_pkey PRIMARY KEY (id);


--
-- Name: tournament_catch_events tournament_catch_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tournament_catch_events
    ADD CONSTRAINT tournament_catch_events_pkey PRIMARY KEY (id);


--
-- Name: tournament_registrations tournament_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tournament_registrations
    ADD CONSTRAINT tournament_registrations_pkey PRIMARY KEY (id);


--
-- Name: tournament_trophies tournament_trophies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tournament_trophies
    ADD CONSTRAINT tournament_trophies_pkey PRIMARY KEY (id);


--
-- Name: tournaments tournaments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tournaments
    ADD CONSTRAINT tournaments_pkey PRIMARY KEY (id);


--
-- Name: trophy_fish_events trophy_fish_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trophy_fish_events
    ADD CONSTRAINT trophy_fish_events_pkey PRIMARY KEY (id);


--
-- Name: trophy_fish_player_bests trophy_fish_player_bests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trophy_fish_player_bests
    ADD CONSTRAINT trophy_fish_player_bests_pkey PRIMARY KEY (player_id, fish_id);


--
-- Name: trophy_fish_records trophy_fish_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trophy_fish_records
    ADD CONSTRAINT trophy_fish_records_pkey PRIMARY KEY (fish_id);


--
-- Name: trophy_weekly_entries trophy_weekly_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trophy_weekly_entries
    ADD CONSTRAINT trophy_weekly_entries_pkey PRIMARY KEY (week_key, player_id);


--
-- Name: weather weather_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weather
    ADD CONSTRAINT weather_pkey PRIMARY KEY (id);


--
-- Name: weekly_tournament_catch_events weekly_tournament_catch_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_tournament_catch_events
    ADD CONSTRAINT weekly_tournament_catch_events_pkey PRIMARY KEY (id);


--
-- Name: weekly_tournament_groups weekly_tournament_groups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_tournament_groups
    ADD CONSTRAINT weekly_tournament_groups_pkey PRIMARY KEY (id);


--
-- Name: weekly_tournament_medals weekly_tournament_medals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_tournament_medals
    ADD CONSTRAINT weekly_tournament_medals_pkey PRIMARY KEY (id);


--
-- Name: weekly_tournament_player_scores weekly_tournament_player_scores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_tournament_player_scores
    ADD CONSTRAINT weekly_tournament_player_scores_pkey PRIMARY KEY (cycle_sequence, group_public_id, player_id);


--
-- Name: world_boss_damage world_boss_damage_boss_id_player_id_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.world_boss_damage
    ADD CONSTRAINT world_boss_damage_boss_id_player_id_pk PRIMARY KEY (boss_id, player_id);


--
-- Name: world_bosses world_bosses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.world_bosses
    ADD CONSTRAINT world_bosses_pkey PRIMARY KEY (id);


--
-- Name: admin_audit_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX admin_audit_time_idx ON public.admin_audit_logs USING btree (created_at);


--
-- Name: barter_items_offer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX barter_items_offer_idx ON public.barter_items USING btree (barter_offer_id);


--
-- Name: barter_offers_owner_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX barter_offers_owner_status_idx ON public.barter_offers USING btree (owner_id, status);


--
-- Name: cdk_redemptions_code_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX cdk_redemptions_code_player_idx ON public.cdk_redemptions USING btree (code, player_id);


--
-- Name: exchange_logs_player_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX exchange_logs_player_date ON public.exchange_logs USING btree (player_id, date);


--
-- Name: fishing_runs_one_running_per_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX fishing_runs_one_running_per_player_idx ON public.fishing_runs USING btree (player_id) WHERE ((status)::text = 'running'::text);


--
-- Name: fishing_runs_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fishing_runs_player_idx ON public.fishing_runs USING btree (player_id);


--
-- Name: fishing_runs_player_last_sync_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fishing_runs_player_last_sync_idx ON public.fishing_runs USING btree (player_id, last_sync_at DESC);


--
-- Name: gear_items_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX gear_items_owner_idx ON public.gear_items USING btree (owner_id);


--
-- Name: global_notifications_ends_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX global_notifications_ends_idx ON public.global_notifications USING btree (ends_at);


--
-- Name: guild_activities_guild_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guild_activities_guild_idx ON public.guild_activities USING btree (guild_id);


--
-- Name: guild_boosts_guild_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guild_boosts_guild_idx ON public.guild_boosts USING btree (guild_id);


--
-- Name: guild_members_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guild_members_player_idx ON public.guild_members USING btree (player_id);


--
-- Name: guild_totems_guild_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guild_totems_guild_idx ON public.guild_totems USING btree (guild_id);


--
-- Name: guild_trophies_guild_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX guild_trophies_guild_idx ON public.guild_trophies USING btree (guild_id);


--
-- Name: idx_party_boat_treasury_logs_boat_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_party_boat_treasury_logs_boat_created ON public.party_boat_treasury_logs USING btree (boat_id, created_at DESC);


--
-- Name: idx_player_inventory_fish_titan_values_player_fish; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_player_inventory_fish_titan_values_player_fish ON public.player_inventory_fish_titan_values USING btree (player_id, fish_id);


--
-- Name: idx_trophy_fish_events_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trophy_fish_events_created ON public.trophy_fish_events USING btree (created_at DESC);


--
-- Name: idx_trophy_fish_events_player_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trophy_fish_events_player_created ON public.trophy_fish_events USING btree (player_id, created_at DESC);


--
-- Name: idx_trophy_fish_records_biome; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trophy_fish_records_biome ON public.trophy_fish_records USING btree (biome_id, weight_grams DESC);


--
-- Name: idx_trophy_fish_records_player; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trophy_fish_records_player ON public.trophy_fish_records USING btree (player_id);


--
-- Name: idx_trophy_weekly_entries_rank; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_trophy_weekly_entries_rank ON public.trophy_weekly_entries USING btree (week_key, weight_grams DESC, caught_at);


--
-- Name: lb_cat_date; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX lb_cat_date ON public.leaderboard_snapshots USING btree (category, date);


--
-- Name: lighthouse_draws_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lighthouse_draws_player_idx ON public.lighthouse_lottery_draws USING btree (player_id, created_at);


--
-- Name: market_orders_asset_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX market_orders_asset_idx ON public.market_orders USING btree (asset_type, status);


--
-- Name: market_orders_fish_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX market_orders_fish_idx ON public.market_orders USING btree (fish_id);


--
-- Name: market_orders_owner_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX market_orders_owner_status_idx ON public.market_orders USING btree (owner_id, status);


--
-- Name: market_trades_asset_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX market_trades_asset_idx ON public.market_trades USING btree (asset_type, fish_id);


--
-- Name: party_boat_members_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX party_boat_members_player_idx ON public.party_boat_members USING btree (player_id);


--
-- Name: player_buffs_player_ends_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX player_buffs_player_ends_idx ON public.player_buffs USING btree (player_id, ends_at);


--
-- Name: player_buffs_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX player_buffs_player_idx ON public.player_buffs USING btree (player_id);


--
-- Name: player_login_logs_player_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX player_login_logs_player_created_idx ON public.player_login_logs USING btree (player_id, created_at DESC);


--
-- Name: player_quest_period_slot; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX player_quest_period_slot ON public.player_quests USING btree (player_id, period, period_key, slot);


--
-- Name: player_tournament_medals_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX player_tournament_medals_player_idx ON public.player_tournament_medals USING btree (player_id);


--
-- Name: player_tournament_medals_player_tournament_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX player_tournament_medals_player_tournament_idx ON public.player_tournament_medals USING btree (player_id, tournament_id);


--
-- Name: quest_tpl_period_slot; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX quest_tpl_period_slot ON public.quest_templates USING btree (period, slot);


--
-- Name: sacrifice_contrib_player_idemp_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX sacrifice_contrib_player_idemp_idx ON public.arcane_sacrifice_contributions USING btree (player_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);


--
-- Name: sacrifice_contrib_round_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sacrifice_contrib_round_idx ON public.arcane_sacrifice_contributions USING btree (round_id, player_id);


--
-- Name: sessions_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sessions_account_idx ON public.sessions USING btree (account_id);


--
-- Name: sessions_expires_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sessions_expires_idx ON public.sessions USING btree (expires_at);


--
-- Name: tournament_catch_group_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tournament_catch_group_player_idx ON public.tournament_catch_events USING btree (tournament_id, group_id, player_id);


--
-- Name: tournament_catch_guild_group_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tournament_catch_guild_group_idx ON public.tournament_catch_events USING btree (tournament_id, guild_id, group_id, player_id);


--
-- Name: tournament_catch_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tournament_catch_idx ON public.tournament_catch_events USING btree (tournament_id, player_id);


--
-- Name: tournament_registrations_tid_gid_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tournament_registrations_tid_gid_idx ON public.tournament_registrations USING btree (tournament_id, guild_id);


--
-- Name: tournament_registrations_tid_pid_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tournament_registrations_tid_pid_idx ON public.tournament_registrations USING btree (tournament_id, player_id);


--
-- Name: weekly_tournament_catch_events_cycle_group_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX weekly_tournament_catch_events_cycle_group_idx ON public.weekly_tournament_catch_events USING btree (cycle_sequence, group_public_id);


--
-- Name: weekly_tournament_catch_events_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX weekly_tournament_catch_events_player_idx ON public.weekly_tournament_catch_events USING btree (player_id);


--
-- Name: weekly_tournament_groups_cycle_group_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX weekly_tournament_groups_cycle_group_idx ON public.weekly_tournament_groups USING btree (cycle_sequence, group_public_id);


--
-- Name: weekly_tournament_groups_cycle_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX weekly_tournament_groups_cycle_player_idx ON public.weekly_tournament_groups USING btree (cycle_sequence, player_id);


--
-- Name: weekly_tournament_player_scores_player_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX weekly_tournament_player_scores_player_idx ON public.weekly_tournament_player_scores USING btree (player_id);


--
-- Name: arcane_sacrifice_contributions arcane_sacrifice_contributions_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.arcane_sacrifice_contributions
    ADD CONSTRAINT arcane_sacrifice_contributions_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: arcane_sacrifice_contributions arcane_sacrifice_contributions_round_id_arcane_sacrifice_rounds; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.arcane_sacrifice_contributions
    ADD CONSTRAINT arcane_sacrifice_contributions_round_id_arcane_sacrifice_rounds FOREIGN KEY (round_id) REFERENCES public.arcane_sacrifice_rounds(id) ON DELETE CASCADE;


--
-- Name: banned_players banned_players_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.banned_players
    ADD CONSTRAINT banned_players_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: barter_items barter_items_barter_offer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barter_items
    ADD CONSTRAINT barter_items_barter_offer_id_fkey FOREIGN KEY (barter_offer_id) REFERENCES public.barter_offers(id) ON DELETE CASCADE;


--
-- Name: barter_items barter_items_fish_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barter_items
    ADD CONSTRAINT barter_items_fish_id_fkey FOREIGN KEY (fish_id) REFERENCES public.fish(id);


--
-- Name: barter_offers barter_offers_owner_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barter_offers
    ADD CONSTRAINT barter_offers_owner_id_players_id_fk FOREIGN KEY (owner_id) REFERENCES public.players(id);


--
-- Name: barter_trades barter_trades_giver_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barter_trades
    ADD CONSTRAINT barter_trades_giver_id_players_id_fk FOREIGN KEY (giver_id) REFERENCES public.players(id);


--
-- Name: barter_trades barter_trades_offer_id_barter_offers_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barter_trades
    ADD CONSTRAINT barter_trades_offer_id_barter_offers_id_fk FOREIGN KEY (offer_id) REFERENCES public.barter_offers(id);


--
-- Name: barter_trades barter_trades_receiver_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barter_trades
    ADD CONSTRAINT barter_trades_receiver_id_players_id_fk FOREIGN KEY (receiver_id) REFERENCES public.players(id);


--
-- Name: cdk_redemptions cdk_redemptions_code_cdk_codes_code_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cdk_redemptions
    ADD CONSTRAINT cdk_redemptions_code_cdk_codes_code_fk FOREIGN KEY (code) REFERENCES public.cdk_codes(code);


--
-- Name: cdk_redemptions cdk_redemptions_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cdk_redemptions
    ADD CONSTRAINT cdk_redemptions_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: convenience_entitlements convenience_entitlements_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.convenience_entitlements
    ADD CONSTRAINT convenience_entitlements_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: convenience_purchases convenience_purchases_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.convenience_purchases
    ADD CONSTRAINT convenience_purchases_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: daily_check_ins daily_check_ins_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_check_ins
    ADD CONSTRAINT daily_check_ins_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: daily_harvest daily_harvest_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_harvest
    ADD CONSTRAINT daily_harvest_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: exchange_logs exchange_logs_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exchange_logs
    ADD CONSTRAINT exchange_logs_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: fish fish_biome_id_biomes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fish
    ADD CONSTRAINT fish_biome_id_biomes_id_fk FOREIGN KEY (biome_id) REFERENCES public.biomes(id);


--
-- Name: fishing_runs fishing_runs_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fishing_runs
    ADD CONSTRAINT fishing_runs_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: gear_items gear_items_owner_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gear_items
    ADD CONSTRAINT gear_items_owner_id_players_id_fk FOREIGN KEY (owner_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: gear_items gear_items_template_id_gear_templates_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gear_items
    ADD CONSTRAINT gear_items_template_id_gear_templates_id_fk FOREIGN KEY (template_id) REFERENCES public.gear_templates(id);


--
-- Name: global_buffs global_buffs_purchaser_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.global_buffs
    ADD CONSTRAINT global_buffs_purchaser_id_players_id_fk FOREIGN KEY (purchaser_id) REFERENCES public.players(id);


--
-- Name: global_notifications global_notifications_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.global_notifications
    ADD CONSTRAINT global_notifications_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: guild_activities guild_activities_guild_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_activities
    ADD CONSTRAINT guild_activities_guild_id_fkey FOREIGN KEY (guild_id) REFERENCES public.guilds(id) ON DELETE CASCADE;


--
-- Name: guild_applications guild_applications_guild_id_guilds_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_applications
    ADD CONSTRAINT guild_applications_guild_id_guilds_id_fk FOREIGN KEY (guild_id) REFERENCES public.guilds(id) ON DELETE CASCADE;


--
-- Name: guild_applications guild_applications_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_applications
    ADD CONSTRAINT guild_applications_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: guild_boosts guild_boosts_guild_id_guilds_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_boosts
    ADD CONSTRAINT guild_boosts_guild_id_guilds_id_fk FOREIGN KEY (guild_id) REFERENCES public.guilds(id) ON DELETE CASCADE;


--
-- Name: guild_members guild_members_guild_id_guilds_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_members
    ADD CONSTRAINT guild_members_guild_id_guilds_id_fk FOREIGN KEY (guild_id) REFERENCES public.guilds(id) ON DELETE CASCADE;


--
-- Name: guild_members guild_members_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_members
    ADD CONSTRAINT guild_members_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: guild_name_style_logs guild_name_style_logs_guild_id_guilds_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_name_style_logs
    ADD CONSTRAINT guild_name_style_logs_guild_id_guilds_id_fk FOREIGN KEY (guild_id) REFERENCES public.guilds(id);


--
-- Name: guild_totems guild_totems_guild_id_guilds_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_totems
    ADD CONSTRAINT guild_totems_guild_id_guilds_id_fk FOREIGN KEY (guild_id) REFERENCES public.guilds(id) ON DELETE CASCADE;


--
-- Name: guild_trophies guild_trophies_guild_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_trophies
    ADD CONSTRAINT guild_trophies_guild_id_fkey FOREIGN KEY (guild_id) REFERENCES public.guilds(id) ON DELETE CASCADE;


--
-- Name: guild_trophies guild_trophies_trophy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guild_trophies
    ADD CONSTRAINT guild_trophies_trophy_id_fkey FOREIGN KEY (trophy_id) REFERENCES public.tournament_trophies(id);


--
-- Name: guilds guilds_leader_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guilds
    ADD CONSTRAINT guilds_leader_id_players_id_fk FOREIGN KEY (leader_id) REFERENCES public.players(id);


--
-- Name: lighthouse_lottery_draws lighthouse_lottery_draws_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lighthouse_lottery_draws
    ADD CONSTRAINT lighthouse_lottery_draws_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: market_orders market_orders_owner_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_orders
    ADD CONSTRAINT market_orders_owner_id_players_id_fk FOREIGN KEY (owner_id) REFERENCES public.players(id);


--
-- Name: market_trades market_trades_buyer_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_trades
    ADD CONSTRAINT market_trades_buyer_id_players_id_fk FOREIGN KEY (buyer_id) REFERENCES public.players(id);


--
-- Name: market_trades market_trades_seller_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_trades
    ADD CONSTRAINT market_trades_seller_id_players_id_fk FOREIGN KEY (seller_id) REFERENCES public.players(id);


--
-- Name: mastery_targets mastery_targets_biome_id_biomes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mastery_targets
    ADD CONSTRAINT mastery_targets_biome_id_biomes_id_fk FOREIGN KEY (biome_id) REFERENCES public.biomes(id);


--
-- Name: mastery_targets mastery_targets_fish_id_fish_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mastery_targets
    ADD CONSTRAINT mastery_targets_fish_id_fish_id_fk FOREIGN KEY (fish_id) REFERENCES public.fish(id);


--
-- Name: party_boat_crowdfunding party_boat_crowdfunding_boat_id_party_boats_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_crowdfunding
    ADD CONSTRAINT party_boat_crowdfunding_boat_id_party_boats_id_fk FOREIGN KEY (boat_id) REFERENCES public.party_boats(id) ON DELETE CASCADE;


--
-- Name: party_boat_crowdfunding party_boat_crowdfunding_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_crowdfunding
    ADD CONSTRAINT party_boat_crowdfunding_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: party_boat_invitations party_boat_invitations_boat_id_party_boats_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_invitations
    ADD CONSTRAINT party_boat_invitations_boat_id_party_boats_id_fk FOREIGN KEY (boat_id) REFERENCES public.party_boats(id) ON DELETE CASCADE;


--
-- Name: party_boat_invitations party_boat_invitations_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_invitations
    ADD CONSTRAINT party_boat_invitations_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: party_boat_members party_boat_members_boat_id_party_boats_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_members
    ADD CONSTRAINT party_boat_members_boat_id_party_boats_id_fk FOREIGN KEY (boat_id) REFERENCES public.party_boats(id) ON DELETE CASCADE;


--
-- Name: party_boat_members party_boat_members_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_members
    ADD CONSTRAINT party_boat_members_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: party_boat_treasury_logs party_boat_treasury_logs_actor_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_treasury_logs
    ADD CONSTRAINT party_boat_treasury_logs_actor_player_id_fkey FOREIGN KEY (actor_player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: party_boat_treasury_logs party_boat_treasury_logs_boat_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boat_treasury_logs
    ADD CONSTRAINT party_boat_treasury_logs_boat_id_fkey FOREIGN KEY (boat_id) REFERENCES public.party_boats(id) ON DELETE CASCADE;


--
-- Name: party_boats party_boats_captain_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.party_boats
    ADD CONSTRAINT party_boats_captain_id_players_id_fk FOREIGN KEY (captain_id) REFERENCES public.players(id);


--
-- Name: player_achievements player_achievements_achievement_id_achievement_definitions_id_f; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_achievements
    ADD CONSTRAINT player_achievements_achievement_id_achievement_definitions_id_f FOREIGN KEY (achievement_id) REFERENCES public.achievement_definitions(id);


--
-- Name: player_achievements player_achievements_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_achievements
    ADD CONSTRAINT player_achievements_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_artifacts player_artifacts_artifact_id_lighthouse_artifacts_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_artifacts
    ADD CONSTRAINT player_artifacts_artifact_id_lighthouse_artifacts_id_fk FOREIGN KEY (artifact_id) REFERENCES public.lighthouse_artifacts(id) ON DELETE CASCADE;


--
-- Name: player_artifacts player_artifacts_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_artifacts
    ADD CONSTRAINT player_artifacts_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_avatars player_avatars_avatar_id_avatars_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_avatars
    ADD CONSTRAINT player_avatars_avatar_id_avatars_id_fk FOREIGN KEY (avatar_id) REFERENCES public.avatars(id);


--
-- Name: player_avatars player_avatars_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_avatars
    ADD CONSTRAINT player_avatars_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_bait_casts player_bait_casts_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_bait_casts
    ADD CONSTRAINT player_bait_casts_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_baits player_baits_bait_id_baits_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_baits
    ADD CONSTRAINT player_baits_bait_id_baits_id_fk FOREIGN KEY (bait_id) REFERENCES public.baits(id);


--
-- Name: player_baits player_baits_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_baits
    ADD CONSTRAINT player_baits_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_biome_casts player_biome_casts_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_biome_casts
    ADD CONSTRAINT player_biome_casts_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_biomes player_biomes_biome_id_biomes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_biomes
    ADD CONSTRAINT player_biomes_biome_id_biomes_id_fk FOREIGN KEY (biome_id) REFERENCES public.biomes(id);


--
-- Name: player_biomes player_biomes_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_biomes
    ADD CONSTRAINT player_biomes_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_buffs player_buffs_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_buffs
    ADD CONSTRAINT player_buffs_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: player_chests player_chests_chest_id_chests_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_chests
    ADD CONSTRAINT player_chests_chest_id_chests_id_fk FOREIGN KEY (chest_id) REFERENCES public.chests(id);


--
-- Name: player_chests player_chests_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_chests
    ADD CONSTRAINT player_chests_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_inventory_fish player_inventory_fish_fish_id_fish_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_inventory_fish
    ADD CONSTRAINT player_inventory_fish_fish_id_fish_id_fk FOREIGN KEY (fish_id) REFERENCES public.fish(id);


--
-- Name: player_inventory_fish player_inventory_fish_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_inventory_fish
    ADD CONSTRAINT player_inventory_fish_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_inventory_fish_titan_values player_inventory_fish_titan_values_fish_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_inventory_fish_titan_values
    ADD CONSTRAINT player_inventory_fish_titan_values_fish_id_fkey FOREIGN KEY (fish_id) REFERENCES public.fish(id);


--
-- Name: player_inventory_fish_titan_values player_inventory_fish_titan_values_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_inventory_fish_titan_values
    ADD CONSTRAINT player_inventory_fish_titan_values_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_login_logs player_login_logs_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_login_logs
    ADD CONSTRAINT player_login_logs_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: player_mastery_progress player_mastery_progress_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_mastery_progress
    ADD CONSTRAINT player_mastery_progress_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_mastery_progress player_mastery_progress_target_id_mastery_targets_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_mastery_progress
    ADD CONSTRAINT player_mastery_progress_target_id_mastery_targets_id_fk FOREIGN KEY (target_id) REFERENCES public.mastery_targets(id);


--
-- Name: player_notifications_read player_notifications_read_notification_id_global_notifications_; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_notifications_read
    ADD CONSTRAINT player_notifications_read_notification_id_global_notifications_ FOREIGN KEY (notification_id) REFERENCES public.global_notifications(id) ON DELETE CASCADE;


--
-- Name: player_notifications_read player_notifications_read_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_notifications_read
    ADD CONSTRAINT player_notifications_read_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_quests player_quests_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_quests
    ADD CONSTRAINT player_quests_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_reincarnations player_reincarnations_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_reincarnations
    ADD CONSTRAINT player_reincarnations_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_rods player_rods_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_rods
    ADD CONSTRAINT player_rods_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_rods player_rods_rod_id_rods_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_rods
    ADD CONSTRAINT player_rods_rod_id_rods_id_fk FOREIGN KEY (rod_id) REFERENCES public.rods(id);


--
-- Name: player_stat_allocation_logs player_stat_allocation_logs_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_stat_allocation_logs
    ADD CONSTRAINT player_stat_allocation_logs_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: player_stats player_stats_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_stats
    ADD CONSTRAINT player_stats_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_talents player_talents_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_talents
    ADD CONSTRAINT player_talents_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_talents player_talents_talent_id_talents_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_talents
    ADD CONSTRAINT player_talents_talent_id_talents_id_fk FOREIGN KEY (talent_id) REFERENCES public.talents(id);


--
-- Name: player_tournament_medals player_tournament_medals_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_tournament_medals
    ADD CONSTRAINT player_tournament_medals_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_tournament_medals player_tournament_medals_tournament_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_tournament_medals
    ADD CONSTRAINT player_tournament_medals_tournament_id_fkey FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;


--
-- Name: player_trophies player_trophies_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_trophies
    ADD CONSTRAINT player_trophies_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_trophies player_trophies_trophy_id_tournament_trophies_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_trophies
    ADD CONSTRAINT player_trophies_trophy_id_tournament_trophies_id_fk FOREIGN KEY (trophy_id) REFERENCES public.tournament_trophies(id);


--
-- Name: player_weather_casts player_weather_casts_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_weather_casts
    ADD CONSTRAINT player_weather_casts_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: player_weekly_medals player_weekly_medals_medal_id_weekly_tournament_medals_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_weekly_medals
    ADD CONSTRAINT player_weekly_medals_medal_id_weekly_tournament_medals_id_fk FOREIGN KEY (medal_id) REFERENCES public.weekly_tournament_medals(id);


--
-- Name: player_weekly_medals player_weekly_medals_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.player_weekly_medals
    ADD CONSTRAINT player_weekly_medals_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: players players_account_id_accounts_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.players
    ADD CONSTRAINT players_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;


--
-- Name: sessions sessions_account_id_accounts_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;


--
-- Name: sponsorship_credits sponsorship_credits_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sponsorship_credits
    ADD CONSTRAINT sponsorship_credits_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: tournament_catch_events tournament_catch_events_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tournament_catch_events
    ADD CONSTRAINT tournament_catch_events_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: tournament_catch_events tournament_catch_events_tournament_id_tournaments_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tournament_catch_events
    ADD CONSTRAINT tournament_catch_events_tournament_id_tournaments_id_fk FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;


--
-- Name: tournament_registrations tournament_registrations_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tournament_registrations
    ADD CONSTRAINT tournament_registrations_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: tournament_registrations tournament_registrations_tournament_id_tournaments_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tournament_registrations
    ADD CONSTRAINT tournament_registrations_tournament_id_tournaments_id_fk FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;


--
-- Name: weekly_tournament_catch_events weekly_tournament_catch_events_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_tournament_catch_events
    ADD CONSTRAINT weekly_tournament_catch_events_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: weekly_tournament_groups weekly_tournament_groups_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_tournament_groups
    ADD CONSTRAINT weekly_tournament_groups_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id);


--
-- Name: weekly_tournament_player_scores weekly_tournament_player_scores_player_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weekly_tournament_player_scores
    ADD CONSTRAINT weekly_tournament_player_scores_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- Name: world_boss_damage world_boss_damage_boss_id_world_bosses_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.world_boss_damage
    ADD CONSTRAINT world_boss_damage_boss_id_world_bosses_id_fk FOREIGN KEY (boss_id) REFERENCES public.world_bosses(id) ON DELETE CASCADE;


--
-- Name: world_boss_damage world_boss_damage_player_id_players_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.world_boss_damage
    ADD CONSTRAINT world_boss_damage_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--



--
-- Custom player avatars table
--

CREATE TABLE IF NOT EXISTS public.player_custom_avatars (
    id character varying(64) NOT NULL,
    player_id uuid NOT NULL,
    mime_type character varying(32) DEFAULT 'image/webp'::character varying NOT NULL,
    width integer DEFAULT 256 NOT NULL,
    height integer DEFAULT 256 NOT NULL,
    size_bytes integer DEFAULT 0 NOT NULL,
    data_base64 text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT player_custom_avatars_pkey PRIMARY KEY (id),
    CONSTRAINT player_custom_avatars_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS player_custom_avatars_player_idx ON public.player_custom_avatars USING btree (player_id);

--
-- Void Tidal Rift & Avatar Halo Frames tables
--

CREATE TABLE IF NOT EXISTS public.player_rift_state (
    player_id uuid NOT NULL,
    active_depth integer DEFAULT 0 NOT NULL,
    stardust bigint DEFAULT 0 NOT NULL,
    mythic_pity integer DEFAULT 0 NOT NULL,
    exotic_pity integer DEFAULT 0 NOT NULL,
    arcane_pity integer DEFAULT 0 NOT NULL,
    equipped_avatar_frame character varying(32),
    unlocked_avatar_frames jsonb DEFAULT '[]'::jsonb NOT NULL,
    sovereign_frame_ends_at timestamp without time zone,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT player_rift_state_pkey PRIMARY KEY (player_id),
    CONSTRAINT player_rift_state_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.player_rift_fish (
    player_id uuid NOT NULL,
    fish_id character varying(32) NOT NULL,
    quantity bigint DEFAULT 0 NOT NULL,
    total_caught bigint DEFAULT 0 NOT NULL,
    best_weight_grams integer DEFAULT 0 NOT NULL,
    best_tier character varying(24) DEFAULT 'normal'::character varying NOT NULL,
    is_locked boolean DEFAULT false NOT NULL,
    first_caught_at timestamp without time zone DEFAULT now() NOT NULL,
    last_caught_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT player_rift_fish_player_id_fish_id_pk PRIMARY KEY (player_id, fish_id),
    CONSTRAINT player_rift_fish_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS player_rift_fish_player_idx ON public.player_rift_fish USING btree (player_id);

CREATE TABLE IF NOT EXISTS public.player_rift_weekly (
    week_key character varying(16) NOT NULL,
    player_id uuid NOT NULL,
    score bigint DEFAULT 0 NOT NULL,
    casts integer DEFAULT 0 NOT NULL,
    claimed_milestones jsonb DEFAULT '[]'::jsonb NOT NULL,
    shop_purchases jsonb DEFAULT '{}'::jsonb NOT NULL,
    reward_settled boolean DEFAULT false NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT player_rift_weekly_week_key_player_id_pk PRIMARY KEY (week_key, player_id),
    CONSTRAINT player_rift_weekly_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS player_rift_weekly_rank_idx ON public.player_rift_weekly USING btree (week_key, score DESC);

--
-- Christmas Winter Tide Festival tables
--

CREATE TABLE IF NOT EXISTS public.christmas_tree_state (
    event_key character varying(32) NOT NULL,
    total_bells bigint DEFAULT 0 NOT NULL,
    current_stage integer DEFAULT 0 NOT NULL,
    stage_unlocked_at jsonb DEFAULT '{}'::jsonb NOT NULL,
    blessing_stage integer DEFAULT 0 NOT NULL,
    blessing_ends_at timestamp without time zone,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT christmas_tree_state_pkey PRIMARY KEY (event_key)
);

CREATE TABLE IF NOT EXISTS public.player_christmas_state (
    event_key character varying(32) NOT NULL,
    player_id uuid NOT NULL,
    bells bigint DEFAULT 0 NOT NULL,
    snow_points bigint DEFAULT 0 NOT NULL,
    bells_donated bigint DEFAULT 0 NOT NULL,
    stockings integer DEFAULT 0 NOT NULL,
    daily_drop_date character varying(10),
    daily_bells_dropped integer DEFAULT 0 NOT NULL,
    daily_stockings_dropped integer DEFAULT 0 NOT NULL,
    fish_pity_casts integer DEFAULT 0 NOT NULL,
    fish_counts jsonb DEFAULT '{}'::jsonb NOT NULL,
    fish_discovered jsonb DEFAULT '{}'::jsonb NOT NULL,
    claimed_tree_stages jsonb DEFAULT '[]'::jsonb NOT NULL,
    claimed_calendar_days jsonb DEFAULT '[]'::jsonb NOT NULL,
    claimed_calendar_milestones jsonb DEFAULT '[]'::jsonb NOT NULL,
    claimed_collection_milestones jsonb DEFAULT '[]'::jsonb NOT NULL,
    shop_purchases jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT player_christmas_state_pk PRIMARY KEY (event_key, player_id),
    CONSTRAINT player_christmas_state_player_id_players_id_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS player_christmas_state_player_idx ON public.player_christmas_state USING btree (player_id);
