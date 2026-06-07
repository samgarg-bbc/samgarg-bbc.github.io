-- BBC Spirit Hub — run in Supabase SQL Editor (safe to re-run sections)

-- App-wide config (spirit settings, quote, houses, challenges)
create table if not exists app_config (
  id text primary key default 'main',
  school_year text not null default '2026',
  spirit_tagline text default 'Green. White. Black. As One.',
  highlight_event_label text default 'Next GPS Fixture',
  highlight_event_date timestamptz not null default '2026-06-14T14:30:00+10:00',
  graduation_date timestamptz not null default '2026-11-13T09:00:00+10:00',
  quote_text text default 'There is no substitute for hard work and school spirit.',
  quote_cite text default 'BBC War Cry Tradition',
  house_leaderboard jsonb not null default '[]'::jsonb,
  bucket_list jsonb not null default '[]'::jsonb,
  updated_at timestamptz default now()
);

-- Migrate existing installs
alter table app_config add column if not exists school_year text default '2026';
alter table app_config add column if not exists spirit_tagline text default 'Green. White. Black. As One.';
alter table app_config add column if not exists highlight_event_label text default 'Next GPS Fixture';
alter table app_config add column if not exists highlight_event_date timestamptz default '2026-06-14T14:30:00+10:00';

alter table matches add column if not exists notes text;

insert into app_config (id) values ('main') on conflict (id) do nothing;

-- Seed default houses if none configured
update app_config set house_leaderboard = '[
  {"house":"Cole","points":910,"rank":1,"colors":["#7b2cbf","#ffffff"]},
  {"house":"Knox","points":874,"rank":2,"colors":["#c62828","#ffffff","#111111"]},
  {"house":"Birtles","points":842,"rank":3,"colors":["#0077b6","#ffffff","#d4af37"]},
  {"house":"Rudd","points":819,"rank":4,"colors":["#d4af37","#111111","#006643"]},
  {"house":"Hamilton","points":801,"rank":5,"colors":["#0047ab","#111111","#ffffff"]},
  {"house":"Wesley","points":792,"rank":6,"colors":["#64b5f6","#1565c0","#ffffff"]},
  {"house":"Campbell","points":756,"rank":7,"colors":["#ffd700","#111111","#ffffff"]},
  {"house":"McKenzie","points":723,"rank":8,"colors":["#ff6f00","#111111"]},
  {"house":"Flynn","points":688,"rank":9,"colors":["#0077b6","#c62828"]},
  {"house":"Wheller","points":645,"rank":10,"colors":["#880e4f","#111111","#ffffff"]}
]'::jsonb
where id = 'main' and (house_leaderboard is null or house_leaderboard = '[]'::jsonb);

-- Multiple fixtures
create table if not exists matches (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'First XV',
  opponent text not null,
  venue text not null default 'Miskin Oval',
  kickoff_at timestamptz not null,
  supporter_theme text default 'Full Whites & Straw Hat',
  map_url text default 'https://www.google.com/maps/dir/?api=1&destination=Brisbane+Boys+College,+Toowong,+QLD',
  rivalry_stats jsonb not null default '[]'::jsonb,
  players jsonb not null default '[]'::jsonb,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Migrate v1 voting tables (used id text = 'current') → v2 (match_id uuid per fixture)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'match_predictions'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'match_predictions'
      AND column_name = 'match_id'
  ) THEN
    DROP TABLE match_predictions CASCADE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'potm_votes'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'potm_votes'
      AND column_name = 'match_id'
  ) THEN
    DROP TABLE potm_votes CASCADE;
  END IF;
END $$;

-- Per-match prediction tallies
create table if not exists match_predictions (
  match_id uuid primary key references matches(id) on delete cascade,
  bbc_win int not null default 0,
  draw int not null default 0,
  rival_win int not null default 0,
  updated_at timestamptz default now()
);

-- Per-match POTM tallies (keys match players[].key in matches)
create table if not exists potm_votes (
  match_id uuid primary key references matches(id) on delete cascade,
  votes jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);

-- Admin announcements (title, body, author name captured from auth at post time)
create table if not exists admin_messages (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  author_name text not null,
  author_role text,
  author_id uuid,
  created_at timestamptz not null default now()
);

alter table admin_messages add column if not exists author_role text;

-- Realtime (safe to re-run — skips tables already in the publication)
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['app_config', 'matches', 'match_predictions', 'potm_votes', 'admin_messages']
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;

-- RLS
alter table app_config enable row level security;
alter table matches enable row level security;
alter table match_predictions enable row level security;
alter table potm_votes enable row level security;
alter table admin_messages enable row level security;

drop policy if exists "Public read app_config" on app_config;
create policy "Public read app_config" on app_config for select using (true);
drop policy if exists "Admin write app_config" on app_config;
create policy "Admin write app_config" on app_config for all using (auth.role() = 'authenticated');

drop policy if exists "Public read active matches" on matches;
create policy "Public read active matches" on matches for select using (is_active = true or auth.role() = 'authenticated');
drop policy if exists "Admin manage matches" on matches;
create policy "Admin manage matches" on matches for all using (auth.role() = 'authenticated');

drop policy if exists "Public read predictions" on match_predictions;
create policy "Public read predictions" on match_predictions for select using (true);
drop policy if exists "Public update predictions" on match_predictions;
create policy "Public update predictions" on match_predictions for insert with check (true);
drop policy if exists "Public patch predictions" on match_predictions;
create policy "Public patch predictions" on match_predictions for update using (true);

drop policy if exists "Public read potm" on potm_votes;
create policy "Public read potm" on potm_votes for select using (true);
drop policy if exists "Public update potm" on potm_votes;
create policy "Public update potm" on potm_votes for insert with check (true);
drop policy if exists "Public patch potm" on potm_votes;
create policy "Public patch potm" on potm_votes for update using (true);

drop policy if exists "Public read admin_messages" on admin_messages;
create policy "Public read admin_messages" on admin_messages for select using (true);
drop policy if exists "Admin manage admin_messages" on admin_messages;
create policy "Admin manage admin_messages" on admin_messages for all using (auth.role() = 'authenticated');

-- Seed default match (only if none exist)
insert into matches (title, opponent, venue, kickoff_at, is_featured, is_active, sort_order, notes, players)
select
  'First XV',
  'Nudgee College',
  'Miskin Oval',
  '2026-06-14T14:30:00+10:00',
  true,
  true,
  1,
  '',
  '[{"key":"player_a","name":"Player A"},{"key":"player_b","name":"Player B"},{"key":"player_c","name":"Player C"}]'::jsonb
where not exists (select 1 from matches);

-- Create vote rows for all matches
insert into match_predictions (match_id)
select id from matches m
where not exists (select 1 from match_predictions p where p.match_id = m.id);

insert into potm_votes (match_id, votes)
select m.id, '{}'::jsonb from matches m
where not exists (select 1 from potm_votes p where p.match_id = m.id);
