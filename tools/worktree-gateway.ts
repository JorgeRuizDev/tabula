// One address per git worktree, on one fixed port: `deno task wt`.
//
//   http://localhost:5170              every worktree, its branch and whether its server runs
//   http://<worktree>.localhost:5170   that worktree, served by its own Vite
//
// The first visit to a worktree starts its dev server on a free internal port, and later requests and the
// HMR socket go through here. A server with no open tab for a while is stopped. Each subdomain is its own
// origin, so each worktree has its own library (IndexedDB): a branch that changes the database never
// touches the musician's real one, which stays in the main checkout at http://localhost:5173.

const PORT = Number(Deno.env.get("TABULA_GATEWAY_PORT") ?? 5170);
const IDLE_MINUTES = 30;
const LOG_LINES = 200;
// Vite under Deno can take more than 20 s to be ready on Windows, longer when it optimizes dependencies
const START_SECONDS = 180;
const windows = Deno.build.os === "windows";

interface Worktree {
    name: string;
    path: string;
    branch: string;
    head: string;
    main: boolean;
}

type Status = "stopped" | "installing" | "starting" | "running" | "failed";

interface Server {
    status: Status;
    port: number;
    child?: Deno.ChildProcess;
    log: string[];
    lastUsed: number;
    sockets: number;
    ready?: Promise<boolean>;
}

const servers = new Map<string, Server>();

// --- Worktrees --------------------------------------------------------------------------------------------

/** A worktree folder as a DNS label: lower case, letters, digits and hyphens */
function label(path: string): string {
    const folder = path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
    return folder.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
}

async function git(args: string[], cwd?: string): Promise<string> {
    const { success, stdout } = await new Deno.Command("git", { args, cwd, stdout: "piped", stderr: "null" }).output();
    return success ? new TextDecoder().decode(stdout).trim() : "";
}

async function worktrees(): Promise<Worktree[]> {
    const list: Worktree[] = [];
    for (const block of (await git(["worktree", "list", "--porcelain"])).split(/\r?\n\r?\n/)) {
        const fields = new Map(block.split(/\r?\n/).map((line) => [line.split(" ")[0], line.slice(line.indexOf(" ") + 1)]));
        const path = fields.get("worktree");
        if (!path || fields.has("prunable") || fields.has("bare")) {
            continue;
        }
        const branch = fields.get("branch")?.replace("refs/heads/", "") ?? "(detached)";
        list.push({ name: label(path), path, branch, head: (fields.get("HEAD") ?? "").slice(0, 7), main: list.length === 0 });
    }
    return list;
}

async function find(name: string): Promise<Worktree | undefined> {
    return (await worktrees()).find((tree) => !tree.main && tree.name === name);
}

// --- Dev servers ------------------------------------------------------------------------------------------

function server(name: string): Server {
    let found = servers.get(name);
    if (!found) {
        found = { status: "stopped", port: 0, log: [], lastUsed: Date.now(), sockets: 0 };
        servers.set(name, found);
    }
    return found;
}

function freePort(): number {
    const listener = Deno.listen({ hostname: "127.0.0.1", port: 0 });
    const { port } = listener.addr as Deno.NetAddr;
    listener.close();
    return port;
}

function note(state: Server, text: string) {
    // deno-lint-ignore no-control-regex
    for (const line of text.replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/)) {
        if (line.trim()) {
            state.log.push(line);
        }
    }
    state.log.splice(0, Math.max(0, state.log.length - LOG_LINES));
}

async function pump(stream: ReadableStream<Uint8Array>, state: Server) {
    for await (const chunk of stream.pipeThrough(new TextDecoderStream())) {
        note(state, chunk);
    }
}

async function exists(path: string): Promise<boolean> {
    return await Deno.stat(path).then(() => true, () => false);
}

