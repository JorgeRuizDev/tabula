// The commands that an MCP or another driver sends to the library: checked before anything changes,
// and run through the same repository as the pages.
import { assertEquals, assertRejects } from "jsr:@std/assert@^1.0.17";
import { describeCommands, runCommand } from "../../src/features/library/commands.ts";
import type { LibraryRepository } from "../../src/data/repository.ts";
import type { Manifest } from "../../src/features/library/gpc.ts";
import type { StoredSong } from "../../src/data/types.ts";

const SONG = "8a6f1d2e-3b4c-4d5e-9f60-718293a4b5c6";
const LIST = "1b2c3d4e-5f60-4718-8293-a4b5c6d7e8f9";

/** Just what the commands use, and a record of the changes */
function fakeLibrary() {
    const data = { title: "Patio de sal", artist: "Ana", arrangement: "", fav: false, folder: [], created: false } as unknown as Manifest;
    const song = { owner: "guest", id: SONG, revision: "r1", base: null, data, createdAt: "2026-01-01T00:00:00.000Z" } as StoredSong<Manifest>;
    const calls: unknown[][] = [];
    const library = {
        listSongs: () => Promise.resolve([song, { ...song, id: "deleted", data: null }]),
        editSong: (id: string, edit: (data: Manifest) => void) => {
            calls.push(["editSong", id]);
            edit(data);
            return Promise.resolve();
        },
        setInList: (...args: unknown[]) => {
            calls.push(["setInList", ...args]);
            return Promise.resolve();
        },
        createList: (name: string) => {
            calls.push(["createList", name]);
            return Promise.resolve(LIST);
        },
    } as unknown as LibraryRepository<Manifest>;
    return { library, data, calls };
}

Deno.test("each command says what it does and the shape of its input", () => {
    const commands = describeCommands();
    const names = commands.map(({ name }) => name);
    assertEquals(new Set(names).size, names.length);
    for (const { description, inputSchema } of commands) {
        assertEquals(typeof description, "string");
        assertEquals(inputSchema.type, "object");
    }
});

Deno.test("songs are listed without their deletions, as plain data", async () => {
    const { library } = fakeLibrary();
    const songs = await runCommand(library, "list_songs", {}) as { id: string; title: string }[];
    assertEquals(songs.map(({ id, title }) => [id, title]), [[SONG, "Patio de sal"]]);
    assertEquals(JSON.parse(JSON.stringify(songs)), songs);
});

Deno.test("an edit changes only what it names", async () => {
    const { library, data, calls } = fakeLibrary();
    assertEquals(await runCommand(library, "update_song", { id: SONG, changes: { fav: true, artist: " Luz " } }), null);
    assertEquals([data.fav, data.artist, data.title], [true, "Luz", "Patio de sal"]);
    assertEquals(calls, [["editSong", SONG]]);
});

Deno.test("a command that does not exist, or a wrong input, changes nothing", async () => {
    const { library, calls } = fakeLibrary();
    await assertRejects(() => runCommand(library, "drop_library", {}), Error, "Unknown command");
    await assertRejects(() => runCommand(library, "toString", {}), Error, "Unknown command");
    await assertRejects(() => runCommand(library, "update_song", { id: "not-an-id", changes: {} }));
    await assertRejects(() => runCommand(library, "update_song", { id: SONG, changes: { revision: "x" } }));
    await assertRejects(() => runCommand(library, "set_in_list", { list: LIST, song: SONG }));
    assertEquals(calls, []);
});

Deno.test("a new list gives back its id", async () => {
    const { library, calls } = fakeLibrary();
    assertEquals(await runCommand(library, "create_list", { name: "Gira" }), { id: LIST });
    await runCommand(library, "set_in_list", { list: LIST, song: SONG, included: true });
    assertEquals(calls, [["createList", "Gira"], ["setInList", LIST, SONG, true]]);
});
