-- Published catalogue changes override the bundled episodes by stable ID.
create table public.podcast_catalogue (
  id text primary key,
  episode jsonb not null check (jsonb_typeof(episode) = 'object')
);
create table public.podcast_personal (
  owner_id uuid not null references auth.users(id) on delete cascade,
  episode_id text not null,
  record jsonb not null check (jsonb_typeof(record) = 'object'),
  primary key (owner_id, episode_id)
);
alter table public.podcast_catalogue enable row level security;
alter table public.podcast_personal enable row level security;
revoke all on public.podcast_catalogue, public.podcast_personal from public, anon, authenticated;
grant select, insert, update on public.podcast_catalogue, public.podcast_personal to authenticated;
create policy catalogue_read on public.podcast_catalogue for select to authenticated
  using (exists (select 1 from public.allowed_emails where lower(email) = lower(auth.jwt()->>'email')));
create policy catalogue_manage on public.podcast_catalogue for all to authenticated
  using (public.is_school_manager()) with check (public.is_school_manager());
create policy personal_owner on public.podcast_personal for all to authenticated
  using (owner_id = auth.uid() and exists (
    select 1 from public.allowed_emails where lower(email) = lower(auth.jwt()->>'email')
  ));

-- Compare revisions under the row lock acquired by INSERT ... ON CONFLICT.
-- A retry after a lost response is safe if the record is identical.
create function public.check_podcast_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.record = old.record then return new; end if;
  if new.record->>'previous' is distinct from old.record->>'revision'
     or new.record->>'revision' is null
     or new.record->>'revision' is not distinct from old.record->>'revision' then
    raise exception 'podcast_revision_conflict' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger podcast_revision_guard before update on public.podcast_personal
for each row execute function public.check_podcast_revision();