/** Starts the worktree's Vite, once. Resolves to whether it answers. */
function start(tree: Worktree): Promise<boolean> {
    const state = server(tree.name);
    if (state.status === "running" || state.status === "starting" || state.status === "installing") {
        return state.ready ?? Promise.resolve(true);
    }
    // Marked before the first await: requests that come at the same time wait for this one server
    state.status = "starting";
    state.log = [];
    state.ready = (async () => {
        if (!await exists(`${tree.path}/node_modules`)) {
            state.status = "installing";
            note(state, "No node_modules: deno task install-deps");
            const install = new Deno.Command(Deno.execPath(), { args: ["task", "install-deps"], cwd: tree.path, stdout: "piped", stderr: "piped" }).spawn();
            pump(install.stdout, state);
            pump(install.stderr, state);
            if (!(await install.status).success) {
                state.status = "failed";
                return false;
            }
        }
        state.status = "starting";
        const port = freePort();
        state.port = port;
        note(state, `deno run -A npm:vite --port ${port} (${tree.path})`);
        const child = new Deno.Command(Deno.execPath(), {
            args: ["run", "-A", "npm:vite", "--port", String(port), "--strictPort", "--host", "127.0.0.1"],
            cwd: tree.path,
            env: { NO_COLOR: "1" },
            stdin: "null",
            stdout: "piped",
            stderr: "piped",
        }).spawn();
        state.child = child;
        pump(child.stdout, state);
        pump(child.stderr, state);
        let exited = false;
        child.status.then(({ code }) => {
            exited = true;
            if (state.child === child) {
                note(state, `The server ended (code ${code})`);
                state.status = state.status === "starting" ? "failed" : "stopped";
                state.child = undefined;
            }
        });
        // On Windows a refused connection can take seconds to fail: the wait goes by the clock, not by tries
        const deadline = Date.now() + START_SECONDS * 1000;
        while (!exited && Date.now() < deadline) {
            const answer = await fetch(`http://127.0.0.1:${port}/@vite/client`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
            if (answer) {
                await answer.body?.cancel();
                if (state.child !== child) {
                    return false;
                }
                state.status = "running";
                state.lastUsed = Date.now();
                console.log(`started  ${tree.name} on ${port} (${tree.branch})`);
                return true;
            }
            await new Promise((resolve) => setTimeout(resolve, 250));
        }
        if (!exited && state.child === child) {
            note(state, `It did not answer in ${START_SECONDS} s`);
            await stop(tree.name);
            state.status = "failed";
        }
        return false;
    })();
    return state.ready;
}

/** Ends the server and every process under it (Vite's esbuild too) */
async function stop(name: string) {
    const state = servers.get(name);
    const child = state?.child;
    if (!state || !child) {
        return;
    }
    state.child = undefined;
    state.status = "stopped";
    if (windows) {
        await new Deno.Command("taskkill", { args: ["/pid", String(child.pid), "/T", "/F"], stdout: "null", stderr: "null" }).output();
    } else {
        try {
            child.kill("SIGTERM");
        } catch {
            // It had already ended
        }
    }
    await child.status.catch(() => null);
    console.log(`stopped  ${name}`);
}

setInterval(() => {
    for (const [name, state] of servers) {
        if (state.status === "running" && state.sockets === 0 && Date.now() - state.lastUsed > IDLE_MINUTES * 60_000) {
            stop(name);
        }
    }
}, 60_000);

// --- Proxy ------------------------------------------------------------------------------------------------

async function proxy(request: Request, state: Server): Promise<Response> {
    const url = new URL(request.url);
    const target = `http://127.0.0.1:${state.port}${url.pathname}${url.search}`;
    state.lastUsed = Date.now();
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
        return socket(request, target.replace(/^http/, "ws"), state);
    }
    const headers = new Headers(request.headers);
    // The body goes through as it comes: fetch would unpack a compressed one and leave its header
    headers.set("accept-encoding", "identity");
    try {
        const answer = await fetch(target, { method: request.method, headers, body: request.body, redirect: "manual" });
        return new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers: answer.headers });
    } catch (error) {
        return new Response(`The worktree's server did not answer: ${error}`, { status: 502 });
    }
}

/** Vite's HMR socket, both ways */
function socket(request: Request, target: string, state: Server): Response {
    const protocols = (request.headers.get("sec-websocket-protocol") ?? "").split(",").map((name) => name.trim()).filter(Boolean);
    const { socket: page, response } = Deno.upgradeWebSocket(request, protocols.length ? { protocol: protocols[0] } : {});
    const vite = new WebSocket(target, protocols);
    const toVite: (string | ArrayBuffer | Blob)[] = [];
    const toPage: (string | ArrayBuffer | Blob)[] = [];
    const close = (to: WebSocket, code: number, reason: string) => {
        if (to.readyState === WebSocket.OPEN || to.readyState === WebSocket.CONNECTING) {
            // A script may only send 1000 or 3000–4999: a closed tab's 1001 goes on as 1000
            to.close(code === 1000 || (code >= 3000 && code <= 4999) ? code : 1000, reason.slice(0, 120));
        }
    };
    state.sockets++;
    let counted = true;
    const done = () => {
        if (counted) {
            counted = false;
            state.sockets--;
            state.lastUsed = Date.now();
        }
    };
    page.onmessage = ({ data }) => vite.readyState === WebSocket.OPEN ? vite.send(data) : toVite.push(data);
    vite.onmessage = ({ data }) => page.readyState === WebSocket.OPEN ? page.send(data) : toPage.push(data);
    page.onopen = () => toPage.splice(0).forEach((data) => page.send(data));
    vite.onopen = () => toVite.splice(0).forEach((data) => vite.send(data));
    page.onclose = ({ code, reason }) => {
        done();
        close(vite, code, reason);
    };
    vite.onclose = ({ code, reason }) => {
        done();
        close(page, code, reason);
    };
    page.onerror = () => close(vite, 1011, "");
    vite.onerror = () => close(page, 1011, "");
    return response;
}

