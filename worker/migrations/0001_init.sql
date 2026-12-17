-- Accounts and records for the Cloudflare backend (D1, which is SQLite).
--
-- D1 has no row-level security. The Worker is the only way in, and it adds `user_id = ?` to every
-- statement (worker/records.ts). What the schema adds on its own is that a recipe version can only
-- belong to a recipe of the same user.

-- Better Auth's tables, as its own schema generator writes them (v1.7). Column names are the
-- library's and stay camelCase. Compare with the generator's output when upgrading the library.
create table "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null);
create table "session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);
create table "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null);
create table "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null);
create index "session_userId_idx" on "session" ("userId");
create index "account_userId_idx" on "account" ("userId");
create index "verification_identifier_idx" on "verification" ("identifier");

-- Two columns exist for the lists. `search_text` is the record's free text, folded by the Worker
-- on every write (worker/search.ts): SQLite cannot fold letter width itself. `list_rank` is where
-- the record stands in current use, as a number to order by.

-- Gear that is no longer used keeps its row and changes status. `body_type` is empty when unknown:
-- it is never guessed from the model name.
create table cameras (
  id text not null primary key,
  user_id text not null references "user" (id) on delete cascade,
  name text not null,
  display_name text,
  kind text not null check (kind in ('digital', 'film')),
  body_type text check (body_type in ('compact', 'slr', 'mirrorless', 'rangefinder', 'tlr', 'instant', 'phone', 'other')),
  mount text,
  film_format text check (film_format in ('135', '120')),
  status text not null default 'active' check (status in ('active', 'inactive', 'repair', 'display', 'rented', 'sold')),
  is_favorite integer not null default 0 check (is_favorite in (0, 1)),
  note text,
  search_text text not null,
  list_rank integer generated always as (
    case status when 'active' then 0 when 'repair' then 1 when 'inactive' then 2 when 'display' then 3 when 'rented' then 4 else 5 end
  ) stored,
  created_at text not null,
  updated_at text not null
) strict;
create index cameras_user_id_idx on cameras (user_id);

create table lenses (
  id text not null primary key,
  user_id text not null references "user" (id) on delete cascade,
  name text not null,
  display_name text,
  mount text,
  status text not null default 'active' check (status in ('active', 'inactive', 'repair', 'display', 'rented', 'sold')),
  is_favorite integer not null default 0 check (is_favorite in (0, 1)),
  note text,
  search_text text not null,
  list_rank integer generated always as (
    case status when 'active' then 0 when 'repair' then 1 when 'inactive' then 2 when 'display' then 3 when 'rented' then 4 else 5 end
  ) stored,
  created_at text not null,
  updated_at text not null
) strict;
create index lenses_user_id_idx on lenses (user_id);

create table films (
  id text not null primary key,
  user_id text not null references "user" (id) on delete cascade,
  name text not null,
  format text not null check (format in ('135', '120')),
  iso integer check (iso > 0),
  kind text not null check (kind in ('color_negative', 'bw', 'slide', 'cine')),
  is_favorite integer not null default 0 check (is_favorite in (0, 1)),
  note text,
  search_text text not null,
  created_at text not null,
  updated_at text not null
) strict;
create index films_user_id_idx on films (user_id);

-- `system` has no check: camera systems are defined by the app and grow over time.
-- `photo_path` is written by the photo endpoints only (worker/recipe-photos.ts).
create table recipes (
  id text not null primary key,
  user_id text not null references "user" (id) on delete cascade,
  name text not null,
  system text not null default 'fujifilm',
  base_simulation text,
  state text not null default 'candidate' check (state in ('candidate', 'active', 'archived')),
  is_favorite integer not null default 0 check (is_favorite in (0, 1)),
  note text,
  photo_path text,
  search_text text not null,
  list_rank integer generated always as (
    case state when 'active' then 0 when 'candidate' then 1 else 2 end
  ) stored,
  created_at text not null,
  updated_at text not null,
  unique (id, user_id)
) strict;
create index recipes_user_id_idx on recipes (user_id);

-- The reference includes `user_id`, so a version cannot be attached to another user's recipe.
create table recipe_versions (
  id text not null primary key,
  user_id text not null references "user" (id) on delete cascade,
  recipe_id text not null,
  version integer not null check (version > 0),
  settings text not null check (json_type(settings) = 'object'),
  source_url text,
  created_at text not null,
  updated_at text not null,
  unique (recipe_id, version),
  foreign key (recipe_id, user_id) references recipes (id, user_id) on delete cascade
) strict;
create index recipe_versions_user_id_idx on recipe_versions (user_id);

-- Strips. `slots` maps a slot name to a recipe id (C1–C7) or a film simulation name (FS1–FS3). It
-- is always read and saved whole, and the app reads a slot whose recipe is gone as empty.
create table recipe_kits (
  id text not null primary key,
  user_id text not null references "user" (id) on delete cascade,
  name text not null,
  slots text not null default '{}' check (json_type(slots) = 'object'),
  note text,
  search_text text not null,
  created_at text not null,
  updated_at text not null
) strict;
create index recipe_kits_user_id_idx on recipe_kits (user_id);
