-- Usage counts for the live status page (/status): one row per real request the site or Novella made.
-- Nothing personal: a random per-install device id, a short action name, a route or host, the result and the time it took.
-- Never a page address, never anything typed or said, never an account id.

create table public.events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  app text not null check (app in ('site', 'novella')),
  device text not null check (device ~ '^[A-Za-z0-9-]{8,64}$'),
  action text not null check (char_length(action) between 1 and 40),
  target text check (char_length(target) <= 80),
  ok boolean not null,
  status int check (status between 0 and 999),
  ms int check (ms between 0 and 600000)
);
create index events_at on public.events (at desc);

alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;
-- the server stamps the time; clients can't backdate or edit
grant insert (app, device, action, target, ok, status, ms) on public.events to anon, authenticated;
grant select on public.events to anon, authenticated;

create policy "anyone adds events" on public.events for insert to anon, authenticated with check (true);
create policy "anyone reads events" on public.events for select to anon, authenticated using (true);

-- the status page subscribes to new rows
alter publication supabase_realtime add table public.events;
-- ponytail: no retention yet; add a pg_cron delete of rows older than 7 days if the table grows