// --- Pages ------------------------------------------------------------------------------------------------

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const address = (name: string) => `http://${name}.localhost:${PORT}`;

function page(title: string, body: string, refresh?: number): Response {
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="color-scheme" content="light dark">
${refresh ? `<meta http-equiv="refresh" content="${refresh}">` : ""}
<title>${escape(title)}</title>
<style>
    body { font: 15px/1.5 system-ui, sans-serif; max-width: 72rem; margin: 2rem auto; padding: 0 1.5rem; }
    h1 { font-size: 1.4rem; margin-bottom: .25rem; }
    p.lead { margin-top: 0; opacity: .75; }
    table { border-collapse: collapse; width: 100%; }
    th, td { text-align: left; padding: .5rem .75rem; border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); vertical-align: top; }
    th { font-weight: 600; font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; opacity: .7; }
    code, pre { font: 13px/1.45 ui-monospace, Consolas, monospace; }
    pre { padding: 1rem; overflow: auto; max-height: 28rem; background: color-mix(in srgb, currentColor 6%, transparent); border-radius: 6px; }
    .status { font-size: .8rem; padding: .1rem .5rem; border-radius: 99px; background: color-mix(in srgb, currentColor 10%, transparent); }
    .running { background: #2e7d3233; } .failed { background: #c6282833; } .starting, .installing { background: #f9a82533; }
    form { display: inline; } button { font: inherit; font-size: .85rem; cursor: pointer; }
</style>
</head>
<body>
${body}
</body>
</html>`;
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

async function index(): Promise<Response> {
    const list = await worktrees();
    const main = list.find((tree) => tree.main);
    const rows = await Promise.all(
        list.filter((tree) => !tree.main).map(async (tree) => {
            const state = servers.get(tree.name);
            const status: Status = state?.status ?? "stopped";
            const subject = await git(["log", "-1", "--format=%s"], tree.path);
            const actions = state?.child
                ? `<form method="post" action="/stop/${tree.name}"><button>Stop</button></form> <a href="/log/${tree.name}">Log</a>`
                : state?.log.length
                ? `<a href="/log/${tree.name}">Log</a>`
                : "";
            return `<tr>
            <td><a href="${address(tree.name)}/">${escape(address(tree.name))}</a></td>
            <td><code>${escape(tree.branch)}</code><br><small>${escape(tree.head)} ${escape(subject)}</small></td>
            <td><span class="status ${status}">${status}${state?.child ? ` · ${state.port}` : ""}</span></td>
            <td>${actions}</td>
        </tr>`;
        }),
    );
    return page(
        "Tabula worktrees",
        `<h1>Tabula worktrees</h1>
        <p class="lead">Open a worktree to start its server. Each one has its own library; a server with no open tab stops after ${IDLE_MINUTES} minutes.</p>
        <table>
            <tr><th>Address</th><th>Branch</th><th>Server</th><th></th></tr>
            ${rows.join("") || `<tr><td colspan="4">There are no worktrees besides the main checkout.</td></tr>`}
        </table>
        <p>Main checkout${
            main ? ` (<code>${escape(main.branch)}</code>)` : ""
        }, with your real library: <a href="http://localhost:5173/">http://localhost:5173</a>, served by <code>deno task dev</code>, not by this gateway.</p>`,
        5,
    );
}

function waiting(tree: Worktree, state: Server): Response {
    if (state.status === "failed") {
        return page(
            `${tree.name} failed`,
            `<h1>${escape(tree.name)} did not start</h1>
            <p class="lead"><code>${escape(tree.branch)}</code> · <a href="http://localhost:${PORT}/">all worktrees</a></p>
            <form method="post" action="/__gateway/retry"><button>Try again</button></form>
            <pre>${escape(state.log.join("\n"))}</pre>`,
        );
    }
    return page(
        `Starting ${tree.name}`,
        `<h1>Starting ${escape(tree.name)}…</h1>
        <p class="lead"><code>${escape(tree.branch)}</code> · ${state.status} · <a href="http://localhost:${PORT}/">all worktrees</a></p>
        <pre>${escape(state.log.slice(-20).join("\n"))}</pre>`,
        1,
    );
}

