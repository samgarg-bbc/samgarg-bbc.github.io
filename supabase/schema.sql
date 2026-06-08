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
alter table matches add column if not exists team_name text;
alter table matches add column if not exists result text;
update matches set team_name = title where team_name is null;

insert into app_config (id) values ('main') on conflict (id) do nothing;

-- Seed default houses if none configured
update app_config set house_leaderboard = '[
  {"house":"Hamilton","points":63,"rank":1,"colors":["#003366"],"textColor":"#ffffff","logo":"hamilton.png"},
  {"house":"Flynn","points":59.5,"rank":2,"colors":["#c45a1a"],"textColor":"#111111","logo":"flynn.png"},
  {"house":"Campbell","points":53,"rank":3,"colors":["#ffcc00"],"textColor":"#111111","logo":"campbell.png"},
  {"house":"Knox","points":50,"rank":4,"colors":["#e60000"],"textColor":"#111111","logo":"knox.png"},
  {"house":"Wesley","points":50,"rank":4,"colors":["#64b5f6"],"textColor":"#111111","logo":"wesley.png"},
  {"house":"Rudd","points":39,"rank":6,"colors":["#4caf50"],"textColor":"#111111","logo":"rudd.png"},
  {"house":"Wheller","points":33.5,"rank":7,"colors":["#800020"],"textColor":"#ffffff","logo":"wheller.png"},
  {"house":"Birtles","points":32,"rank":8,"colors":["#1565c0"],"textColor":"#ffffff","logo":"birtles.png"},
  {"house":"Cole","points":30.5,"rank":9,"colors":["#7b2cbf"],"textColor":"#ffffff","logo":"cole.png"},
  {"house":"McKenzie","points":29.5,"rank":10,"colors":["#d4a017"],"textColor":"#111111","logo":"mckenzie.png"}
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

-- User profiles (display names, tipping points, admin flag)
create table if not exists user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text,
  is_admin boolean not null default false,
  tip_points int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz default now()
);

alter table user_profiles add column if not exists is_admin boolean not null default false;

-- Per-user match tips (requires login)
create table if not exists user_tips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  match_id uuid not null references matches(id) on delete cascade,
  prediction text not null check (prediction in ('bbc_win', 'draw', 'rival_win')),
  points_earned int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, match_id)
);

-- Reactions on captain / admin messages (one per user per message)
create table if not exists message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references admin_messages(id) on delete cascade,
  user_id uuid not null,
  reaction text not null,
  created_at timestamptz not null default now(),
  unique (message_id, user_id)
);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_profiles (id, display_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for auth users created before the trigger existed (safe to re-run)
insert into public.user_profiles (id, display_name, email, is_admin)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'display_name', split_part(u.email, '@', 1)),
  u.email,
  false
from auth.users u
where not exists (
  select 1 from public.user_profiles p where p.id = u.id
);

-- Realtime (safe to re-run — skips tables already in the publication)
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['app_config', 'matches', 'match_predictions', 'potm_votes', 'admin_messages', 'user_profiles', 'user_tips', 'message_reactions']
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

-- Admin role helpers (used by RLS + profile guard)
create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select is_admin from public.user_profiles where id = auth.uid()),
    false
  );
$$;

create or replace function public.guard_user_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if old.is_admin and not new.is_admin then
      if (select count(*)::int from public.user_profiles where is_admin = true) <= 1 then
        raise exception 'Cannot remove the last admin';
      end if;
    end if;

    if not public.is_current_user_admin() and auth.uid() = old.id then
      new.is_admin := old.is_admin;
      new.tip_points := old.tip_points;
      new.email := old.email;
      new.id := old.id;
      new.created_at := old.created_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_user_profile_update on user_profiles;
create trigger guard_user_profile_update
  before update on user_profiles
  for each row execute function public.guard_user_profile_update();

-- RLS
alter table app_config enable row level security;
alter table matches enable row level security;
alter table match_predictions enable row level security;
alter table potm_votes enable row level security;
alter table admin_messages enable row level security;
alter table user_profiles enable row level security;
alter table user_tips enable row level security;
alter table message_reactions enable row level security;

drop policy if exists "Public read app_config" on app_config;
create policy "Public read app_config" on app_config for select using (true);
drop policy if exists "Admin write app_config" on app_config;
create policy "Admin write app_config" on app_config for all using (public.is_current_user_admin());

drop policy if exists "Public read active matches" on matches;
create policy "Public read active matches" on matches for select using (is_active = true or public.is_current_user_admin());
drop policy if exists "Admin manage matches" on matches;
create policy "Admin manage matches" on matches for all using (public.is_current_user_admin());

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
create policy "Admin manage admin_messages" on admin_messages for all using (public.is_current_user_admin());

drop policy if exists "Public read user_profiles" on user_profiles;
create policy "Public read user_profiles" on user_profiles for select using (true);
drop policy if exists "Users update own profile" on user_profiles;
create policy "Users update own profile" on user_profiles for update using (auth.uid() = id);
drop policy if exists "Users insert own profile" on user_profiles;
create policy "Users insert own profile" on user_profiles for insert with check (auth.uid() = id);
drop policy if exists "Admin manage user_profiles" on user_profiles;
create policy "Admin manage user_profiles" on user_profiles for update using (public.is_current_user_admin());
drop policy if exists "Admin delete user_profiles" on user_profiles;
create policy "Admin delete user_profiles" on user_profiles for delete using (public.is_current_user_admin());

drop policy if exists "Public read tips" on user_tips;
create policy "Public read tips" on user_tips for select using (true);
drop policy if exists "Users manage own tips" on user_tips;
create policy "Users manage own tips" on user_tips for all using (auth.uid() = user_id);

drop policy if exists "Public read reactions" on message_reactions;
create policy "Public read reactions" on message_reactions for select using (true);
drop policy if exists "Users manage own reactions" on message_reactions;
create policy "Users manage own reactions" on message_reactions for all using (auth.uid() = user_id);

-- Seed default match (only if none exist)
insert into matches (title, team_name, opponent, venue, kickoff_at, is_featured, is_active, sort_order, notes, players)
select
  '1st XV Game',
  'BBC 1st XV',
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

-- First-time admin setup (run in SQL Editor after backfill above):
--   update public.user_profiles set is_admin = true where email = 'your.email@school.edu';
-- If that updates 0 rows, your auth user may not exist yet — sign up on /login/ first, then re-run
-- the backfill block and the update. Or promote in one step:
--   insert into public.user_profiles (id, display_name, email, is_admin)
--   select u.id, coalesce(u.raw_user_meta_data->>'display_name', split_part(u.email, '@', 1)), u.email, true
--   from auth.users u where u.email = 'your.email@school.edu'
--   on conflict (id) do update set is_admin = true;
