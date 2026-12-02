-- What the browser keeps in the account: an optional accessibility field, Nova and look settings, and bookmarks.
-- Voice print, saved passwords, spending and health, history, phone and guardian never leave the computer.

-- Optional, and sensitive: used only on the user's own computer to pick defaults, never sent to the AI.
alter table public.profiles
  add column accessibility text[] check (accessibility <@ array['blind', 'low_vision', 'limited_hands', 'hard_of_hearing', 'speech', 'memory_focus']::text[]);
grant update (accessibility) on public.profiles to authenticated;

-- One row per account: an allow-listed blob of browser settings, written by Novella.
create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) < 32768),
  updated_at timestamptz not null default now()
);

-- Deleted bookmarks keep a row with deleted_at set, so the delete reaches the user's other computers.
create table public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  url text not null check (url ~ '^https?://' and char_length(url) <= 2048),
  title text check (char_length(title) <= 300),
  folder text check (char_length(folder) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, url)
);
create index bookmarks_user_updated on public.bookmarks (user_id, updated_at);

alter table public.user_settings enable row level security;
alter table public.bookmarks enable row level security;
revoke all on public.user_settings, public.bookmarks from anon, authenticated;
grant select, insert on public.user_settings to authenticated;
-- upserts write every column they send; the policies still pin each row to its owner
grant update (user_id, settings) on public.user_settings to authenticated;
grant select, insert, delete on public.bookmarks to authenticated;
grant update (user_id, url, title, folder, deleted_at) on public.bookmarks to authenticated;

create policy "read own settings" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own settings" on public.user_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own settings" on public.user_settings
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "read own bookmarks" on public.bookmarks
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own bookmarks" on public.bookmarks
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own bookmarks" on public.bookmarks
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own bookmarks" on public.bookmarks
  for delete to authenticated using ((select auth.uid()) = user_id);

create trigger user_settings_updated before update on public.user_settings for each row execute function public.touch_updated_at();
create trigger bookmarks_updated before update on public.bookmarks for each row execute function public.touch_updated_at();

-- Accounts made before this migration.
insert into public.user_settings (user_id) select id from auth.users on conflict do nothing;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The name is user-supplied: trim and cut it so it can never make sign-up fail.
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', '')), 60), ''));
  insert into public.subscriptions (user_id) values (new.id);
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;
