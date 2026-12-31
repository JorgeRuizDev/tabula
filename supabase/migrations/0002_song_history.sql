-- The history of the score of each song (R71, specs/06b-historico-archivos.md): no change of a score is
-- irreversible, also in the cloud. It may run more than once: on a new project after 0001, or on a
-- project that already has songs, in the SQL editor or with `supabase db push`.
--
-- Rules for any client that writes here (the app, another device, a server or an MCP):
-- - entries are only added (`insert ... on conflict do nothing`): sending one again does nothing;
-- - afterwards only `note`, `purged_at` and, while it has none, the `context` of an entry may change;
-- - `purged_at` never goes on the first entry nor on the current one, and never goes away;
-- - a file of the bucket that an entry without `purged_at` cites cannot be deleted, so that a version of
--   the app before the history, open on another device, cannot lose it either;
-- - a song deleted for good goes through `purge_song`, and only then its files.

create table if not exists public.song_history (
    owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
    song uuid not null,
    id uuid not null,
    parent uuid,
    origin text not null check (origin in ('created', 'replaced', 'edited', 'restored', 'migrated')),
    restored_from uuid,
    -- As the device saw it: the order comes from `parent`
    created_at timestamptz not null,
    device text not null default '' check (length(device) <= 64),
    -- key, filename, size and sha256 of the score
    file jsonb not null check (jsonb_typeof(file) = 'object' and file ? 'key' and file ? 'sha256'),
    -- What depended on the score of `parent` when this one took its place, as features/library/score-history.ts defines it
    previous_context jsonb,
    -- Its own context, only on the end of a branch of a conflict
    context jsonb,
    -- Keys of the other files that the contexts need, such as the recordings of cues
    cites text[] not null default '{}',
    note text check (length(note) <= 512),
    purged_at timestamptz,
    primary key (owner, song, id),
    check (origin <> 'restored' or restored_from is not null)
);

-- The entry that each song is now. Null when a version of the app before the history wrote the row.
alter table public.songs add column if not exists entry uuid;

alter table public.song_history enable row level security;
revoke all on public.song_history from anon, authenticated;
grant select, insert on public.song_history to authenticated;
grant update (note, purged_at, context, cites) on public.song_history to authenticated;

drop policy if exists own_history_read on public.song_history;
drop policy if exists own_history_add on public.song_history;
drop policy if exists own_history_change on public.song_history;
create policy own_history_read on public.song_history for select to authenticated
    using (owner = (select auth.uid()));
create policy own_history_add on public.song_history for insert to authenticated
    with check (owner = (select auth.uid()));
create policy own_history_change on public.song_history for update to authenticated
    using (owner = (select auth.uid()))
    with check (owner = (select auth.uid()));

-- What may change in an entry once it exists
create or replace function public.song_history_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
    if old.purged_at is not null and new.purged_at is distinct from old.purged_at then
        raise exception 'The file of this state was already removed' using errcode = 'check_violation';
    end if;
    if new.purged_at is not null and old.purged_at is null then
        if old.parent is null then
            raise exception 'The first state is always kept' using errcode = 'check_violation';
        end if;
        if exists (select 1 from public.songs s where s.owner = old.owner and s.id = old.song and s.entry = old.id) then
            raise exception 'The current state is always kept' using errcode = 'check_violation';
        end if;
    end if;
    if old.context is not null and (new.context is distinct from old.context or new.cites is distinct from old.cites) then
        raise exception 'The context of a state does not change' using errcode = 'check_violation';
    end if;
    if old.context is null and new.context is null and new.cites is distinct from old.cites then
        raise exception 'The files of a state change only with its context' using errcode = 'check_violation';
    end if;
    return new;
end;
$$;

drop trigger if exists song_history_guard on public.song_history;
create trigger song_history_guard before update on public.song_history
    for each row execute function public.song_history_guard();

-- Whether the history of a song still needs a file of the bucket
create or replace function public.song_file_cited(p_owner uuid, p_song uuid, p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.song_history h
        where h.owner = p_owner and h.song = p_song and h.purged_at is null
            and (h.file ->> 'key' = p_key or p_key = any (h.cites))
    );
$$;
revoke all on function public.song_file_cited(uuid, uuid, text) from public, anon;
grant execute on function public.song_file_cited(uuid, uuid, text) to authenticated;

-- Deletes the history of a song that was deleted (its row has no manifest). Then its files may go.
-- @returns false if the song is not deleted: another device may have restored it
create or replace function public.purge_song(p_song uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
    caller uuid := auth.uid();
begin
    if caller is null then
        raise exception 'Sign in to delete songs' using errcode = 'insufficient_privilege';
    end if;
    if exists (select 1 from public.songs s where s.owner = caller and s.id = p_song and s.manifest is not null) then
        return false;
    end if;
    delete from public.song_history h where h.owner = caller and h.song = p_song;
    return true;
end;
$$;
revoke all on function public.purge_song(uuid) from public, anon;
grant execute on function public.purge_song(uuid) to authenticated;

-- The files: each account reads and writes its own; deleting one that the history cites is refused
drop policy if exists own_song_files on storage.objects;
drop policy if exists own_song_files_read on storage.objects;
drop policy if exists own_song_files_add on storage.objects;
drop policy if exists own_song_files_change on storage.objects;
drop policy if exists own_song_files_delete on storage.objects;
create policy own_song_files_read on storage.objects for select to authenticated
    using (bucket_id = 'song-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy own_song_files_add on storage.objects for insert to authenticated
    with check (bucket_id = 'song-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy own_song_files_change on storage.objects for update to authenticated
    using (bucket_id = 'song-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
    with check (bucket_id = 'song-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy own_song_files_delete on storage.objects for delete to authenticated
    using (
        bucket_id = 'song-files'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and not public.song_file_cited((select auth.uid()), ((storage.foldername(name))[2])::uuid, storage.filename(name))
    );
