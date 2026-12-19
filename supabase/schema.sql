-- CommonGround Isolated Supabase PostgreSQL Schema & Row Level Security
-- Prefixed with cg_ so this project has its own dedicated set of tables.

create table if not exists public.cg_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  role text not null default 'user',
  preferred_city text,
  saved_spaces text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.cg_open_spaces (
  id text primary key,
  name text not null,
  category text not null,
  city text not null,
  locality text not null,
  address text not null,
  description text not null,
  accent_color text not null default '#7A0404',
  amenities text[] not null default '{}',
  activities text[] not null default '{}',
  opening_hours text not null,
  entry_price text not null,
  access_type text not null,
  verification_status text not null default 'Demo Listing',
  partner_links jsonb not null default '[]'::jsonb,
  is_demo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.cg_bookings (
  id text primary key,
  reference text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  space_id text not null references public.cg_open_spaces(id) on delete cascade,
  resource_id text,
  visit_date date not null,
  start_time text not null,
  end_time text not null,
  visitor_count integer not null default 1,
  activity text not null,
  visitor_details jsonb not null default '{}'::jsonb,
  status text not null default 'Confirmed',
  access_type text not null,
  is_demo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.cg_community_signals (
  id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  space_id text references public.cg_open_spaces(id) on delete set null,
  type text not null,
  title text not null,
  description text not null,
  category text not null,
  location text not null,
  status text not null default 'submitted',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.cg_profiles enable row level security;
alter table public.cg_open_spaces enable row level security;
alter table public.cg_bookings enable row level security;
alter table public.cg_community_signals enable row level security;

-- Policies
create policy "Users read own cg_profile" on public.cg_profiles for select using (auth.uid() = id);
create policy "Users upsert own cg_profile" on public.cg_profiles for insert with check (auth.uid() = id);
create policy "Users update own cg_profile" on public.cg_profiles for update using (auth.uid() = id);

create policy "Public read cg_open_spaces" on public.cg_open_spaces for select using (true);
create policy "Public read cg_community_signals" on public.cg_community_signals for select using (true);
create policy "Authenticated insert cg_community_signals" on public.cg_community_signals for insert with check (auth.uid() is not null);
create policy "Users read own cg_bookings" on public.cg_bookings for select using (auth.uid() = user_id or user_id is null);
create policy "Users insert cg_bookings" on public.cg_bookings for insert with check (auth.uid() = user_id or user_id is null);
