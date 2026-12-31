-- The library of each account: one row per song and its files in a private bucket.
-- Apply with `supabase db push`, or run it once in the SQL editor of the project.
--
-- Rules for any client that writes here (the app, another device, a server or an MCP):
-- - every change gives the song a new `revision` (a UUID);
-- - an update only applies if the row still has the revision the client read
--   (`update ... where owner = ? and id = ? and revision = ?`), so nobody overwrites what they did not see;
-- - a deleted song keeps its row with `manifest = null`, so other devices learn of it;
-- - the files of a song live at <owner>/<song>/<key> and never change: a new file gets a new key.

create table public.songs (
    owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
    id uuid not null,
    revision uuid not null,
    created_at timestamptz not null,
    -- The manifest of the song, as features/library/gpc.ts defines it; null once deleted
    manifest jsonb,
    primary key (owner, id)
);

alter table public.songs enable row level security;
revoke all on public.songs from anon, authenticated;
grant select, insert, update on public.songs to authenticated;

create policy own_songs on public.songs for all to authenticated
    using (owner = (select auth.uid()))
    with check (owner = (select auth.uid()));

insert into storage.buckets (id, name, public) values ('song-files', 'song-files', false);

create policy own_song_files on storage.objects for all to authenticated
    using (bucket_id = 'song-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
    with check (bucket_id = 'song-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