// --- Routes -----------------------------------------------------------------------------------------------

async function status(): Promise<Response> {
    const list = (await worktrees()).filter((tree) => !tree.main).map((tree) => {
        const state = servers.get(tree.name);
        return { name: tree.name, branch: tree.branch, path: tree.path, url: `${address(tree.name)}/`, status: state?.status ?? "stopped", port: state?.child ? state.port : null };
    });
    return Response.json({ gateway: "tabula-worktrees", port: PORT, worktrees: list });
}

async function gateway(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    if (url.pathname === "/") {
        return await index();
    }
    if (url.pathname === "/__gateway/status") {
        return await status();
    }
    if (parts[0] === "stop" && request.method === "POST") {
        await stop(parts[1]);
        return new Response(null, { status: 303, headers: { location: "/" } });
    }
    if (parts[0] === "log" && servers.has(parts[1])) {
        const state = server(parts[1]);
        return page(`${parts[1]} log`, `<h1>${escape(parts[1])}</h1><p class="lead"><a href="/">all worktrees</a></p><pre>${escape(state.log.join("\n"))}</pre>`, 3);
    }
    return new Response("Not found", { status: 404 });
}

async function handle(request: Request): Promise<Response> {
    const host = (request.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
    if (!host.endsWith(".localhost")) {
        return await gateway(request);
    }
    const name = host.slice(0, -".localhost".length);
    const tree = await find(name);
    if (!tree) {
        return page("Unknown worktree", `<h1>There is no worktree called ${escape(name)}</h1><p><a href="http://localhost:${PORT}/">See every worktree</a></p>`);
    }
    const state = server(name);
    const url = new URL(request.url);
    if (url.pathname === "/__gateway/retry" && request.method === "POST") {
        await stop(name);
        state.status = "stopped";
        start(tree);
        return new Response(null, { status: 303, headers: { location: "/" } });
    }
    if (state.status !== "running") {
        const navigation = request.headers.get("sec-fetch-mode") === "navigate" || (request.headers.get("accept") ?? "").includes("text/html");
        if (state.status !== "failed") {
            start(tree);
        }
        if (navigation || state.status === "failed") {
            return waiting(tree, state);
        }
        if (!await start(tree)) {
            return new Response(`${name} did not start`, { status: 502 });
        }
    }
    return await proxy(request, state);
}

// --- Start ------------------------------------------------------------------------------------------------

async function ours(): Promise<boolean> {
    const answer = await fetch(`http://127.0.0.1:${PORT}/__gateway/status`).catch(() => null);
    const body = await answer?.json().catch(() => null);
    return body?.gateway === "tabula-worktrees";
}

// One broken connection must not end the gateway and every server under it
globalThis.addEventListener("error", (event) => {
    event.preventDefault();
    console.error("error   ", event.error ?? event.message);
});
globalThis.addEventListener("unhandledrejection", (event) => {
    event.preventDefault();
    console.error("error   ", event.reason);
});

let listening: Deno.HttpServer[] = [];
try {
    listening.push(Deno.serve({ hostname: "127.0.0.1", port: PORT, onListen: () => {} }, handle));
} catch (error) {
    if (error instanceof Deno.errors.AddrInUse) {
        if (await ours()) {
            console.log(`The gateway is already running: http://localhost:${PORT}`);
            Deno.exit(0);
        }
        console.error(`Port ${PORT} is taken by another program. Set TABULA_GATEWAY_PORT to use another one.`);
        Deno.exit(1);
    }
    throw error;
}
// Browsers may try ::1 first for localhost
try {
    listening.push(Deno.serve({ hostname: "::1", port: PORT, onListen: () => {} }, handle));
} catch {
    // No IPv6 here: 127.0.0.1 is enough
}

console.log(`Tabula worktrees: http://localhost:${PORT}`);
for (const tree of (await worktrees()).filter((tree) => !tree.main)) {
    console.log(`  ${address(tree.name)}  ${tree.branch}`);
}

async function quit() {
    await Promise.all([...servers.keys()].map(stop));
    await Promise.all(listening.map((server) => server.shutdown()));
    listening = [];
    Deno.exit(0);
}
Deno.addSignalListener("SIGINT", quit);
if (windows) {
    Deno.addSignalListener("SIGBREAK", quit);
} else {
    Deno.addSignalListener("SIGTERM", quit);
}
