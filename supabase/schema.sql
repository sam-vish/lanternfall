-- LANTERNFALL wish lanterns
-- Wishes are private. The public can only see that a lantern exists.

create table public.lanterns (
  id bigint generated always as identity primary key,
  hue smallint not null check (hue between 0 and 359),
  created_at timestamptz not null default now()
);

create table public.wishes (
  lantern_id bigint primary key references public.lanterns(id) on delete cascade,
  wish text not null check (char_length(wish) between 1 and 140)
);

alter table public.lanterns enable row level security;
alter table public.wishes enable row level security;

-- Anyone can see lanterns (no wish text in this table)
create policy "lanterns are public" on public.lanterns
  for select to anon, authenticated using (true);

-- No policies on wishes: clients can neither read nor write it directly.

create view public.public_lanterns with (security_invoker = on) as
  select id, hue, created_at from public.lanterns;

-- The only way in. Runs with owner rights so it can write both tables.
create or replace function public.release_lantern(wish text, hue int)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id bigint;
begin
  if wish is null or char_length(trim(wish)) = 0 or char_length(wish) > 140 then
    raise exception 'wish must be 1-140 characters';
  end if;
  if hue < 0 or hue > 359 then
    raise exception 'bad hue';
  end if;

  insert into public.lanterns (hue) values (hue) returning id into new_id;
  insert into public.wishes (lantern_id, wish) values (new_id, trim(wish));
  return new_id;
end;
$$;

revoke all on function public.release_lantern(text, int) from public;
grant execute on function public.release_lantern(text, int) to anon, authenticated;

create index lanterns_created_at_idx on public.lanterns (created_at desc);
