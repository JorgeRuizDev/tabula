// The changes that something other than the pages may make to the library, as plain data: a name and
// an input that can be checked. An adapter (an MCP server, a WebMCP tool of the page, a script) lists
// them with `describeCommands` and runs them with `runCommand`, and gets JSON back. They go through
// the same repository as the pages, so they validate the same way and the sync sends them like any edit.
//
// The files of a song are binary and do not travel here: adding or replacing a score stays in the app.
import * as z from "zod";
import type { LibraryRepository } from "@/data/repository.ts";
import type { StoredSong } from "@/data/types.ts";
import type { Manifest } from "./gpc.ts";

type Library = LibraryRepository<Manifest>;

const id = z.uuid();
const text = z.string().trim().max(512);

const details = z.object({
    title: text.min(1).optional(),
    artist: text.optional(),
    arrangement: text.optional(),
    fav: z.boolean().optional(),
    /** The folders it is filed under, up to two levels */
    folder: z.array(text.min(1)).max(2).optional(),
}).strict();

function summary({ id, data, createdAt, lastAccessAt }: StoredSong<Manifest>) {
    const { title, artist, arrangement, fav, folder, content, created } = data!;
    return { id, title, artist, arrangement, fav, folder, content: content ?? null, created, createdAt, lastAccessAt: lastAccessAt ?? null };
}

interface Command<I extends z.ZodType> {
    description: string;
    input: I;
    run(library: Library, input: z.output<I>): Promise<unknown>;
}

const command = <I extends z.ZodType>(definition: Command<I>) => definition;
const none = z.object({}).strict();

export const COMMANDS = {
    list_songs: command({
        description: "The songs of the library, with their title, artist, arrangement and folders",
        input: none,
        run: async (library) => (await library.listSongs()).filter((song) => song.data).map(summary),
    }),
    get_song: command({
        description: "Everything that the library keeps of a song except its files: tracks, cues, practice settings and media",
        input: z.object({ id }).strict(),
        run: async (library, { id }) => (await library.loadSong(id)).data,
    }),
    update_song: command({
        description: "Changes the title, artist, arrangement, favorite or folders of a song. What is left out stays as it is.",
        input: z.object({ id, changes: details }).strict(),
        run: (library, { id, changes }) => library.editSong(id, (data) => void Object.assign(data, changes)),
    }),
    delete_song: command({
        description: "Moves a song to the trash, from where it can be restored",
        input: z.object({ id }).strict(),
        run: (library, { id }) => library.deleteSong(id),
    }),
    restore_song: command({
        description: "Brings a song back from the trash",
        input: z.object({ id }).strict(),
        run: (library, { id }) => library.restoreSong(id),
    }),
    list_trash: command({
        description: "The songs in the trash",
        input: none,
        run: async (library) => (await library.listTrash()).filter((song) => song.data).map(summary),
    }),
    list_lists: command({
        description: "The lists of songs, in order, with the ids of their songs in order",
        input: none,
        run: async (library) => (await library.listLists()).map(({ id, name, songs }) => ({ id, name, songs })),
    }),
    create_list: command({
        description: "Creates an empty list at the end, and gives its id",
        input: z.object({ name: text.min(1) }).strict(),
        run: async (library, { name }) => ({ id: await library.createList(name) }),
    }),
    rename_list: command({
        description: "Renames a list",
        input: z.object({ id, name: text.min(1) }).strict(),
        run: (library, { id, name }) => library.renameList(id, name),
    }),
    set_in_list: command({
        description: "Adds a song to the end of a list, or takes it out. A song is in a list at most once.",
        input: z.object({ list: id, song: id, included: z.boolean() }).strict(),
        run: (library, { list, song, included }) => library.setInList(list, song, included),
    }),
    move_in_list: command({
        description: "Puts a song of a list in the place of another song of the same list",
        input: z.object({ list: id, song: id, target: id }).strict(),
        run: (library, { list, song, target }) => library.moveInList(list, song, target),
    }),
    delete_list: command({
        description: "Deletes a list. Its songs stay in the library.",
        input: z.object({ id }).strict(),
        run: (library, { id }) => library.deleteList(id),
    }),
};

export type CommandName = keyof typeof COMMANDS;

/** Names, descriptions and JSON Schemas of the inputs: what an MCP server lists as its tools */
export function describeCommands() {
    return Object.entries(COMMANDS).map(([name, { description, input }]) => ({ name, description, inputSchema: z.toJSONSchema(input) }));
}

/**
 * Runs a command given as data on a library, usually `library` of ./library.ts.
 * @throws If the command does not exist or its input is not valid; then nothing changes.
 */
export async function runCommand(library: Library, name: string, input: unknown): Promise<unknown> {
    if (!Object.hasOwn(COMMANDS, name)) throw new Error(`Unknown command: ${name}`);
    const { input: schema, run } = COMMANDS[name as CommandName] as Command<z.ZodType>;
    return (await run(library, schema.parse(input ?? {}))) ?? null;
}
