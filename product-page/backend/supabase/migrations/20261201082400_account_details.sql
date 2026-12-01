-- More about each account. Everything the user fills in is optional.

alter table public.profiles
  add column email text,          -- a copy of auth.users.email, kept in step by triggers; users can't edit it
  add column date_of_birth date,  -- not "age", which would be wrong a year later
  add column country text check (country ~ '^[A-Z]{2}$'),
  add column language text check (language in ('en-IN', 'hi-IN', 'ta-IN', 'kn-IN', 'te-IN')),  -- Nova's languages
  add column updated_at timestamptz not null default now();

-- Plans are kept out of profiles: users edit profiles, and must never be able to edit their own plan.
create table public.plans (
  id text primary key check (id ~ '^[a-z][a-z0-9_]*$'),
  name text not null
);
insert into public.plans (id, name) values ('free', 'Free alpha');

create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' references public.plans (id),
  status text not null default 'active' check (status in ('active', 'past_due', 'cancelled')),
  started_at timestamptz not null default now(),
  current_period_end timestamptz,  -- null: no end date, as on the free plan
  updated_at timestamptz not null default now()
);

-- Accounts made before this migration.
update public.profiles p set email = u.email from auth.users u where u.id = p.id;
insert into public.subscriptions (user_id) select id from auth.users on conflict do nothing;

alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
revoke all on public.plans, public.subscriptions from anon, authenticated;
grant select on public.plans, public.subscriptions to authenticated;
grant update (date_of_birth, country, language) on public.profiles to authenticated;

create policy "read plans" on public.plans for select to authenticated using (true);
create policy "read own subscription" on public.subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The name is user-supplied: trim and cut it so it can never make sign-up fail.
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', '')), 60), ''));
  insert into public.subscriptions (user_id) values (new.id);
  return new;
end;
$$;

create function public.sync_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;
revoke execute on function public.sync_user_email() from public, anon, authenticated;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.sync_user_email();

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Checked when it changes, since a table check can't safely depend on today's date.
create function public.check_date_of_birth() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.date_of_birth is not null and (new.date_of_birth < date '1900-01-01' or new.date_of_birth > current_date) then
    raise exception 'date_of_birth is out of range' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger profiles_updated before update on public.profiles for each row execute function public.touch_updated_at();
create trigger subscriptions_updated before update on public.subscriptions for each row execute function public.touch_updated_at();
create trigger profiles_date_of_birth before insert or update of date_of_birth on public.profiles for each row execute function public.check_date_of_birth();
