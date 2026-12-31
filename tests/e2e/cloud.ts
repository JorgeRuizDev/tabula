// A Supabase project in memory for the browser tests: the tables `songs` and `song_history`, the bucket
// of files and the purge. Several pages can share it, as two devices of one account. Only the filters that
// Tabula sends are understood (eq, gt, in, order, limit, offset).
import type { Page, Route } from "@playwright/test";

type Row = Record<string, unknown>;

export const owner = "82086e87-c05e-4023-adec-723107c1834d";

export const session = {
    user: { id: owner, email: "test@example.com" },
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    access_token: "mock-token",
    refresh_token: "mock-refresh",
};

const keys: Record<string, string[]> = { songs: ["owner", "id"], song_history: ["owner", "song", "id"] };

/** The value of a PostgREST filter, as the column holds it */
const matches = (row: Row, column: string, filter: string) => {
    const [op, ...rest] = filter.split(".");
    const value = rest.join(".");
    const cell = row[column] === null || row[column] === undefined ? "null" : String(row[column]);
    if (op === "eq") return cell === value;
    if (op === "gt") return cell > value;
    if (op === "is") return cell === value;
    if (op === "in") return value.replace(/^\(|\)$/g, "").split(",").map((v) => v.replace(/^"|"$/g, "")).includes(cell);
    return true;
};

/** The file inside the multipart body that storage-js sends for a Blob */
function fileOf(body: Buffer, type: string): Buffer {
    const boundary = /boundary=(.+)$/.exec(type)?.[1];
    if (!boundary) return body;
    const text = body.toString("latin1");
    for (const part of text.split(`--${boundary}`)) {
        const head = part.indexOf("\r\n\r\n");
        if (head < 0 || !/name=""|filename=/.test(part.slice(0, head))) continue;
        return Buffer.from(part.slice(head + 4, part.length - 2), "latin1");
    }
    return body;
}

export class Cloud {
    tables: Record<string, Row[]> = { songs: [], song_history: [] };
    files = new Map<string, Buffer>();
    /** False: every request fails, as without network */
    available = true;

    get history() {
        return this.tables.song_history;
    }
    get songs() {
        return this.tables.songs;
    }

    /** Signs the page in and answers its requests to the project */
    async connect(page: Page) {
        await page.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), session);
        await page.route("**/rest/v1/**", (route) => this.rest(route));
        await page.route("**/storage/v1/object/**", (route) => this.storage(route));
    }

    private down(route: Route) {
        return route.abort("internetdisconnected");
    }

    private async rest(route: Route) {
        if (!this.available) return this.down(route);
        const request = route.request();
        const url = new URL(request.url());
        const name = url.pathname.replace(/^.*\/rest\/v1\//, "");
        if (name === "rpc/purge_song") {
            const { p_song } = request.postDataJSON();
            const song = this.songs.find((row) => row.id === p_song);
            if (song && song.manifest !== null) return route.fulfill({ json: false });
            this.tables.songs = this.songs.filter((row) => row.id !== p_song);
            this.tables.song_history = this.history.filter((row) => row.song !== p_song);
            return route.fulfill({ json: true });
        }
        const table = this.tables[name];
        if (!table) return route.fulfill({ status: 404, json: { code: "PGRST205", message: `No table ${name}` } });
        const filters = [...url.searchParams].filter(([key]) => !["select", "order", "limit", "offset", "on_conflict", "columns"].includes(key));
        const chosen = () => table.filter((row) => filters.every(([column, filter]) => matches(row, column, filter)));
        const method = request.method();
        if (method === "GET" || method === "HEAD") {
            let rows = chosen().sort((a, b) => String(a.id).localeCompare(String(b.id)));
            const offset = Number(url.searchParams.get("offset") ?? 0);
            const limit = url.searchParams.get("limit");
            rows = rows.slice(offset, limit ? offset + Number(limit) : undefined);
            if (/vnd\.pgrst\.object/.test(request.headers()["accept"] ?? "")) {
                return rows.length ? route.fulfill({ json: rows[0] }) : route.fulfill({ status: 406, json: { code: "PGRST116", message: "No rows" } });
            }
            return route.fulfill({ json: rows });
        }
        if (method === "POST") {
            const body = request.postDataJSON();
            const ignore = /ignore-duplicates/.test(request.headers()["prefer"] ?? "");
            const added: Row[] = [];
            for (const row of Array.isArray(body) ? body : [body]) {
                const same = table.find((old) => keys[name].every((key) => old[key] === row[key]));
                if (same && ignore) continue;
                if (same) Object.assign(same, row);
                else table.push({ ...row });
                added.push(row);
            }
            return route.fulfill({ status: 201, json: added });
        }
        if (method === "PATCH") {
            const rows = chosen();
            for (const row of rows) Object.assign(row, request.postDataJSON());
            return route.fulfill({ json: rows });
        }
        return route.fulfill({ status: 405, json: { message: method } });
    }

    private async storage(route: Route) {
        if (!this.available) return this.down(route);
        const request = route.request();
        const path = decodeURIComponent(new URL(request.url()).pathname.replace(/^.*\/storage\/v1\/object\//, ""));
        const method = request.method();
        if (path.startsWith("list/")) {
            const { prefix } = request.postDataJSON();
            const names = [...this.files.keys()].filter((key) => key.startsWith(`${prefix}/`)).map((key) => ({ name: key.slice(prefix.length + 1), id: key }));
            return route.fulfill({ json: names });
        }
        const key = path.replace(/^(authenticated\/)?song-files\/?/, "");
        if (method === "DELETE") {
            const { prefixes } = request.postDataJSON();
            for (const prefix of prefixes) this.files.delete(prefix);
            return route.fulfill({ json: prefixes.map((name: string) => ({ name })) });
        }
        if (method === "POST" || method === "PUT") {
            this.files.set(key, fileOf(request.postDataBuffer() ?? Buffer.alloc(0), request.headers()["content-type"] ?? ""));
            return route.fulfill({ json: { Key: `song-files/${key}` } });
        }
        const file = this.files.get(key);
        if (!file) return route.fulfill({ status: 400, json: { statusCode: "404", error: "not_found", message: "Object not found" } });
        return route.fulfill({ body: file, contentType: "application/octet-stream" });
    }
}
