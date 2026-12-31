// The migrations of supabase/ on a real Postgres (PGlite, in WASM), with `auth` and `storage` made to
// behave as Supabase does: what each account may do with the history of the scores (CA-R71.8).
import { PGlite } from "@electric-sql/pglite";
import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";

const migrations = ["0001_songs.sql", "0002_song_history.sql"].map((name) => Deno.readTextFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url)));

/** What Supabase provides before any migration: roles, the signed-in user and the bucket table */
const platform = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (bucket_id text, name text, primary key (bucket_id, name));
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create function storage.filename(name text) returns text language sql immutable as $$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $$;
grant usage on schema storage, public to authenticated, anon;
grant select, insert, update, delete on storage.objects to authenticated;
grant execute on all functions in schema storage to authenticated;
`;

const A = "a0000000-0000-4000-8000-000000000001";
const B = "b0000000-0000-4000-8000-000000000002";
const SONG = "50000000-0000-4000-8000-000000000001";
const [E1, E2, E3] = ["e1", "e2", "e3"].map((_, i) => `e0000000-0000-4000-8000-00000000000${i + 1}`);
const [K1, K2, K3, CLIP, MEDIA] = ["1", "2", "3", "4", "9"].map((n) => `f0000000-0000-4000-8000-00000000000${n}`);

async function database(): Promise<PGlite> {
    const db = new PGlite();
    await db.exec(platform);
    // Twice: a project that already has the history may run the script again
    for (const sql of [...migrations, migrations[1]]) {
        await db.exec(sql);
    }
    await db.exec(`insert into auth.users values ('${A}'), ('${B}')`);
    return db;
}

/** Runs as a signed-in account, through the same grants and policies as the API */
async function as<T>(db: PGlite, user: string, sql: string, params: unknown[] = []): Promise<{ rows: T[]; affectedRows?: number }> {
    return await db.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
        await tx.exec("set local role authenticated");
        return await tx.query<T>(sql, params);
    });
}

const entry = (id: string, parent: string | null, key: string, extra = "") =>
    `insert into public.song_history (owner, song, id, parent, origin, created_at, file${extra ? ", " + extra.split("=")[0] : ""})
     values ('${A}', '${SONG}', '${id}', ${parent ? `'${parent}'` : "null"}, '${parent ? "replaced" : "created"}', now(),
     '{"key": "${key}", "filename": "s.gp", "size": 1, "sha256": "x"}'${extra ? ", " + extra.split("=")[1] : ""})
     on conflict do nothing`;

const song = (current: string, manifest = `'{}'`) =>
    `insert into public.songs (owner, id, revision, created_at, manifest, entry) values ('${A}', '${SONG}', gen_random_uuid(), now(), ${manifest}, '${current}')
     on conflict (owner, id) do update set entry = excluded.entry, manifest = excluded.manifest`;

const objects = (db: PGlite, user: string) => as<{ name: string }>(db, user, "select name from storage.objects order by name");

Deno.test("CA-R71.8 an account reads and adds only its own history, and changes only notes, cleanups and branches", async () => {
    const db = await database();
    await as(db, A, song(E1));
    await as(db, A, entry(E1, null, K1));
    await as(db, A, entry(E2, E1, K2));
    // Sending an entry again does nothing
    await as(db, A, entry(E2, E1, K2));
    assertEquals((await as(db, A, "select id from public.song_history")).rows.length, 2);

    // Another account sees nothing, adds nothing in the name of A, changes nothing
    assertEquals((await as(db, B, "select id from public.song_history")).rows, []);
    await assertRejects(() => as(db, B, entry(E3, E2, K3)));
    assertEquals((await as(db, B, `update public.song_history set note = 'x'`)).affectedRows, 0);
    assertEquals((await as(db, B, `select public.purge_song('${SONG}')`)).rows, [{ purge_song: true }]);
    assertEquals((await as(db, A, "select id from public.song_history")).rows.length, 2, "purge_song of B does not touch A");

    // A writes a note; the rest of an entry, and deleting it, are refused
    await as(db, A, `update public.song_history set note = 'Before the solo' where id = '${E2}'`);
    await assertRejects(() => as(db, A, `update public.song_history set origin = 'edited' where id = '${E2}'`));
    await assertRejects(() => as(db, A, `update public.song_history set file = '{}' where id = '${E2}'`));
    await assertRejects(() => as(db, A, `delete from public.song_history where id = '${E2}'`));

    // The first state and the current one are always kept; a removed file does not come back
    await as(db, A, song(E2));
    await assertRejects(() => as(db, A, `update public.song_history set purged_at = now() where id = '${E1}'`), Error, "first state");
    await assertRejects(() => as(db, A, `update public.song_history set purged_at = now() where id = '${E2}'`), Error, "current state");
    await as(db, A, entry(E3, E2, K3));
    await as(db, A, song(E3));
    await as(db, A, `update public.song_history set purged_at = now() where id = '${E2}'`);
    await assertRejects(() => as(db, A, `update public.song_history set purged_at = null where id = '${E2}'`), Error, "already removed");

    // A branch gets its context once
    await as(db, A, `update public.song_history set context = '{"cues": []}', cites = '{${CLIP}}' where id = '${E3}'`);
    await assertRejects(() => as(db, A, `update public.song_history set context = '{"cues": [1]}' where id = '${E3}'`), Error, "does not change");
    await assertRejects(() => as(db, A, `update public.song_history set cites = '{${CLIP}}' where id = '${E1}'`), Error, "only with its context");
});

Deno.test("CA-R71.8 the bucket keeps the files that the history cites, also against an old version of the app", async () => {
    const db = await database();
    await as(db, A, song(E2));
    await as(db, A, entry(E1, null, K1));
    await as(db, A, entry(E2, E1, K2, `cites='{${CLIP}}'`));
    for (const key of [K1, K2, CLIP, MEDIA]) {
        await as(db, A, `insert into storage.objects values ('song-files', '${A}/${SONG}/${key}')`);
    }
    await assertRejects(() => as(db, B, `insert into storage.objects values ('song-files', '${A}/${SONG}/${K3}')`));
    assertEquals((await objects(db, B)).rows, []);

    // As the sync of a version before the history does when a score is replaced
    const removed = await as(db, A, `delete from storage.objects where name in ('${A}/${SONG}/${K1}', '${A}/${SONG}/${CLIP}', '${A}/${SONG}/${MEDIA}')`);
    assertEquals(removed.affectedRows, 1, "only the recording that no state cites goes");
    assertEquals((await objects(db, A)).rows.map(({ name }) => name.split("/")[2]), [K1, K2, CLIP]);

    // Deleted for good: only once the song is deleted, and then its files may go
    assertEquals((await as(db, A, `select public.purge_song('${SONG}')`)).rows, [{ purge_song: false }]);
    assertEquals((await as(db, A, "select id from public.song_history")).rows.length, 2);
    await as(db, A, `update public.songs set manifest = null where id = '${SONG}'`);
    assertEquals((await as(db, A, `select public.purge_song('${SONG}')`)).rows, [{ purge_song: true }]);
    assertEquals((await as(db, A, "select id from public.song_history")).rows, []);
    assertEquals((await as(db, A, `delete from storage.objects where name like '${A}/${SONG}/%'`)).affectedRows, 3);
    assert(!(await objects(db, A)).rows.length);
});

Deno.test("Without signing in, nothing of the history can be read or deleted", async () => {
    const db = await database();
    await as(db, A, song(E1));
    await as(db, A, entry(E1, null, K1));
    await assertRejects(() =>
        db.transaction(async (tx) => {
            await tx.exec("set local role anon");
            await tx.query("select id from public.song_history");
        })
    );
    await assertRejects(() =>
        db.transaction(async (tx) => {
            await tx.exec("set local role anon");
            await tx.query(`select public.purge_song('${SONG}')`);
        })
    );
});
