create table if not exists users (
  id bigint generated always as identity primary key,
  email text not null unique check (email = lower(email)),
  name text not null,
  password_hash text not null,
  role text not null default 'fan' check (role in ('fan', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists matches (
  id text primary key,
  title text not null,
  team_a text not null,
  team_b text not null,
  venue text not null,
  last_seq bigint not null default 0,
  last_ball_at timestamptz,
  -- The only over that accepts predictions. Moves in the same transaction as the ball that locks it.
  open_cycle int not null default 1,
  open_innings int not null default 1,
  open_over int not null default 1,
  previous_result text
);

create table if not exists balls (
  match_id text not null references matches (id),
  seq bigint not null check (seq > 0),
  cycle int not null,
  innings int not null,
  over int not null,
  runs int not null check (runs >= 0),
  event jsonb not null,
  bowled_at timestamptz not null default now(),
  primary key (match_id, seq)
);
create index if not exists balls_cycle on balls (match_id, cycle, seq);

-- One row per finished over: what predictions are scored against.
create table if not exists overs (
  match_id text not null references matches (id),
  cycle int not null,
  innings int not null,
  over int not null,
  runs int not null,
  primary key (match_id, cycle, innings, over)
);

create table if not exists predictions (
  id bigint generated always as identity primary key,
  match_id text not null references matches (id),
  cycle int not null,
  innings int not null,
  over int not null,
  user_id bigint not null references users (id) on delete cascade,
  bucket text not null check (bucket in ('0-5', '6-10', '11+')),
  points int,
  created_at timestamptz not null default now(),
  unique (match_id, cycle, innings, over, user_id)
);
create index if not exists predictions_board on predictions (match_id, user_id) include (points);
create index if not exists predictions_user on predictions (user_id);
create index if not exists predictions_unscored on predictions (match_id, cycle, innings, over) where points is null;

create table if not exists chat (
  id bigint generated always as identity primary key,
  match_id text not null references matches (id),
  user_id bigint not null references users (id) on delete cascade,
  text text not null,
  removed boolean not null default false,
  created_at timestamptz not null default now()
);
-- Which side the fan was with when they wrote it: the match's first team or its second.
alter table chat add column if not exists side text check (side in ('a', 'b'));
-- Fans talk in rooms. Messages from before there were rooms are in the first.
alter table chat add column if not exists room int not null default 1 check (room > 0);
drop index if exists chat_recent;
create index if not exists chat_room on chat (match_id, room, id desc) where not removed;
create index if not exists chat_user on chat (user_id);

create table if not exists summaries (
  match_id text not null references matches (id),
  cycle int not null,
  innings int not null,
  body jsonb not null,
  primary key (match_id, cycle, innings)
);

create table if not exists push_subscriptions (
  endpoint text primary key,
  match_id text not null references matches (id),
  user_id bigint not null references users (id) on delete cascade,
  subscription jsonb not null
);
create index if not exists push_match on push_subscriptions (match_id);
create index if not exists push_user on push_subscriptions (user_id);

-- League organisers who asked to hear from us.
create table if not exists enquiries (
  id bigint generated always as identity primary key,
  email text not null,
  league text not null,
  created_at timestamptz not null default now()
);

-- Generated once and shared by every instance: signing secret and push keys.
create table if not exists settings (key text primary key, value jsonb not null);

insert into matches (id, title, team_a, team_b, venue)
values ('demo', 'Bandra Breakers v Chepauk Chargers', 'Bandra Breakers', 'Chepauk Chargers', 'Shivaji Maidan, demo match')
on conflict (id) do nothing;
